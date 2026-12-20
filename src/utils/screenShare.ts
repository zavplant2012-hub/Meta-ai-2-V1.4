import { ScreenImagePayload, computeScaledDimensions } from '../lib/meta2Rules';

export interface CapturedScreenFrame {
  payload: ScreenImagePayload;
  thumbnailDataUrl: string;
}

export function isScreenShareSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function'
  );
}

export async function startScreenShareStream(): Promise<MediaStream> {
  if (!isScreenShareSupported()) {
    throw new Error(
      'Screen sharing is not supported in this browser. Try desktop Chrome, Edge, or an updated browser window.',
    );
  }

  return navigator.mediaDevices.getDisplayMedia({
    video: {
      frameRate: { ideal: 5, max: 15 },
    },
    audio: false,
  });
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function captureScreenFrame(video: HTMLVideoElement): CapturedScreenFrame | null {
  const rawWidth = video.videoWidth;
  const rawHeight = video.videoHeight;
  if (!rawWidth || !rawHeight) {
    return null;
  }

  const { width, height } = computeScaledDimensions(rawWidth, rawHeight, 1280);
  if (!width || !height) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, width, height);
  const fullDataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const commaIdx = fullDataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  const data = fullDataUrl.slice(commaIdx + 1);

  const thumbSize = computeScaledDimensions(rawWidth, rawHeight, 320);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbSize.width;
  thumbCanvas.height = thumbSize.height;
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = fullDataUrl;
  if (thumbCtx) {
    thumbCtx.drawImage(video, 0, 0, thumbSize.width, thumbSize.height);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
  }

  return {
    payload: {
      data,
      mimeType: 'image/jpeg',
    },
    thumbnailDataUrl,
  };
}
