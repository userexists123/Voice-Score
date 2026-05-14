import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveCommandTranscript } from '../lib/commandRecognition';
import type { FinalizedUtterance, Player } from '../types';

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

type DeepgramFinalizeResponse = {
  transcript?: string;
  confidence?: number;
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
  lastUtterance: FinalizedUtterance | null;
  error: string | null;
  engineLabel: string;
  keytermPreview: string[];
}

function normalizeTranscript(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function getPreferredMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];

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
    data = {};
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

function mergeFloat32Chunks(chunks: Float32Array[]): Float32Array {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Float32Array(totalLength);

  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }

  return result;
}

function downsampleBuffer(
  buffer: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number,
): Float32Array {
  if (outputSampleRate >= inputSampleRate) {
    return buffer;
  }

  const sampleRateRatio = inputSampleRate / outputSampleRate;
  const newLength = Math.round(buffer.length / sampleRateRatio);
  const result = new Float32Array(newLength);

  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * sampleRateRatio);
    let accum = 0;
    let count = 0;

    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }

    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
}

function encodePcmToWav(samples: Float32Array, sampleRate: number): Blob {
  const wavBuffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wavBuffer);

  function writeString(offset: number, value: string) {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  }

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  return new Blob([wavBuffer], { type: 'audio/wav' });
}

function buildWavFromCapturedPcm(
  chunks: Float32Array[],
  inputSampleRate: number,
  outputSampleRate = 16000,
): Blob | null {
  if (!chunks.length) {
    return null;
  }

  const merged = mergeFloat32Chunks(chunks);
  if (!merged.length) {
    return null;
  }

  const downsampled = downsampleBuffer(merged, inputSampleRate, outputSampleRate);
  return encodePcmToWav(downsampled, outputSampleRate);
}

async function runFinalPass(blob: Blob, keyterms: string[]): Promise<DeepgramFinalizeResponse> {
  const endpoint = import.meta.env.VITE_DEEPGRAM_FINALIZE_ENDPOINT;

  if (!endpoint) {
    throw new Error('Missing VITE_DEEPGRAM_FINALIZE_ENDPOINT.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'application/octet-stream',
      'x-keyterms': JSON.stringify(keyterms),
      'x-language': import.meta.env.VITE_DEEPGRAM_LANGUAGE || 'en',
      'x-model': import.meta.env.VITE_DEEPGRAM_MODEL || 'nova-3',
    },
    body: blob,
  });

  const text = await response.text();
  let data: DeepgramFinalizeResponse & { error?: string } = {};

  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    data = {};
  }

  if (!response.ok) {
    throw new Error(data.error || text || `Final transcription failed with status ${response.status}.`);
  }

  return {
    transcript: data.transcript ?? '',
    confidence: data.confidence ?? undefined,
  };
}

export function useHoldToTalk(options: UseHoldToTalkOptions) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const pcmSampleRateRef = useRef<number>(16000);

  const finalizeRequestedRef = useRef(false);
  const closeSentRef = useRef(false);
  const liveClosedRef = useRef(false);
  const finalPassDoneRef = useRef(false);
  const secondPassTranscriptRef = useRef('');
  const audioChunksRef = useRef<Blob[]>([]);
  const utteranceStartedAtRef = useRef<number | null>(null);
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
  const [lastUtterance, setLastUtterance] = useState<FinalizedUtterance | null>(null);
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

  const destroyAudioCapture = useCallback(() => {
    if (processorNodeRef.current) {
      processorNodeRef.current.onaudioprocess = null;
      processorNodeRef.current.disconnect();
      processorNodeRef.current = null;
    }

    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }

    if (zeroGainRef.current) {
      zeroGainRef.current.disconnect();
      zeroGainRef.current = null;
    }

    if (audioContextRef.current) {
      const context = audioContextRef.current;
      audioContextRef.current = null;
      void context.close().catch(() => undefined);
    }

    pcmChunksRef.current = [];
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

  const startAudioCapture = useCallback(async (stream: MediaStream) => {
    const AudioContextCtor =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextCtor) {
      pcmChunksRef.current = [];
      return;
    }

    const context = new AudioContextCtor();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const zeroGain = context.createGain();

    zeroGain.gain.value = 0;

    pcmSampleRateRef.current = context.sampleRate;
    pcmChunksRef.current = [];

    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      pcmChunksRef.current.push(new Float32Array(input));
    };

    source.connect(processor);
    processor.connect(zeroGain);
    zeroGain.connect(context.destination);

    audioContextRef.current = context;
    sourceNodeRef.current = source;
    processorNodeRef.current = processor;
    zeroGainRef.current = zeroGain;

    if (context.state === 'suspended') {
      await context.resume().catch(() => undefined);
    }
  }, []);

  const finalizeSession = useCallback(
    (finalPassTranscript: string) => {
      const fallbackLiveTranscript = normalizeTranscript(
        `${liveFinalRef.current} ${liveInterimRef.current}`,
      );
      const finalSourceTranscript = normalizeTranscript(finalPassTranscript || fallbackLiveTranscript);
      const resolved = resolveCommandTranscript(finalSourceTranscript, options.roster);
      const committedTranscript =
        resolved.canonicalTranscript || resolved.normalizedTranscript || finalSourceTranscript;
      const duration = utteranceStartedAtRef.current
        ? Math.max(0, Date.now() - utteranceStartedAtRef.current)
        : null;

      const utterance: FinalizedUtterance = {
        liveTranscript: fallbackLiveTranscript,
        finalTranscript: finalSourceTranscript,
        resolution: resolved,
        audioDurationMs: duration,
        finalizedAt: new Date().toISOString(),
      };

      if (committedTranscript && committedTranscript !== lastTranscriptRef.current) {
        lastTranscriptRef.current = committedTranscript;
        setLastTranscript(committedTranscript);
      }

      setLastUtterance(utterance);
      resetLiveTranscript();
      setIsHolding(false);
      setStatus((current) => (current === 'error' ? 'error' : 'idle'));
      destroyRecorder();
      destroySocket();
      destroyAudioCapture();
      destroyStream();
      finalizeRequestedRef.current = false;
      closeSentRef.current = false;
      liveClosedRef.current = false;
      finalPassDoneRef.current = false;
      secondPassTranscriptRef.current = '';
      audioChunksRef.current = [];
      utteranceStartedAtRef.current = null;
    },
    [destroyAudioCapture, destroyRecorder, destroySocket, destroyStream, options.roster, resetLiveTranscript],
  );

  const maybeComplete = useCallback(() => {
    if (!finalizeRequestedRef.current) {
      return;
    }

    if (!liveClosedRef.current || !finalPassDoneRef.current) {
      return;
    }

    finalizeSession(secondPassTranscriptRef.current);
  }, [finalizeSession]);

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
    audioChunksRef.current = [];
    pcmChunksRef.current = [];
    utteranceStartedAtRef.current = Date.now();
    finalizeRequestedRef.current = false;
    closeSentRef.current = false;
    liveClosedRef.current = false;
    finalPassDoneRef.current = false;
    secondPassTranscriptRef.current = '';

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

      await startAudioCapture(stream);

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
          audioChunksRef.current.push(event.data);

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

        recorder.onstop = async () => {
          setStatus((current) => (current === 'error' ? 'error' : 'processing'));

          try {
            const wavBlob =
              buildWavFromCapturedPcm(pcmChunksRef.current, pcmSampleRateRef.current) ||
              new Blob(audioChunksRef.current, {
                type: recorder.mimeType || getPreferredMimeType() || 'application/octet-stream',
              });

            const finalPass = await runFinalPass(wavBlob, keytermPreview);
            secondPassTranscriptRef.current = finalPass.transcript ?? '';
            finalPassDoneRef.current = true;
            maybeComplete();
          } catch (caughtError) {
            const message =
              caughtError instanceof Error
                ? caughtError.message
                : 'Second-pass transcription failed.';
            setError(message);
            secondPassTranscriptRef.current = '';
            finalPassDoneRef.current = true;
            maybeComplete();
          }

          if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
            liveClosedRef.current = true;
            maybeComplete();
            return;
          }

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
        liveClosedRef.current = true;
        maybeComplete();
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
      destroyAudioCapture();
      destroyStream();
      audioChunksRef.current = [];
      pcmChunksRef.current = [];
      utteranceStartedAtRef.current = null;
    }
  }, [
    destroyAudioCapture,
    destroyRecorder,
    destroySocket,
    destroyStream,
    keytermPreview,
    maybeComplete,
    resetLiveTranscript,
    sendCloseStream,
    startAudioCapture,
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

    liveClosedRef.current = true;
    finalPassDoneRef.current = true;
    maybeComplete();
  }, [maybeComplete]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      destroyRecorder();
      destroySocket();
      destroyAudioCapture();
      destroyStream();
    };
  }, [destroyAudioCapture, destroyRecorder, destroySocket, destroyStream]);

  const state: HoldToTalkState = {
    support,
    permission,
    status,
    isHolding,
    interimTranscript,
    finalTranscript,
    lastTranscript,
    lastUtterance,
    error,
    engineLabel: 'Deepgram live + PCM WAV second pass',
    keytermPreview,
  };

  return {
    ...state,
    startListening,
    stopListening,
    clearError,
  };
}