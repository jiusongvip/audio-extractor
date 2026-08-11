"use client";

import { useState, useRef, useCallback } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

type BatchState = "idle" | "loading" | "processing" | "done";

interface QueueItem {
  id: number;
  file: File;
  status: "queued" | "processing" | "done" | "error";
  progress: number;
  phase: string;
  outputUrl: string | null;
  outputName: string;
  outputSize: number;
  errorMsg: string;
}

interface FormatInfo {
  ext: string; codec: string; mime: string; lossless: boolean;
}

const FORMATS: Record<string, FormatInfo> = {
  mp3:  { ext: "mp3",  codec: "libmp3lame", mime: "audio/mpeg",  lossless: false },
  wav:  { ext: "wav",  codec: "pcm_s16le",  mime: "audio/wav",   lossless: true },
  aac:  { ext: "aac",  codec: "aac",        mime: "audio/aac",   lossless: false },
  flac: { ext: "flac", codec: "flac",       mime: "audio/flac",  lossless: true },
  ogg:  { ext: "ogg",  codec: "libvorbis",  mime: "audio/ogg",   lossless: false },
};

const SUPPORTED = ["mp4","mov","avi","mkv","webm","flv","wmv","3gp","m4v","mpg","mpeg"];

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + " MB";
  return (bytes / 1073741824).toFixed(2) + " GB";
}

function fmtDuration(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
}

let jobCounter = 0;

export default function BatchExtractorTool() {
  const [batchState, setBatchState] = useState<BatchState>("idle");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [format, setFormat] = useState("mp3");
  const [bitrate, setBitrate] = useState("256");
  const [dragOver, setDragOver] = useState(false);

  const ffmpegRef = useRef<FFmpeg | null>(null);
  const loadedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLossless = FORMATS[format]?.lossless;

  const loadEngine = useCallback(async () => {
    if (loadedRef.current) return;
    setBatchState("loading");
    const ffmpeg = new FFmpeg();
    ffmpeg.on("progress", () => {});
    await ffmpeg.load({
      coreURL: "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js",
      wasmURL: "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm",
    });
    ffmpegRef.current = ffmpeg;
    loadedRef.current = true;
    setBatchState("idle");
  }, []);

  const addFiles = useCallback((files: FileList | File[]) => {
    const newItems: QueueItem[] = [];
    for (const f of files) {
      const ext = f.name.split(".").pop()?.toLowerCase() || "";
      if (!SUPPORTED.includes(ext)) continue;
      const base = f.name.replace(/\.[^.]+$/, "");
      newItems.push({
        id: ++jobCounter,
        file: f,
        status: "queued",
        progress: 0,
        phase: "",
        outputUrl: null,
        outputName: base + "." + FORMATS[format].ext,
        outputSize: 0,
        errorMsg: "",
      });
    }
    setItems(prev => [...prev, ...newItems]);
  }, [format]);

  const removeItem = useCallback((id: number) => {
    setItems(prev => prev.filter(it => it.id !== id));
  }, []);

  const startBatch = useCallback(async () => {
    if (!ffmpegRef.current) return;
    const ffmpeg = ffmpegRef.current;
    const fmt = FORMATS[format];
    setBatchState("processing");

    // Process each item sequentially
    const updatedItems = [...items];
    for (let i = 0; i < updatedItems.length; i++) {
      if (updatedItems[i].status === "done") continue;

      updatedItems[i] = { ...updatedItems[i], status: "processing", phase: "Reading...", progress: 5 };
      setItems([...updatedItems]);

      try {
        const it = updatedItems[i];
        const ext = it.file.name.split(".").pop() || "mp4";
        const inName = `batch_${it.id}_in.${ext}`;
        const outName = `batch_${it.id}_out.${fmt.ext}`;

        await ffmpeg.writeFile(inName, await fetchFile(it.file));
        updatedItems[i] = { ...updatedItems[i], progress: 15, phase: "Decoding..." };
        setItems([...updatedItems]);

        const args = ["-i", inName, "-vn", "-acodec", fmt.codec];
        if (!fmt.lossless) args.push("-b:a", bitrate + "k");
        args.push("-y", outName);

        await ffmpeg.exec(args);

        updatedItems[i] = { ...updatedItems[i], progress: 90, phase: "Packaging..." };
        setItems([...updatedItems]);

        const data = await ffmpeg.readFile(outName);
        const blob = new Blob([data], { type: fmt.mime });
        const url = URL.createObjectURL(blob);

        updatedItems[i] = {
          ...updatedItems[i],
          status: "done",
          progress: 100,
          phase: "",
          outputUrl: url,
          outputSize: blob.size,
        };
        setItems([...updatedItems]);

        await ffmpeg.deleteFile(inName);
        await ffmpeg.deleteFile(outName);
      } catch (e) {
        updatedItems[i] = {
          ...updatedItems[i],
          status: "error",
          errorMsg: e instanceof Error ? e.message : "Failed",
        };
        setItems([...updatedItems]);
      }
    }
    setBatchState("done");
  }, [items, format, bitrate]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!loadedRef.current) loadEngine();
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  }, [addFiles, loadEngine]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => setDragOver(false), []);

  const handleBrowse = useCallback(() => {
    if (!loadedRef.current) loadEngine();
    fileInputRef.current?.click();
  }, [loadEngine]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) addFiles(e.target.files);
    e.target.value = "";
  }, [addFiles]);

  const queued = items.filter(i => i.status === "queued").length;
  const done = items.filter(i => i.status === "done").length;
  const errors = items.filter(i => i.status === "error").length;
  const processing = items.some(i => i.status === "processing");

  const dropClass = "bg-white border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer "
    + (dragOver ? "border-[var(--color-accent)] bg-[var(--color-accent-light)]/30 scale-[1.01] shadow-md"
      : items.length > 0 ? "border-[var(--color-accent)] bg-[var(--color-accent-light)]/10"
      : "border-[var(--color-border)] hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-light)]/10");

  return (
    <div>
      <input ref={fileInputRef} type="file" accept="video/*" multiple className="hidden" onChange={handleFileSelect} />

      {batchState === "loading" && (
        <div className="bg-white border border-[var(--color-border)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full border-2 border-[var(--color-accent)] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-[var(--color-text-primary)]">Preparing audio engine...</p>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-2">This may take a moment on first visit</p>
        </div>
      )}

      {items.length === 0 && batchState !== "loading" && (
        <div onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave}
          onClick={handleBrowse} className={dropClass}>
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[var(--color-surface)] flex items-center justify-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-tertiary)" strokeWidth="1.5">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
            </svg>
          </div>
          <p className="text-sm font-semibold text-[var(--color-text-primary)]">Drop videos here</p>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-1">or click to browse — select multiple files</p>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-4 bg-[var(--color-surface)] rounded-lg py-1.5 px-3 inline-block">
            MP4 MOV AVI MKV WebM FLV WMV 3GP
          </p>
        </div>
      )}

      {items.length > 0 && (
        <div className="space-y-3">
          {/* Add more button */}
          <div onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onClick={handleBrowse}
            className="bg-white border border-dashed border-[var(--color-border)] rounded-xl p-3 text-center transition-all cursor-pointer hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-light)]/5">
            <p className="text-xs font-semibold text-[var(--color-text-tertiary)]">+ Add more files</p>
          </div>

          {/* Settings */}
          <div className="flex gap-3">
            <select value={format} onChange={(e) => setFormat(e.target.value)}
              className="flex-1 p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white font-medium cursor-pointer"
              disabled={processing}>
              <option value="mp3">MP3</option><option value="wav">WAV</option><option value="aac">AAC</option><option value="flac">FLAC</option><option value="ogg">OGG</option>
            </select>
            <select value={bitrate} onChange={(e) => setBitrate(e.target.value)} disabled={isLossless || processing}
              className="flex-1 p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white font-medium cursor-pointer disabled:opacity-50">
              {isLossless ? <option>Lossless</option> : <><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="128">128 kbps</option></>}
            </select>
          </div>

          {/* Queue list */}
          <div className="bg-white border border-[var(--color-border)] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--color-text-primary)]">
                {items.length} file{items.length !== 1 ? "s" : ""}
                {done > 0 && ` · ${done} done`}
                {errors > 0 && ` · ${errors} error${errors !== 1 ? "s" : ""}`}
              </span>
            </div>
            <div className="divide-y divide-[var(--color-border)] max-h-80 overflow-y-auto">
              {items.map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-4 py-3">
                  {/* Status icon */}
                  <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{
                      background: item.status === "done" ? "#dcfce7" : item.status === "error" ? "#fee2e2" : item.status === "processing" ? "var(--color-accent-light)" : "var(--color-surface)",
                    }}>
                    {item.status === "queued" && <svg width="14" height="14" viewBox="0 0 14 14" fill="var(--color-text-tertiary)"><circle cx="7" cy="7" r="2"/></svg>}
                    {item.status === "processing" && <div className="w-3.5 h-3.5 rounded-full border-2 border-[var(--color-accent)] border-t-transparent animate-spin" />}
                    {item.status === "done" && <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#16a34a" strokeWidth="2"><path d="M3 7l3 3 5-5"/></svg>}
                    {item.status === "error" && <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#dc2626" strokeWidth="1.5"><path d="M4.5 4.5l5 5M9.5 4.5l-5 5"/></svg>}
                  </div>
                  {/* File info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[var(--color-text-primary)] truncate">{item.file.name}</p>
                    <p className="text-xs text-[var(--color-text-tertiary)]">
                      {formatSize(item.file.size)}
                      {item.status === "processing" && item.phase ? ` · ${item.phase}` : ""}
                      {item.status === "done" ? ` → ${formatSize(item.outputSize)}` : ""}
                      {item.status === "error" ? ` · ${item.errorMsg}` : ""}
                    </p>
                    {item.status === "processing" && (
                      <div className="mt-1 w-full bg-[var(--color-surface)] rounded-full h-1 overflow-hidden">
                        <div className="h-full bg-[var(--color-accent)] rounded-full transition-all" style={{ width: item.progress + "%" }} />
                      </div>
                    )}
                  </div>
                  {/* Actions */}
                  <div className="flex-shrink-0">
                    {item.status === "done" && item.outputUrl && (
                      <button onClick={() => { const a = document.createElement("a"); a.href = item.outputUrl!; a.download = item.outputName; a.click(); }}
                        className="text-xs font-semibold text-[var(--color-accent)] hover:underline px-2 py-1">
                        Download
                      </button>
                    )}
                    {(item.status === "queued" || item.status === "error") && (
                      <button onClick={() => removeItem(item.id)}
                        className="text-xs text-[var(--color-text-tertiary)] hover:text-red-500 transition-colors px-1 py-1">
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3l6 6M9 3l-6 6"/></svg>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Controls */}
          <div className="flex gap-3">
            {batchState !== "processing" && items.filter(i => i.status === "queued").length > 0 && (
              <button onClick={() => { if (!loadedRef.current) loadEngine().then(startBatch); else startBatch(); }}
                className="flex-1 py-3.5 px-6 bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-white rounded-xl font-semibold text-sm transition-all active:scale-[0.98]">
                Convert {items.filter(i => i.status === "queued").length} file{items.filter(i => i.status === "queued").length !== 1 ? "s" : ""}
              </button>
            )}
            {batchState === "done" && (
              <button onClick={() => {
                items.forEach(it => { if (it.outputUrl) URL.revokeObjectURL(it.outputUrl); });
                setItems([]); setBatchState("idle"); jobCounter = 0;
              }}
                className="flex-1 py-3.5 px-6 border border-[var(--color-border)] hover:bg-[var(--color-surface-hover)] rounded-xl font-semibold text-sm transition-all active:scale-[0.98]">
                Clear All & Start Over
              </button>
            )}
            {items.length > 0 && batchState !== "processing" && batchState !== "done" && (
              <button onClick={() => {
                items.forEach(it => { if (it.outputUrl) URL.revokeObjectURL(it.outputUrl); });
                setItems([]); jobCounter = 0;
              }}
                className="py-3.5 px-6 border border-[var(--color-border)] hover:bg-[var(--color-surface-hover)] rounded-xl font-semibold text-sm transition-all active:scale-[0.98]">
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
