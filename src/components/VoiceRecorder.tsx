import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Square } from "lucide-react";

type Props = {
  onComplete: (blob: Blob, durationSec: number) => void;
};

/**
 * Real microphone recorder using MediaRecorder + AudioContext analyser for
 * an amplitude bar visualiser. Falls back gracefully if mic permission is
 * denied — the caller can prompt the user to upload a transcript instead.
 */
export function VoiceRecorder({ onComplete }: Props) {
  const [state, setState] = useState<"idle" | "recording" | "ready">("idle");
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [bars, setBars] = useState<number[]>(Array(32).fill(0.1));

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const blobRef = useRef<Blob | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const cleanup = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearInterval(timerRef.current);
    mediaRef.current?.stream.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
    rafRef.current = null;
    timerRef.current = null;
    audioCtxRef.current = null;
    analyserRef.current = null;
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser doesn't support recording. Try uploading a transcript instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        blobRef.current = blob;
        setState("ready");
      };
      mediaRef.current = mr;

      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const buckets: number[] = [];
        const step = Math.floor(data.length / 32);
        for (let i = 0; i < 32; i++) {
          let sum = 0;
          for (let j = 0; j < step; j++) sum += data[i * step + j];
          buckets.push(Math.max(0.06, (sum / step) / 255));
        }
        setBars(buckets);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      const t0 = Date.now();
      setSeconds(0);
      timerRef.current = window.setInterval(() => setSeconds(Math.floor((Date.now() - t0) / 1000)), 250);

      mr.start();
      setState("recording");
    } catch (err) {
      console.error(err);
      setError("Mendly couldn't reach your microphone. You can upload a transcript instead.");
    }
  }

  function stop() {
    if (mediaRef.current?.state === "recording") mediaRef.current.stop();
    cleanup();
  }

  function togglePlay() {
    if (!blobRef.current) return;
    if (!audioElRef.current) {
      audioElRef.current = new Audio(URL.createObjectURL(blobRef.current));
      audioElRef.current.onended = () => setPlaying(false);
    }
    if (playing) { audioElRef.current.pause(); setPlaying(false); }
    else { audioElRef.current.play(); setPlaying(true); }
  }

  function save() {
    if (blobRef.current) onComplete(blobRef.current, seconds);
  }

  function reset() {
    blobRef.current = null;
    setSeconds(0);
    setPlaying(false);
    setState("idle");
    setBars(Array(32).fill(0.1));
  }

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
      <div className="flex h-20 items-end gap-1 rounded-2xl bg-oat/60 px-4">
        {bars.map((b, i) => (
          <span
            key={i}
            className="flex-1 rounded-full transition-all duration-75"
            style={{
              height: `${Math.max(8, b * 100)}%`,
              backgroundColor: state === "recording" ? "var(--clay)" : "rgb(31 58 52 / 0.3)",
            }}
          />
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="font-companion text-2xl tabular-nums text-pine">{mmss}</p>
        <p className="text-xs uppercase tracking-wider text-pine/55">
          {state === "idle" && "Ready to record"}
          {state === "recording" && "Recording…"}
          {state === "ready" && "Recorded"}
        </p>
      </div>

      {error && (
        <p className="mt-3 rounded-2xl bg-clay/10 p-3 text-sm text-pine ring-1 ring-clay/30">{error}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {state === "idle" && (
          <button type="button" onClick={start}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-oat active:scale-[0.97]">
            <Mic className="h-4 w-4" /> Start recording
          </button>
        )}
        {state === "recording" && (
          <button type="button" onClick={stop}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-clay px-5 text-sm font-medium text-white active:scale-[0.97]">
            <Square className="h-4 w-4 fill-white" /> Stop
          </button>
        )}
        {state === "ready" && (
          <>
            <button type="button" onClick={togglePlay}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-medium text-pine active:scale-[0.97]">
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-pine" />}
              {playing ? "Pause" : "Play back"}
            </button>
            <button type="button" onClick={reset}
                    className="inline-flex h-11 items-center rounded-full px-4 text-sm font-medium text-pine/60 hover:text-pine">
              Re-record
            </button>
            <button type="button" onClick={save}
                    className="ml-auto inline-flex h-11 items-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-oat active:scale-[0.97]">
              Send to Mendly
            </button>
          </>
        )}
      </div>
    </div>
  );
}
