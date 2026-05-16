import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveCommandTranscript } from '../lib/commandRecognition';
import { createId } from '../lib/ids';
import type { FinalizedUtterance, Player } from '../types';

type SpeechSupportStatus = 'supported' | 'unsupported';
type MicPermissionState = 'idle' | 'requesting' | 'granted' | 'denied';
type CaptureStatus = 'idle' | 'connecting' | 'listening' | 'processing' | 'error';
type UtterancePhase = 'idle' | 'recording' | 'finalizing';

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
  isRefining: boolean;
  sessionReady: boolean;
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
    endpointing: import.meta.env.VITE_DEEPGRAM_ENDPOINTING_MS || '180',
    utterance_end_ms: import.meta.env.VITE_DEEPGRAM_UTTERANCE_END_MS || '450',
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
      ttl_seconds: 300,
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

  const ratio = inputSampleRate / outputSampleRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);

  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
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

function isBetterResolution(nextTranscript: string, currentTranscript: string, roster: Player[]) {
  const currentResolution = resolveCommandTranscript(currentTranscript, roster);
  const nextResolution = resolveCommandTranscript(nextTranscript, roster);

  if (nextResolution.confidence > currentResolution.confidence + 0.05) {
    return true;
  }

  if (
    nextResolution.confidence >= currentResolution.confidence - 0.02 &&
    nextResolution.player1Id &&
    !currentResolution.player1Id
  ) {
    return true;
  }

  return false;
}

export function useHoldToTalk(options: UseHoldToTalkOptions) {
  const streamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const sessionPromiseRef = useRef<Promise<void> | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);

  const pcmChunksRef = useRef<Float32Array[]>([]);
  const pcmSampleRateRef = useRef<number>(16000);

  const liveFinalRef = useRef('');
  const liveInterimRef = useRef('');
  const utterancePhaseRef = useRef<UtterancePhase>('idle');
  const capturePcmEnabledRef = useRef(false);
  const lastTranscriptRef = useRef('');
  const currentUtteranceIdRef = useRef<string | null>(null);
  const currentUtteranceStartedAtRef = useRef<number | null>(null);
  const pendingHoldRef = useRef(false);
  const mountedRef = useRef(true);

  const [permission, setPermission] = useState<MicPermissionState>('idle');
  const [status, setStatus] = useState<CaptureStatus>('idle');
  const [isHolding, setIsHolding] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastUtterance, setLastUtterance] = useState<FinalizedUtterance | null>(null);
  const [error, setError] = useState<string | null>(null);

  const support = useMemo<SpeechSupportStatus>(() => {
    if (typeof window === 'undefined') return 'unsupported';
    return typeof MediaRecorder !== 'undefined' &&
      typeof WebSocket !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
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

  const clearError = useCallback(() => {
    setError(null);
    if (sessionReady && utterancePhaseRef.current === 'idle') {
      setStatus('idle');
    }
  }, [sessionReady]);

  const commitUtterance = useCallback(
    (utteranceId: string, sourceTranscript: string, isRefined: boolean) => {
      const resolved = resolveCommandTranscript(sourceTranscript, options.roster);
      const committedTranscript =
        resolved.canonicalTranscript || resolved.normalizedTranscript || sourceTranscript;
      const duration = currentUtteranceStartedAtRef.current
        ? Math.max(0, Date.now() - currentUtteranceStartedAtRef.current)
        : null;

      const utterance: FinalizedUtterance = {
        utteranceId,
        liveTranscript: normalizeTranscript(`${liveFinalRef.current} ${liveInterimRef.current}`),
        finalTranscript: sourceTranscript,
        resolution: resolved,
        audioDurationMs: duration,
        finalizedAt: new Date().toISOString(),
        isRefined,
      };

      if (committedTranscript && committedTranscript !== lastTranscriptRef.current) {
        lastTranscriptRef.current = committedTranscript;
        setLastTranscript(committedTranscript);
      }

      setLastUtterance(utterance);
    },
    [options.roster],
  );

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
      if (!capturePcmEnabledRef.current) {
        return;
      }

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

  const beginRecording = useCallback(() => {
    if (
      !recorderRef.current ||
      recorderRef.current.state !== 'inactive' ||
      !socketRef.current ||
      socketRef.current.readyState !== WebSocket.OPEN ||
      utterancePhaseRef.current !== 'idle'
    ) {
      return;
    }

    resetLiveTranscript();
    currentUtteranceIdRef.current = createId('utt');
    currentUtteranceStartedAtRef.current = Date.now();
    pcmChunksRef.current = [];
    capturePcmEnabledRef.current = true;
    utterancePhaseRef.current = 'recording';
    setIsHolding(true);
    setStatus('listening');
    recorderRef.current.start(100);
  }, [resetLiveTranscript]);

  const ensureSessionReady = useCallback(async () => {
    if (support === 'unsupported') {
      setStatus('error');
      setError('This browser does not support the required live audio APIs.');
      return false;
    }

    if (
      streamRef.current &&
      socketRef.current &&
      socketRef.current.readyState === WebSocket.OPEN &&
      recorderRef.current
    ) {
      setSessionReady(true);
      setStatus('idle');
      return true;
    }

    if (sessionPromiseRef.current) {
      await sessionPromiseRef.current.catch(() => undefined);
      return Boolean(
        streamRef.current &&
          socketRef.current &&
          socketRef.current.readyState === WebSocket.OPEN &&
          recorderRef.current,
      );
    }

    sessionPromiseRef.current = (async () => {
      setError(null);
      setStatus('connecting');
      setSessionReady(false);
      setPermission('requesting');

      const token = await fetchTempToken();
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

      const socket = new WebSocket(buildDeepgramUrl(keytermPreview), ['bearer', token]);
      socketRef.current = socket;
      socket.binaryType = 'arraybuffer';

      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => {
          if (!mountedRef.current) {
            resolve();
            return;
          }

          const mimeType = getPreferredMimeType();
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream);

          recorderRef.current = recorder;

          recorder.ondataavailable = async (event) => {
            if (!event.data || event.data.size === 0) return;
            if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) return;

            const chunk = await event.data.arrayBuffer();
            if (!chunk.byteLength) return;

            socketRef.current.send(chunk);
          };

          recorder.onerror = () => {
            if (!mountedRef.current) return;
            setError('Microphone capture failed while recording.');
            setStatus('error');
            setIsHolding(false);
            utterancePhaseRef.current = 'idle';
            capturePcmEnabledRef.current = false;
          };

          recorder.onstop = async () => {
            const utteranceId = currentUtteranceIdRef.current;
            const wavBlob = buildWavFromCapturedPcm(
              pcmChunksRef.current,
              pcmSampleRateRef.current,
            );
            capturePcmEnabledRef.current = false;
            pcmChunksRef.current = [];

            if (!utteranceId || !wavBlob) {
              return;
            }

            setIsRefining(true);

            try {
              const refined = await runFinalPass(wavBlob, keytermPreview);
              const refinedTranscript = normalizeTranscript(refined.transcript ?? '');
              const currentCommitted = lastUtterance?.utteranceId === utteranceId ? lastUtterance.finalTranscript : '';

              if (
                refinedTranscript &&
                (!currentCommitted || isBetterResolution(refinedTranscript, currentCommitted, options.roster))
              ) {
                commitUtterance(utteranceId, refinedTranscript, true);
              }
            } catch {
              // keep provisional command
            } finally {
              setIsRefining(false);
            }
          };

          setSessionReady(true);
          setStatus('idle');
          resolve();
        };

        socket.onerror = () => {
          reject(new Error('Deepgram websocket connection failed. Check the token helper and network.'));
        };

        socket.onmessage = (event) => {
          if (!mountedRef.current) return;

          const raw = typeof event.data === 'string' ? event.data : '';
          if (!raw) return;

          const message = JSON.parse(raw) as DeepgramMessage;

          if (message.type === 'Results') {
            if (utterancePhaseRef.current === 'idle') {
              return;
            }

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

            if (utterancePhaseRef.current === 'finalizing' && message.speech_final) {
              utterancePhaseRef.current = 'idle';
            }

            return;
          }

          if (message.type === 'UtteranceEnd' && utterancePhaseRef.current === 'finalizing') {
            utterancePhaseRef.current = 'idle';
            return;
          }

          if (message.type === 'Error') {
            setError(message.error || 'Deepgram returned an error.');
            setStatus('error');
            setIsHolding(false);
            utterancePhaseRef.current = 'idle';
            capturePcmEnabledRef.current = false;
          }
        };

        socket.onclose = () => {
          if (!mountedRef.current) return;

          setSessionReady(false);
          if (utterancePhaseRef.current !== 'idle') {
            setError('Deepgram live session closed unexpectedly.');
            setStatus('error');
          }
        };
      });
    })();

    try {
      await sessionPromiseRef.current;
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : 'Could not start Deepgram live transcription.';
      if (/permission|denied|notallowed/i.test(message)) {
        setPermission('denied');
      }
      setError(message);
      setStatus('error');
      setSessionReady(false);
    } finally {
      sessionPromiseRef.current = null;
    }

    return Boolean(
      streamRef.current &&
        socketRef.current &&
        socketRef.current.readyState === WebSocket.OPEN &&
        recorderRef.current,
    );
  }, [commitUtterance, keytermPreview, lastUtterance, options.roster, startAudioCapture, support]);

  const startListening = useCallback(async () => {
    pendingHoldRef.current = true;

    if (error) {
      setError(null);
    }

    if (sessionReady) {
      beginRecording();
      return;
    }

    const ready = await ensureSessionReady();

    if (!mountedRef.current) {
      return;
    }

    if (ready && pendingHoldRef.current) {
      beginRecording();
    }
  }, [beginRecording, ensureSessionReady, error, sessionReady]);

  const stopListening = useCallback(() => {
    pendingHoldRef.current = false;

    if (!recorderRef.current || recorderRef.current.state === 'inactive') {
      setIsHolding(false);
      if (sessionReady) {
        setStatus('idle');
      }
      return;
    }

    const utteranceId = currentUtteranceIdRef.current;
    const provisionalTranscript = normalizeTranscript(
      `${liveFinalRef.current} ${liveInterimRef.current}`,
    );

    if (utteranceId && provisionalTranscript) {
      commitUtterance(utteranceId, provisionalTranscript, false);
    }

    setIsHolding(false);
    setStatus('idle');
    utterancePhaseRef.current = 'finalizing';
    recorderRef.current.stop();

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'Finalize' }));
    }
  }, [commitUtterance, sessionReady]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      pendingHoldRef.current = false;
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
    isRefining,
    sessionReady,
    interimTranscript,
    finalTranscript,
    lastTranscript,
    lastUtterance,
    error,
    engineLabel: 'Deepgram warm session + background refine',
    keytermPreview,
  };

  return {
    ...state,
    startListening,
    stopListening,
    clearError,
  };
}