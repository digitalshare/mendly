import { useCallback, useRef, useState } from "react";
import { Camera, FileText, UploadCloud } from "lucide-react";

type Props = {
  accept: string;
  onFile: (file: File, progress: (pct: number) => void) => void | Promise<void>;
  helpText?: string;
  cameraCapture?: boolean;
};

export function FileDropzone({ accept, onFile, helpText, cameraCapture }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const handle = useCallback(async (file: File) => {
    setFileName(file.name);
    setProgress(0);
    // Real bytes-read progress via FileReader — feels honest, no network.
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    reader.onload = async () => {
      setProgress(100);
      await onFile(file, (pct) => setProgress(pct));
    };
    reader.readAsArrayBuffer(file);
  }, [onFile]);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handle(file);
      }}
      className={`rounded-3xl border-2 border-dashed p-6 text-center transition ${
        dragOver ? "border-clay bg-clay/5" : "border-border bg-card"
      }`}
    >
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-clay/15 ring-1 ring-clay/30">
        <UploadCloud className="h-5 w-5 text-clay" aria-hidden />
      </div>
      <p className="font-companion mt-3 text-lg text-pine">Drop a file here</p>
      <p className="mt-1 text-sm text-pine/60">{helpText ?? "PDF or image, up to 20MB."}</p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-oat active:scale-[0.97]"
        >
          <FileText className="h-4 w-4" /> Choose a file
        </button>
        {cameraCapture && (
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-medium text-pine active:scale-[0.97]"
          >
            <Camera className="h-4 w-4" /> Take a photo
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); }}
        />
        {cameraCapture && (
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); }}
          />
        )}
      </div>

      {progress !== null && (
        <div className="mt-5 text-left">
          <div className="mb-1.5 flex items-center justify-between text-xs text-pine/65">
            <span className="truncate">{fileName}</span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-border">
            <div
              className="h-full bg-clay transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
