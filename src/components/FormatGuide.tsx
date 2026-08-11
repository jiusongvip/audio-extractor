"use client";

import { useState } from "react";

interface UseCase {
  id: string;
  label: string;
  icon: string;
  format: string;
  bitrate: string;
  sampleRate: string;
  channels: string;
  why: string;
  sizePerMin: string;
  compatibility: string;
  alternatives: { format: string; bitrate: string; note: string }[];
}

const USE_CASES: UseCase[] = [
  {
    id: "music",
    label: "Music",
    icon: "note",
    format: "mp3",
    bitrate: "320",
    sampleRate: "44100",
    channels: "stereo",
    why: "At 320 kbps MP3 preserves full musical detail. Human ears cannot detect quality loss above this threshold on any consumer equipment.",
    sizePerMin: "~2.4 MB",
    compatibility: "Every device on Earth. Phones, cars, smart speakers, DJ equipment.",
    alternatives: [
      { format: "wav", bitrate: "Lossless", note: "Archive-quality, but 10x larger files" },
      { format: "aac", bitrate: "256 kbps", note: "Slightly better than MP3 at same size, best on Apple devices" },
    ],
  },
  {
    id: "podcast",
    label: "Podcast / Voice",
    icon: "mic",
    format: "mp3",
    bitrate: "128",
    sampleRate: "44100",
    channels: "mono",
    why: "Speech is intelligible even at low bitrates. 128 kbps mono preserves perfect voice clarity while keeping files small for RSS feed distribution.",
    sizePerMin: "~0.96 MB",
    compatibility: "Universal. Every podcast player supports MP3.",
    alternatives: [
      { format: "aac", bitrate: "96 kbps", note: "Even smaller files, excellent voice quality" },
      { format: "ogg", bitrate: "96 kbps", note: "Open-source alternative, good for web embedding" },
    ],
  },
  {
    id: "video",
    label: "Video Editing",
    icon: "film",
    format: "wav",
    bitrate: "Lossless",
    sampleRate: "48000",
    channels: "stereo",
    why: "WAV is uncompressed and works natively in every video editor. 48 kHz matches the standard video production sample rate for perfect sync.",
    sizePerMin: "~10 MB",
    compatibility: "All DAWs, video editors (Premiere, Final Cut, DaVinci Resolve).",
    alternatives: [
      { format: "flac", bitrate: "Lossless", note: "Same quality, half the size of WAV" },
    ],
  },
  {
    id: "archive",
    label: "Archival",
    icon: "archive",
    format: "flac",
    bitrate: "Lossless",
    sampleRate: "48000",
    channels: "stereo",
    why: "FLAC is lossless like WAV but compresses to roughly 50-60% the size. Perfect for long-term storage where quality must never degrade.",
    sizePerMin: "~5 MB",
    compatibility: "Most modern players. VLC, Plex, Roon, high-end audio gear.",
    alternatives: [
      { format: "wav", bitrate: "Lossless", note: "Maximum compatibility, but 2x the disk space" },
    ],
  },
];

export default function FormatGuide() {
  const [selected, setSelected] = useState("music");
  const uc = USE_CASES.find((u) => u.id === selected) || USE_CASES[0];

  const formatColors: Record<string, string> = {
    mp3: "text-[var(--color-accent)]",
    wav: "text-amber-600",
    aac: "text-purple-600",
    flac: "text-emerald-600",
    ogg: "text-orange-600",
  };

  return (
    <div>
      {/* Use case selector */}
      <div className="flex flex-wrap gap-2">
        {USE_CASES.map((u) => (
          <button
            key={u.id}
            onClick={() => setSelected(u.id)}
            className={"px-4 py-2.5 rounded-xl text-sm font-semibold transition-all " +
              (selected === u.id
                ? "bg-[var(--color-accent)] text-white shadow-sm"
                : "bg-white border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-text-tertiary)]")}
          >
            {u.label}
          </button>
        ))}
      </div>

      {/* Recommendation card */}
      <div className="mt-4 p-5 rounded-2xl bg-[var(--color-accent-light)]/30 border border-[var(--color-accent)]/20">
        <div className="flex items-center gap-3 mb-3">
          <span className={"text-lg font-bold " + (formatColors[uc.format] || "")}>
            {uc.format.toUpperCase()}
          </span>
          <span className="w-1 h-1 rounded-full bg-[var(--color-text-tertiary)]" />
          <span className="text-sm font-medium text-[var(--color-text-primary)]">{uc.bitrate}</span>
          <span className="w-1 h-1 rounded-full bg-[var(--color-text-tertiary)]" />
          <span className="text-sm font-medium text-[var(--color-text-primary)]">{uc.sampleRate} Hz</span>
          <span className="w-1 h-1 rounded-full bg-[var(--color-text-tertiary)]" />
          <span className="text-sm font-medium text-[var(--color-text-primary)]">{uc.channels === "stereo" ? "Stereo" : "Mono"}</span>
        </div>
        <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">{uc.why}</p>
        <div className="mt-3 flex flex-wrap gap-4 text-xs">
          <span className="text-[var(--color-text-tertiary)]">
            <span className="font-semibold text-[var(--color-text-primary)]">File size:</span> {uc.sizePerMin}/min
          </span>
          <span className="text-[var(--color-text-tertiary)]">
            <span className="font-semibold text-[var(--color-text-primary)]">Works on:</span> {uc.compatibility}
          </span>
        </div>
      </div>

      {/* Alternatives */}
      <div className="mt-3 space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--color-text-tertiary)]">Also consider</p>
        {uc.alternatives.map((alt) => (
          <div key={alt.format} className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
            <span className={"font-bold " + (formatColors[alt.format] || "")}>{alt.format.toUpperCase()}</span>
            <span className="text-[var(--color-text-tertiary)]">{alt.bitrate}</span>
            <span className="text-[var(--color-text-tertiary)]">- {alt.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
