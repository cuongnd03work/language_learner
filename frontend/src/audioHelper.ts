import { wordAudioUrl } from "./api";

let activeAudio: HTMLAudioElement | null = null;
const prefetchedUrls = new Set<string>();

export async function playWordAudio(opts: {
  text?: string;
  cardId?: number;
  voice?: string;
  speed?: number;
  useImported?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: Error) => void;
}): Promise<HTMLAudioElement> {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }

  const url = wordAudioUrl(opts);
  const audio = new Audio(url);
  audio.preload = "auto";
  activeAudio = audio;

  audio.onplaying = () => opts.onStart?.();
  audio.onended = () => {
    if (activeAudio === audio) activeAudio = null;
    opts.onEnd?.();
  };
  audio.onerror = () => {
    if (activeAudio === audio) activeAudio = null;
    opts.onError?.(new Error("Could not play audio"));
    opts.onEnd?.();
  };

  try {
    await audio.play();
  } catch (err) {
    // Autoplay may be blocked before user gesture; fail gracefully
    opts.onEnd?.();
    if (err instanceof Error && err.name !== "NotAllowedError") {
      opts.onError?.(err);
    }
  }
  return audio;
}

export function stopActiveAudio(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
}

export function prefetchWordAudio(opts: {
  text?: string;
  cardId?: number;
  voice?: string;
  speed?: number;
}): void {
  const url = wordAudioUrl(opts);
  if (prefetchedUrls.has(url)) return;
  prefetchedUrls.add(url);
  fetch(url).catch(() => {
    prefetchedUrls.delete(url);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
