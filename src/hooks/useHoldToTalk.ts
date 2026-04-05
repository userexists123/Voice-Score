// src/hooks/useHoldToTalk.ts
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SpeechSupportStatus = 'supported' | 'unsupported';
type MicPermissionState = 'idle' | 'requesting' | 'granted' | 'denied';
type CaptureStatus = 'idle' | 'listening' | 'processing' | 'error';

type BrowserSpeechRecognitionAlternative = {
  transcript: string;
  confidence?: number;
};

type BrowserSpeechRecognitionResult = {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
};

type BrowserSpeechRecognitionResultList = {
  length: number;
  [index: number]: BrowserSpeechRecognitionResult;
};

type BrowserSpeechRecognitionEvent = Event & {
  resultIndex: number;
  results: BrowserSpeechRecognitionResultList;
};

type BrowserSpeechRecognitionErrorEvent = Event & {
  error?: string;
  message?: string;
};

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: ((event: Event) => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: ((event: Event) => void) | null;
  start: () => void;
  stop: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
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
}

function getSpeechRecognitionConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;

  const speechWindow = window as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

function normalizeTranscript(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function useHoldToTalk() {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const isMountedRef = useRef(true);
  const interimTranscriptRef = useRef('');
  const finalTranscriptRef = useRef('');

  const [permission, setPermission] = useState<MicPermissionState>('idle');
  const [status, setStatus] = useState<CaptureStatus>('idle');
  const [isHolding, setIsHolding] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const support = useMemo<SpeechSupportStatus>(() => {
    return getSpeechRecognitionConstructor() ? 'supported' : 'unsupported';
  }, []);

  const resetLiveTranscript = useCallback(() => {
    interimTranscriptRef.current = '';
    finalTranscriptRef.current = '';
    setInterimTranscript('');
    setFinalTranscript('');
  }, []);

  const cleanupRecognition = useCallback(() => {
    if (!recognitionRef.current) return;

    recognitionRef.current.onstart = null;
    recognitionRef.current.onresult = null;
    recognitionRef.current.onerror = null;
    recognitionRef.current.onend = null;
    recognitionRef.current = null;
  }, []);

  const stopListening = useCallback(() => {
    setIsHolding(false);

    if (!recognitionRef.current) {
      setStatus((current) => (current === 'processing' ? 'idle' : current));
      return;
    }

    setStatus('processing');
    recognitionRef.current.stop();
  }, []);

  const startListening = useCallback(async () => {
    const RecognitionCtor = getSpeechRecognitionConstructor();

    if (!RecognitionCtor) {
      setError('This browser does not support live speech recognition for Phase 3.');
      setStatus('error');
      setPermission('idle');
      return;
    }

    if (recognitionRef.current || status === 'listening' || status === 'processing') {
      return;
    }

    setError(null);
    setIsHolding(true);
    setPermission('requesting');
    setStatus('idle');
    resetLiveTranscript();

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      }
      setPermission('granted');
    } catch {
      setPermission('denied');
      setStatus('error');
      setIsHolding(false);
      setError('Microphone permission was denied. Allow mic access and try again.');
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (!isMountedRef.current) return;
      setStatus('listening');
    };

    recognition.onresult = (event) => {
      if (!isMountedRef.current) return;

      let nextInterim = '';
      let nextFinal = '';

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = normalizeTranscript(result[0]?.transcript ?? '');

        if (!transcript) continue;

        if (result.isFinal) {
          nextFinal = `${nextFinal} ${transcript}`.trim();
        } else {
          nextInterim = `${nextInterim} ${transcript}`.trim();
        }
      }

      if (nextFinal) {
        const mergedFinal = normalizeTranscript(`${finalTranscriptRef.current} ${nextFinal}`);
        finalTranscriptRef.current = mergedFinal;
        setFinalTranscript(mergedFinal);
      }

      interimTranscriptRef.current = nextInterim;
      setInterimTranscript(nextInterim);
    };

    recognition.onerror = (event) => {
      if (!isMountedRef.current) return;

      const code = event.error ?? 'unknown';

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setPermission('denied');
        setError('Microphone permission was denied. Allow mic access and try again.');
      } else if (code === 'no-speech') {
        setError('No speech was detected. Hold the button and speak closer to the mic.');
      } else if (code === 'audio-capture') {
        setError('No microphone input was available. Check the device mic and try again.');
      } else {
        setError(`Speech recognition error: ${code}.`);
      }

      setStatus('error');
      setIsHolding(false);
    };

    recognition.onend = () => {
      if (!isMountedRef.current) return;

      const completedTranscript = normalizeTranscript(
        `${finalTranscriptRef.current} ${interimTranscriptRef.current}`,
      );

      if (completedTranscript) {
        setLastTranscript(completedTranscript);
      }

      resetLiveTranscript();
      setStatus((current) => (current === 'error' ? 'error' : 'idle'));
      setIsHolding(false);
      cleanupRecognition();
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [cleanupRecognition, resetLiveTranscript, status]);

  const clearError = useCallback(() => {
    setError(null);
    setStatus('idle');
  }, []);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;

      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }

      cleanupRecognition();
    };
  }, [cleanupRecognition]);

  const state: HoldToTalkState = {
    support,
    permission,
    status,
    isHolding,
    interimTranscript,
    finalTranscript,
    lastTranscript,
    error,
  };

  return {
    ...state,
    startListening,
    stopListening,
    clearError,
  };
}