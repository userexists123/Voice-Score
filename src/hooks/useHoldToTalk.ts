import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Player } from '../types';

type SpeechSupportStatus = 'supported' | 'unsupported';
type MicPermissionState = 'idle' | 'requesting' | 'granted' | 'denied';
type CaptureStatus = 'idle' | 'connecting' | 'listening' | 'processing' | 'error';

type DeepgramMessage = {
  type?: string;
  error?: string;
  channel?: {
    alternatives?: Array<{
      transcript?: string;
      confidence?: number;
    }>;
  };
  is_final?: boolean;
  speech_final?: boolean;
};

type UseHoldToTalkOptions = {
  roster: Player[];
  teamRedName?: string;
  teamBlueName?: string;
};

export interface HoldToTalkState {
  support: SpeechSupportStatus;
  permission: MicPermissionState;
  status: CaptureStatus;
  isHolding: boolean;
  interimTranscript: string;
  finalTranscript: string;
  lastTranscript: string;
  error: string | null;
  engineLabel: string;
  keytermPreview: string[];
}

function normalizeTranscript(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function getPreferredMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

  for (const candidate of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }

  return '';
}

function uniqTerms(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of values) {
    const value = raw.trim().toLowerCase();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }

  return result;
}

function buildKeyterms(options: UseHoldToTalkOptions): string[] {
  const rosterTerms = options.roster.flatMap((player) => {
    const splitName = player.playerName
      .split(/\s+/)
      .map((part) => part.trim())
      .filter(Boolean);

    return [
      player.playerName,
      player.jerseyNo,
      ...splitName,
      ...player.aliases,
      player.position,
    ];
  });

  return uniqTerms([
    'red',
    'blue',
    options.teamRedName ?? '',
    options.teamBlueName ?? '',
    'pass',
    'pass received',
    'pass failed',
    'shot',
    'on target',
    'goal',
    'assist',
    'save',
    'keeper',
    'dribble',
    'successful',
    'recovery',
    'yellow',
    'red card',
    ...rosterTerms,
  ]).slice(0, 100);
}

function buildDeepgramUrl(keyterms: string[]): string {
  const baseUrl = import.meta.env.VITE_DEEPGRAM_WS_URL || 'wss://api.deepgram.com/v1/listen';
  const params = new URLSearchParams({
    model: import.meta.env.VITE_DEEPGRAM_MODEL || 'nova-3',
    interim_results: 'true',
    endpointing: import.meta.env.VITE_DEEPGRAM_ENDPOINTING_MS || '300',
    utterance_end_ms: import.meta.env.VITE_DEEPGRAM_UTTERANCE_END_MS || '1000',
    smart_format: 'true',
    numerals: 'true',
    punctuate: 'false',
    vad_events: 'true',
    language: import.meta.env.VITE_DEEPGRAM_LANGUAGE || 'en',
  });

  for (const term of keyterms) {
    params.append('keyterm', term);
  }

  return `${baseUrl}?${params.toString()}`;
}

async function fetchTempToken(): Promise<string> {
  const endpoint = import.meta.env.VITE_DEEPGRAM_TEMP_TOKEN_ENDPOINT;

  if (!endpoint) {
    throw new Error('Missing VITE_DEEPGRAM_TEMP_TOKEN_ENDPOINT.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ttl_seconds: 30,
    }),
  });

  const text = await response.text();
  let data: { access_token?: string; token?: string; error?: string } = {};

  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    // keep raw text fallback below
  }

  if (!response.ok) {
    throw new Error(data.error || text || `Token endpoint failed with status ${response.status}.`);
  }

  const token = data.access_token ?? data.token;

  if (!token) {
    throw new Error('Token endpoint did not return an access token.');
  }

  return token;
}

export function useHoldToTalk(options: UseHoldToTalkOptions) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const finalizeRequestedRef = useRef(false);
  const closeSentRef = useRef(false);
  const lastTranscriptRef = useRef('');
  const liveFinalRef = useRef('');
  const liveInterimRef = useRef('');
  const mountedRef = useRef(true);

  const [permission, setPermission] = useState<MicPermissionState>('idle');
  const [status, setStatus] = useState<CaptureStatus>('idle');
  const [isHolding, setIsHolding] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const support = useMemo<SpeechSupportStatus>(() => {
    if (typeof window === 'undefined') return 'unsupported';
    return typeof MediaRecorder !== 'undefined' && typeof WebSocket !== 'undefined'
      ? 'supported'
      : 'unsupported';
  }, []);

  const keytermPreview = useMemo(() => buildKeyterms(options), [options]);

  const resetLiveTranscript = useCallback(() => {
    liveFinalRef.current = '';
    liveInterimRef.current = '';
    setFinalTranscript('');
    setInterimTranscript('');
  }, []);

  const destroyStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const destroySocket = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.onopen = null;
      socketRef.current.onmessage = null;
      socketRef.current.onerror = null;
      socketRef.current.onclose = null;

      if (
        socketRef.current.readyState === WebSocket.OPEN ||
        socketRef.current.readyState === WebSocket.CONNECTING
      ) {
        socketRef.current.close();
      }

      socketRef.current = null;
    }
  }, []);

  const destroyRecorder = useCallback(() => {
    if (recorderRef.current) {
      recorderRef.current.ondataavailable = null;
      recorderRef.current.onstop = null;
      recorderRef.current.onerror = null;

      if (recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }

      recorderRef.current = null;
    }
  }, []);

  const finishSession = useCallback(() => {
    const completed = normalizeTranscript(`${liveFinalRef.current} ${liveInterimRef.current}`);

    if (completed && completed !== lastTranscriptRef.current) {
      lastTranscriptRef.current = completed;
      setLastTranscript(completed);
    }

    resetLiveTranscript();
    setIsHolding(false);
    setStatus((current) => (current === 'error' ? 'error' : 'idle'));
    destroyRecorder();
    destroySocket();
    destroyStream();
    finalizeRequestedRef.current = false;
    closeSentRef.current = false;
  }, [destroyRecorder, destroySocket, destroyStream, resetLiveTranscript]);

  const clearError = useCallback(() => {
    setError(null);
    setStatus('idle');
  }, []);

  const sendCloseStream = useCallback(() => {
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      return;
    }

    if (closeSentRef.current) {
      return;
    }

    closeSentRef.current = true;
    socketRef.current.send(JSON.stringify({ type: 'CloseStream' }));
  }, []);

  const startListening = useCallback(async () => {
    if (support === 'unsupported') {
      setStatus('error');
      setError('This browser does not support MediaRecorder or WebSocket streaming.');
      return;
    }

    if (status === 'connecting' || status === 'listening' || status === 'processing') {
      return;
    }

    setError(null);
    setPermission('requesting');
    setStatus('connecting');
    setIsHolding(true);
    resetLiveTranscript();
    finalizeRequestedRef.current = false;
    closeSentRef.current = false;

    try {
      const jwt = await fetchTempToken();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      setPermission('granted');

      const socket = new WebSocket(buildDeepgramUrl(keytermPreview), ['bearer', jwt]);
      socketRef.current = socket;
      socket.binaryType = 'arraybuffer';

      socket.onopen = () => {
        if (!mountedRef.current) return;

        const mimeType = getPreferredMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        recorderRef.current = recorder;
        setStatus('listening');

        recorder.ondataavailable = async (event) => {
          if (!event.data || event.data.size === 0) return;
          if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) return;

          const chunk = await event.data.arrayBuffer();
          if (chunk.byteLength === 0) return;

          socketRef.current.send(chunk);
        };

        recorder.onerror = () => {
          if (!mountedRef.current) return;
          setError('Microphone capture failed while recording.');
          setStatus('error');
          setIsHolding(false);
        };

        recorder.onstop = () => {
          if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
            finishSession();
            return;
          }

          setStatus((current) => (current === 'error' ? 'error' : 'processing'));
          socketRef.current.send(JSON.stringify({ type: 'Finalize' }));
        };

        recorder.start(250);
      };

      socket.onmessage = (event) => {
        if (!mountedRef.current) return;

        const raw = typeof event.data === 'string' ? event.data : '';
        if (!raw) return;

        const message = JSON.parse(raw) as DeepgramMessage;

        if (message.type === 'Results') {
          const transcript = normalizeTranscript(
            message.channel?.alternatives?.[0]?.transcript ?? '',
          );

          if (transcript) {
            if (message.is_final) {
              const merged = normalizeTranscript(`${liveFinalRef.current} ${transcript}`);
              liveFinalRef.current = merged;
              setFinalTranscript(merged);
              liveInterimRef.current = '';
              setInterimTranscript('');
            } else {
              liveInterimRef.current = transcript;
              setInterimTranscript(transcript);
            }
          }

          if (message.speech_final && finalizeRequestedRef.current) {
            sendCloseStream();
          }

          return;
        }

        if (message.type === 'UtteranceEnd' && finalizeRequestedRef.current) {
          sendCloseStream();
          return;
        }

        if (message.type === 'Error') {
          setError(message.error || 'Deepgram returned an error.');
          setStatus('error');
          setIsHolding(false);
        }
      };

      socket.onerror = () => {
        if (!mountedRef.current) return;
        setError('Deepgram websocket connection failed. Check the token helper and network.');
        setStatus('error');
        setIsHolding(false);
      };

      socket.onclose = () => {
        if (!mountedRef.current) return;
        finishSession();
      };
    } catch (caughtError) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : 'Could not start Deepgram live transcription.';

      if (/permission|denied|notallowed/i.test(message)) {
        setPermission('denied');
      }

      setError(message);
      setStatus('error');
      setIsHolding(false);
      destroyRecorder();
      destroySocket();
      destroyStream();
    }
  }, [
    destroyRecorder,
    destroySocket,
    destroyStream,
    finishSession,
    keytermPreview,
    resetLiveTranscript,
    sendCloseStream,
    status,
    support,
  ]);

  const stopListening = useCallback(() => {
    setIsHolding(false);
    finalizeRequestedRef.current = true;

    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      return;
    }

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      setStatus('processing');
      socketRef.current.send(JSON.stringify({ type: 'Finalize' }));
      return;
    }

    finishSession();
  }, [finishSession]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      destroyRecorder();
      destroySocket();
      destroyStream();
    };
  }, [destroyRecorder, destroySocket, destroyStream]);

  const state: HoldToTalkState = {
    support,
    permission,
    status,
    isHolding,
    interimTranscript,
    finalTranscript,
    lastTranscript,
    error,
    engineLabel: 'Deepgram live STT',
    keytermPreview,
  };

  return {
    ...state,
    startListening,
    stopListening,
    clearError,
  };
}