"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

type ToolState = "idle" | "loading" | "ready" | "processing" | "done" | "error";

interface FormatInfo {
  ext: string;
  codec: string;
  mime: string;
  lossless: boolean;
}

const FORMATS: Record<string, FormatInfo> = {
  mp3:  { ext: "mp3",  codec: "libmp3lame", mime: "audio/mpeg",  lossless: false },
  wav:  { ext: "wav",  codec: "pcm_s16le",  mime: "audio/wav",   lossless: true },
  aac:  { ext: "aac",  codec: "aac",        mime: "audio/aac",   lossless: false },
  flac: { ext: "flac", codec: "flac",       mime: "audio/flac",  lossless: true },
  ogg:  { ext: "ogg",  codec: "libvorbis",  mime: "audio/ogg",   lossless: false },
};

const SUPPORTED_INPUT = ["mp4","mov","avi","mkv","webm","flv","wmv","3gp","m4v","mpg","mpeg"];
const BITRATES = ["320","256","192","128"];
const SAMPLE_RATES = ["48000","44100","22050"];
const CHANNELS = ["stereo","mono"];

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + " MB";
  return (bytes / 1073741824).toFixed(2) + " GB";
}

function estimateOutputSize(durationSec: number, format: string, bitrateKbps: string, channels: string): string {
  const fmt = FORMATS[format];
  if (!durationSec || durationSec <= 0) return "";
  if (fmt.lossless) {
    const sr = 44100;
    const ch = channels === "mono" ? 1 : 2;
    const bytesPerSample = format === "flac" ? 1.2 : 2; // FLAC ~60% of WAV
    const size = sr * ch * bytesPerSample * durationSec;
    return formatSize(size);
  }
  const kbps = parseInt(bitrateKbps) || 256;
  const size = (kbps * 1000 * durationSec) / 8;
  return formatSize(size);
}

interface Props {
  initialFormat?: string;
  showTrim?: boolean;
}

export default function AudioExtractorTool({ initialFormat = "mp3", showTrim = true }: Props) {
  const [state, setState] = useState<ToolState>("idle");
  const [engineProgress, setEngineProgress] = useState(0);
  const [engineMsg, setEngineMsg] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [format, setFormat] = useState(initialFormat);
  const [bitrate, setBitrate] = useState("256");
  const [sampleRate, setSampleRate] = useState("44100");
  const [channels, setChannels] = useState("stereo");
  const [trimStart, setTrimStart] = useState("0");
  const [trimEnd, setTrimEnd] = useState("");
  const [convertPhase, setConvertPhase] = useState("");
  const [convertProgress, setConvertProgress] = useState(0);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputName, setOutputName] = useState("");
  const [outputSize, setOutputSize] = useState(0);
  const [estimatedSize, setEstimatedSize] = useState("");
  const [videoDuration, setVideoDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const ffmpegRef = useRef<FFmpeg | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadedRef = useRef(false);
  const [showCustom, setShowCustom] = useState(false);

  // Quick presets for common use cases
  const PRESETS = [
    { id: "music",    label: "Music",    desc: "Best quality for songs",      format: "mp3",  bitrate: "320", sampleRate: "44100", channels: "stereo" },
    { id: "voice",    label: "Voice",    desc: "Optimized for speech/podcasts", format: "mp3",  bitrate: "128", sampleRate: "22050", channels: "mono" },
    { id: "lossless", label: "Lossless", desc: "Zero quality loss for pros",   format: "wav",  bitrate: "",    sampleRate: "48000", channels: "stereo" },
  ];

  // Apply preset when selected
  const applyPreset = useCallback((preset: typeof PRESETS[0]) => {
    setFormat(preset.format);
    if (preset.bitrate) setBitrate(preset.bitrate);
    setSampleRate(preset.sampleRate);
    setChannels(preset.channels);
    setShowCustom(false);
  }, []);

  const isLossless = FORMATS[format]?.lossless;

  // Reset state on format change
  useEffect(() => { setFormat(initialFormat); }, [initialFormat]);

  // Eagerly preload FFmpeg engine on mount (after a short delay)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!loadedRef.current) loadEngine();
    }, 800);
    return () => clearTimeout(timer);
  }, []);

  const loadEngine = useCallback(async () => {
    if (loadedRef.current) return;
    setState("loading");
    setEngineMsg("Downloading audio engine...");
    setEngineProgress(5);

    try {
      const ffmpeg = new FFmpeg();

      ffmpeg.on("progress", ({ progress: p }) => {
        const pct = Math.round(p * 100);
        setEngineProgress(pct);
        if (p < 0.3) setEngineMsg("Downloading audio engine...");
        else if (p < 0.7) setEngineMsg("Initializing WebAssembly...");
        else if (p < 0.95) setEngineMsg("Configuring codecs...");
        else setEngineMsg("Engine ready");
      });

      await ffmpeg.load({
        coreURL: "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js",
        wasmURL: "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm",
      });

      ffmpegRef.current = ffmpeg;
      loadedRef.current = true;
      setEngineProgress(100);
      setState("idle");
    } catch (e) {
      console.error("FFmpeg load failed:", e);
      setErrorMsg(e instanceof Error ? e.message : "Failed to load audio engine. Please refresh and try again.");
      setState("error");
    }
  }, []);

  const getVideoDuration = useCallback((file: File): Promise<number> => {
    return new Promise((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = () => {
        resolve(video.duration);
        URL.revokeObjectURL(video.src);
      };
      video.onerror = () => resolve(0);
      video.src = URL.createObjectURL(file);
    });
  }, []);

  const handleFile = useCallback(async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!SUPPORTED_INPUT.includes(ext)) {
      setErrorMsg("Unsupported format: ." + ext + ". Supported: MP4, MOV, AVI, MKV, WebM, FLV, WMV, 3GP.");
      setState("error");
      return;
    }
    setSelectedFile(file);
    setOutputUrl(null);
    setErrorMsg("");
    setState("ready");

    const duration = await getVideoDuration(file);
    setVideoDuration(duration);
    setEstimatedSize(estimateOutputSize(duration, format, bitrate, channels));
  }, [format, bitrate, channels, getVideoDuration]);

  const handleToolInteract = useCallback(() => {
    if (!loadedRef.current && state === "idle") loadEngine();
  }, [state, loadEngine]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleToolInteract();
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, [handleFile, handleToolInteract]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => setDragOver(false), []);

  const handleBrowse = useCallback(() => {
    handleToolInteract();
    fileInputRef.current?.click();
  }, [handleToolInteract]);

  const handleConvert = useCallback(async () => {
    if (!selectedFile) return;
    // If FFmpeg hasn't loaded yet, show loading and wait for it
    if (!ffmpegRef.current) {
      if (!loadedRef.current) {
        setState("loading");
        setEngineMsg("Preparing audio engine...");
        await loadEngine();
        if (!ffmpegRef.current) {
          setErrorMsg("Audio engine failed to load. Please refresh and try again.");
          setState("error");
          return;
        }
      }
    }
    setState("processing");
    setConvertProgress(0);
    setErrorMsg("");
    setConvertPhase("Reading file...");

    try {
      const ffmpeg = ffmpegRef.current;
      const fmt = FORMATS[format];
      const ext = selectedFile.name.split(".").pop() || "mp4";
      const inName = "input." + ext;
      const outName = "output." + fmt.ext;

      // Listen to FFmpeg log for progress
      let durationSec = 0;
      const logHandler = (e: { type: string; message: string }) => {
        const msg = e.message;
        const timeMatch = msg.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (timeMatch) {
          const h = parseInt(timeMatch[1]);
          const m = parseInt(timeMatch[2]);
          const s = parseFloat(timeMatch[3]);
          const current = h * 3600 + m * 60 + s;
          if (durationSec > 0) {
            const pct = Math.min(Math.round((current / durationSec) * 85) + 5, 90);
            setConvertProgress(pct);
            setConvertPhase("Encoding audio... " + pct + "%");
          } else {
            setConvertProgress(40);
            setConvertPhase("Encoding audio...");
          }
        }
        if (msg.includes("Duration:")) {
          const dMatch = msg.match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
          if (dMatch) {
            durationSec = parseInt(dMatch[1]) * 3600 + parseInt(dMatch[2]) * 60 + parseFloat(dMatch[3]);
          }
        }
      };
      ffmpeg.on("log", logHandler);

      setConvertPhase("Reading file...");
      setConvertProgress(5);
      await ffmpeg.writeFile(inName, await fetchFile(selectedFile));

      setConvertPhase("Decoding video...");
      setConvertProgress(10);

      const args = ["-i", inName, "-vn", "-acodec", fmt.codec];

      if (!fmt.lossless && bitrate) args.push("-b:a", bitrate + "k");
      if (sampleRate) args.push("-ar", sampleRate);
      args.push("-ac", channels === "mono" ? "1" : "2");

      const startSec = parseFloat(trimStart) || 0;
      const endSec = parseFloat(trimEnd) || 0;
      if (startSec > 0) args.push("-ss", startSec.toString());
      if (endSec > 0 && endSec > startSec) args.push("-to", endSec.toString());

      args.push("-y", outName);

      await ffmpeg.exec(args);

      setConvertPhase("Packaging output...");
      setConvertProgress(92);

      const data = await ffmpeg.readFile(outName);
      const blob = new Blob([data], { type: fmt.mime });
      const url = URL.createObjectURL(blob);

      if (outputUrl) URL.revokeObjectURL(outputUrl);

      const baseName = selectedFile.name.replace(/\.[^.]+$/, "");
      const downloadName = baseName + "." + fmt.ext;

      setOutputUrl(url);
      setOutputName(downloadName);
      setOutputSize(blob.size);
      setConvertProgress(100);
      setConvertPhase("Done!");
      setState("done");

      ffmpeg.off("log", logHandler);
      await ffmpeg.deleteFile(inName);
      await ffmpeg.deleteFile(outName);
    } catch (e) {
      console.error("Conversion failed:", e);
      setErrorMsg(e instanceof Error ? e.message : "Conversion failed. Try a different file or format.");
      setState("error");
    }
  }, [selectedFile, format, bitrate, sampleRate, channels, trimStart, trimEnd, outputUrl]);

  const handleDownload = useCallback(() => {
    if (!outputUrl) return;
    const a = document.createElement("a");
    a.href = outputUrl;
    a.download = outputName;
    a.click();
  }, [outputUrl, outputName]);

  const handleReset = useCallback(() => {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    setSelectedFile(null);
    setOutputUrl(null);
    setOutputName("");
    setOutputSize(0);
    setErrorMsg("");
    setConvertProgress(0);
    setConvertPhase("");
    setEstimatedSize("");
    setVideoDuration(0);
    setTrimStart("0");
    setTrimEnd("");
    setState("idle");
  }, [outputUrl]);

  // Update estimated size when settings change while file is selected
  useEffect(() => {
    if (selectedFile && videoDuration > 0) {
      setEstimatedSize(estimateOutputSize(videoDuration, format, bitrate, channels));
    }
  }, [format, bitrate, channels, selectedFile, videoDuration]);

  useEffect(() => {
    return () => { if (outputUrl) URL.revokeObjectURL(outputUrl); };
  }, []);

  // Build drop zone class
  let dropClass = "bg-white border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer ";
  if (dragOver) dropClass += "border-[var(--color-accent)] bg-[var(--color-accent-light)]/30 scale-[1.01] shadow-md";
  else if (selectedFile) dropClass += "border-[var(--color-accent)] bg-[var(--color-accent-light)]/10";
  else dropClass += "border-[var(--color-border)] hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-light)]/10";

  const durationDisplay = videoDuration > 0
    ? `${Math.floor(videoDuration / 60)}:${String(Math.floor(videoDuration % 60)).padStart(2, "0")}`
    : "";

  return (
    <div>
      <input ref={fileInputRef} type="file" accept="video/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />

      {/* Loading State */}
      {state === "loading" && (
        <div className="bg-white border border-[var(--color-border)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full border-2 border-[var(--color-accent)] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-[var(--color-text-primary)]">{engineMsg}</p>
          <div className="mt-3 w-full max-w-xs mx-auto bg-[var(--color-surface)] rounded-full h-1.5 overflow-hidden">
            <div className="h-full bg-[var(--color-accent)] rounded-full transition-all duration-300" style={{ width: engineProgress + "%" }} />
          </div>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-2">{engineProgress}%</p>
        </div>
      )}

      {/* Idle / Ready State */}
      {(state === "idle" || state === "ready") && (
        <>
          {/* Preset quick-select buttons */}
          {!selectedFile && (
            <div className="flex gap-2 mb-4 flex-wrap">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={(e) => { e.stopPropagation(); handleToolInteract(); applyPreset(p); }}
                  className={"flex-1 min-w-[100px] p-3 rounded-xl border text-left transition-all " +
                    (format === p.format && bitrate === p.bitrate && !showCustom
                      ? "border-[var(--color-accent)] bg-[var(--color-accent-light)]/30 shadow-sm"
                      : "border-[var(--color-border)] bg-white hover:border-[var(--color-text-tertiary)]")}>
                  <p className="text-xs font-bold text-[var(--color-text-primary)]">{p.label}</p>
                  <p className="text-[10px] text-[var(--color-text-tertiary)] mt-0.5 leading-tight">{p.desc}</p>
                </button>
              ))}
            </div>
          )}

          <div onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave}
            onClick={() => { handleToolInteract(); if (!selectedFile) handleBrowse(); }}
            className={dropClass}>
            {selectedFile ? (
              <div>
                <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-[var(--color-accent-light)] flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="1.5">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                    <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>
                  </svg>
                </div>
                <p className="text-sm font-semibold text-[var(--color-text-primary)] truncate max-w-[90%] mx-auto">{selectedFile.name}</p>
                <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                  {formatSize(selectedFile.size)}{durationDisplay ? " · " + durationDisplay : ""}
                </p>
                <button onClick={(e) => { e.stopPropagation(); handleReset(); }}
                  className="mt-2 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-accent)] transition-colors">
                  Choose different file
                </button>
              </div>
            ) : (
              <div>
                <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[var(--color-surface)] flex items-center justify-center">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-tertiary)" strokeWidth="1.5">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                  </svg>
                </div>
                <p className="text-sm font-semibold text-[var(--color-text-primary)]">Drop video here</p>
                <p className="text-xs text-[var(--color-text-tertiary)] mt-1">or click to browse</p>
                <p className="text-xs text-[var(--color-text-tertiary)] mt-4 bg-[var(--color-surface)] rounded-lg py-1.5 px-3 inline-block">
                  MP4 MOV AVI MKV WebM FLV WMV 3GP
                </p>
              </div>
            )}
          </div>

          {/* Settings */}
          <div className="mt-4 space-y-3">
            {!selectedFile && (
              <button
                onClick={(e) => { e.stopPropagation(); setShowCustom(!showCustom); }}
                className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition-colors">
                <svg className={"w-3 h-3 transition-transform " + (showCustom ? "rotate-90" : "")} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 2l4 4-4 4"/></svg>
                Custom settings
              </button>
            )}
            {showCustom && (<>
            <div className="flex gap-3">
              <div className="flex-1">
                <select value={format} onChange={(e) => setFormat(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white text-[var(--color-text-primary)] font-medium cursor-pointer hover:border-[var(--color-text-tertiary)] transition-colors appearance-none"
                  style={{ backgroundImage: "url('data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27%3E%3Cpath d=%27M3 5l3 3 3-3%27 fill=%27none%27 stroke=%27%238b949e%27 stroke-width=%271.5%27/%3E%3C/svg%3E')", backgroundRepeat: "no-repeat", backgroundPosition: "right 12px center", paddingRight: "32px" }}>
                  <option value="mp3">Format: MP3</option>
                  <option value="wav">Format: WAV</option>
                  <option value="aac">Format: AAC</option>
                  <option value="flac">Format: FLAC</option>
                  <option value="ogg">Format: OGG</option>
                </select>
              </div>
              <div className="flex-1">
                <select value={bitrate} onChange={(e) => setBitrate(e.target.value)} disabled={isLossless}
                  className="w-full p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white text-[var(--color-text-primary)] font-medium cursor-pointer hover:border-[var(--color-text-tertiary)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed appearance-none"
                  style={{ backgroundImage: "url('data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27%3E%3Cpath d=%27M3 5l3 3 3-3%27 fill=%27none%27 stroke=%27%238b949e%27 stroke-width=%271.5%27/%3E%3C/svg%3E')", backgroundRepeat: "no-repeat", backgroundPosition: "right 12px center", paddingRight: "32px" }}>
                  {isLossless ? <option>Lossless</option> : BITRATES.map(b => <option key={b} value={b}>{b} kbps</option>)}
                </select>
              </div>
            </div>

            <div className="flex gap-3">
              <div className="flex-1">
                <select value={sampleRate} onChange={(e) => setSampleRate(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white text-[var(--color-text-primary)] font-medium cursor-pointer hover:border-[var(--color-text-tertiary)] transition-colors appearance-none"
                  style={{ backgroundImage: "url('data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27%3E%3Cpath d=%27M3 5l3 3 3-3%27 fill=%27none%27 stroke=%27%238b949e%27 stroke-width=%271.5%27/%3E%3C/svg%3E')", backgroundRepeat: "no-repeat", backgroundPosition: "right 12px center", paddingRight: "32px" }}>
                  <option value="44100">44.1 kHz</option>
                  <option value="48000">48 kHz</option>
                  <option value="22050">22.05 kHz</option>
                </select>
              </div>
              <div className="flex-1">
                <select value={channels} onChange={(e) => setChannels(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white text-[var(--color-text-primary)] font-medium cursor-pointer hover:border-[var(--color-text-tertiary)] transition-colors appearance-none"
                  style={{ backgroundImage: "url('data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 12 12%27%3E%3Cpath d=%27M3 5l3 3 3-3%27 fill=%27none%27 stroke=%27%238b949e%27 stroke-width=%271.5%27/%3E%3C/svg%3E')", backgroundRepeat: "no-repeat", backgroundPosition: "right 12px center", paddingRight: "32px" }}>
                  <option value="stereo">Stereo</option>
                  <option value="mono">Mono</option>
                </select>
              </div>
            </div>

            {/* Trim controls */}
            {showTrim && (
              <div className="flex gap-3 items-center">
                <input type="text" inputMode="decimal" placeholder="Start (s)" value={trimStart}
                  onChange={(e) => setTrimStart(e.target.value)}
                  className="flex-1 p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] hover:border-[var(--color-text-tertiary)] transition-colors" />
                <span className="text-xs text-[var(--color-text-tertiary)] font-medium">to</span>
                <input type="text" inputMode="decimal" placeholder="End (s)" value={trimEnd}
                  onChange={(e) => setTrimEnd(e.target.value)}
                  className="flex-1 p-3 rounded-xl border border-[var(--color-border)] text-sm bg-white text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] hover:border-[var(--color-text-tertiary)] transition-colors" />
              </div>
            )}

            {/* Estimated output size */}
            {estimatedSize && (
              <p className="text-xs text-[var(--color-text-tertiary)] text-center">
                Estimated output: ~{estimatedSize}
              </p>
            )}

            </>)}
            <button onClick={handleConvert} disabled={!selectedFile}
              className={"w-full py-3.5 px-6 rounded-xl font-semibold text-sm transition-all active:scale-[0.98] " + (selectedFile
                ? "bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-white shadow-sm cursor-pointer"
                : "bg-[var(--color-surface)] text-[var(--color-text-tertiary)] cursor-not-allowed")}>
              {selectedFile ? "Extract Audio" : "Select a file to begin"}
            </button>
          </div>
        </>
      )}

      {/* Processing State */}
      {state === "processing" && (
        <div className="bg-white border border-[var(--color-border)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full border-2 border-[var(--color-accent)] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-[var(--color-text-primary)]">{convertPhase || "Processing audio..."}</p>
          <div className="mt-3 w-full max-w-xs mx-auto bg-[var(--color-surface)] rounded-full h-1.5 overflow-hidden">
            <div className="h-full bg-[var(--color-accent)] rounded-full transition-all duration-500" style={{ width: convertProgress + "%" }} />
          </div>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-2">{convertProgress}%</p>
        </div>
      )}

      {/* Done State */}
      {state === "done" && outputUrl && (
        <div className="bg-white border border-[var(--color-accent)]/30 rounded-2xl p-6 text-center">
          <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-green-100 flex items-center justify-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2">
              <path d="M20 6L9 17l-5-5"/>
            </svg>
          </div>
          <p className="text-sm font-bold text-[var(--color-text-primary)]">Audio extracted</p>
          <p className="text-xs text-[var(--color-text-tertiary)] mt-1">{outputName} ({formatSize(outputSize)})</p>
          {/* Audio preview player */}
          <div className="mt-4 bg-[var(--color-surface)] rounded-xl p-3">
            <audio controls className="w-full h-10" src={outputUrl}>
              Your browser does not support audio playback.
            </audio>
          </div>
          <div className="flex gap-3 mt-3">
            <button onClick={handleDownload}
              className="flex-1 py-3 px-4 bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-white rounded-xl font-semibold text-sm transition-all active:scale-[0.98]">
              Download {format.toUpperCase()}
            </button>
            <button onClick={handleReset}
              className="py-3 px-4 border border-[var(--color-border)] hover:bg-[var(--color-surface-hover)] rounded-xl text-sm font-medium transition-colors">
              New File
            </button>
          </div>
        </div>
      )}

      {/* Error State */}
      {state === "error" && (
        <div className="bg-white border border-red-200 rounded-2xl p-6 text-center">
          <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-red-50 flex items-center justify-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10"/>
              <path d="M12 8v4M12 16h.01"/>
            </svg>
          </div>
          <p className="text-sm font-semibold text-red-600">Something went wrong</p>
          <p className="text-xs text-red-500 mt-1 max-w-xs mx-auto">{errorMsg}</p>
          <button onClick={handleReset}
            className="mt-4 py-2.5 px-6 border border-[var(--color-border)] hover:bg-[var(--color-surface-hover)] rounded-xl text-sm font-medium transition-colors">
            Try Again
          </button>
        </div>
      )}
    </div>
  );
}
