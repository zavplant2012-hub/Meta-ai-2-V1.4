import {
  HELIO_SPEED_DEFAULT,
  HelioVoiceName,
  clampHelioVoiceSpeed,
  helioSpeedToPlaybackRate,
  prepareTextForSpeech,
} from '../lib/meta2Rules';

export interface HelioVoiceResult {
  audioBase64: string;
  mimeType: string;
}

const STREAM_SAMPLE_RATE = 24000;
let sharedAudioContext: AudioContext | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedAudioContext = new Ctor({ sampleRate: STREAM_SAMPLE_RATE });
  } catch {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

export function unlockHelioAudioContext(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore autoplay resume rejection outside direct user gesture
    });
  }
}

export interface StreamHelioOptions {
  text: string;
  voice?: HelioVoiceName;
  speed?: number;
  signal?: AbortSignal;
  initialStartTime?: number;
  onStartPlaying?: () => void;
  onRegisterStopper?: (stop: () => void) => void;
}

export interface StreamHelioResult {
  endTime: number;
  waitForPlaybackEnd: () => Promise<void>;
}

export async function streamHelioVoicePlayback({
  text,
  voice = 'Puck',
  speed = HELIO_SPEED_DEFAULT,
  signal,
  initialStartTime = 0,
  onStartPlaying,
  onRegisterStopper,
}: StreamHelioOptions): Promise<StreamHelioResult> {
  const cleanText = prepareTextForSpeech(text);
  if (!cleanText) {
    return {
      endTime: initialStartTime,
      waitForPlaybackEnd: async () => {},
    };
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) {
    throw new Error('Web Audio playback is not available in this browser.');
  }

  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const clampedSpeed = clampHelioVoiceSpeed(speed);
  const playbackRate = helioSpeedToPlaybackRate(clampedSpeed);

  const response = await fetch('/api/tts/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: cleanText, voice, speed: clampedSpeed }),
    signal,
  });

  if (!response.ok || !response.body) {
    let errMsg = 'Meta Helio Voice could not generate audio right now.';
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) {
        errMsg = payload.error;
      }
    } catch {
      // Ignore parse failures
    }
    throw new Error(errMsg);
  }

  const activeSources = new Set<AudioBufferSourceNode>();
  let stopped = false;

  const stopAllSources = () => {
    stopped = true;
    for (const source of activeSources) {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped source
      }
      source.disconnect();
    }
    activeSources.clear();
  };

  onRegisterStopper?.(stopAllSources);

  const onAbort = () => stopAllSources();
  signal?.addEventListener('abort', onAbort, { once: true });

  const reader = response.body.getReader();
  let leftoverByte: number | null = null;
  let nextStartTime = Math.max(ctx.currentTime + 0.015, initialStartTime);
  let startedPlaying = false;
  let lastEndPromise: Promise<void> = Promise.resolve();

  try {
    while (!stopped) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      let combined: Uint8Array;
      if (leftoverByte !== null) {
        combined = new Uint8Array(value.byteLength + 1);
        combined[0] = leftoverByte;
        combined.set(value, 1);
        leftoverByte = null;
      } else {
        combined = value;
      }

      const evenLength = combined.byteLength - (combined.byteLength % 2);
      if (combined.byteLength % 2 === 1) {
        leftoverByte = combined[combined.byteLength - 1];
      }
      if (evenLength < 2) continue;

      const sampleCount = evenLength / 2;
      const floatSamples = new Float32Array(sampleCount);
      const view = new DataView(combined.buffer, combined.byteOffset, evenLength);
      for (let i = 0; i < sampleCount; i += 1) {
        floatSamples[i] = view.getInt16(i * 2, true) / 32768;
      }

      const audioBuffer = ctx.createBuffer(1, sampleCount, STREAM_SAMPLE_RATE);
      audioBuffer.getChannelData(0).set(floatSamples);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = playbackRate;
      source.connect(ctx.destination);

      const scheduledAt = Math.max(ctx.currentTime + 0.015, nextStartTime);
      nextStartTime = scheduledAt + audioBuffer.duration / playbackRate;
      activeSources.add(source);

      lastEndPromise = new Promise<void>((resolve) => {
        source.onended = () => {
          activeSources.delete(source);
          source.disconnect();
          resolve();
        };
      });

      source.start(scheduledAt);
      if (!startedPlaying) {
        startedPlaying = true;
        onStartPlaying?.();
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }

  return {
    endTime: nextStartTime,
    waitForPlaybackEnd: () => (stopped ? Promise.resolve() : lastEndPromise),
  };
}

export async function fetchHelioVoiceAudio(
  text: string,
  signal?: AbortSignal,
  voice: HelioVoiceName = 'Puck',
  speed: number = HELIO_SPEED_DEFAULT,
): Promise<HelioVoiceResult> {
  const clampedSpeed = clampHelioVoiceSpeed(speed);
  const response = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, speed: clampedSpeed }),
    signal,
  });

  if (!response.ok) {
    let errMsg = 'Meta Helio Voice could not generate audio right now.';
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) {
        errMsg = payload.error;
      }
    } catch {
      // Ignore parse failures
    }
    throw new Error(errMsg);
  }

  const data = (await response.json()) as { audioBase64?: string; mimeType?: string };
  if (!data?.audioBase64) {
    throw new Error('No voice audio came back from Meta Helio Voice.');
  }

  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
  };
}

export function base64ToAudioBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}
