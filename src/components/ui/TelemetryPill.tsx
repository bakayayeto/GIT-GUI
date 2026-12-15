import React from "react";

export type TelemetryTone = "mint" | "cyan" | "amber" | "coral" | "neutral";

interface TelemetryPillProps {
  index: string;
  label: string;
  value: React.ReactNode;
  sublabel?: string;
  tone?: TelemetryTone;
  pulse?: boolean;
  className?: string;
}

const TONE_DOT: Record<TelemetryTone, string> = {
  mint: "bg-[#21ffc0] shadow-[0_0_8px_rgba(33,255,192,0.85)]",
  cyan: "bg-[#38bdf8] shadow-[0_0_8px_rgba(56,189,248,0.8)]",
  amber: "bg-[#f59e0b] shadow-[0_0_8px_rgba(245,158,11,0.8)]",
  coral: "bg-[#fb7185] shadow-[0_0_8px_rgba(251,113,133,0.8)]",
  neutral: "bg-[#888888]",
};

const TONE_TEXT: Record<TelemetryTone, string> = {
  mint: "text-[#21ffc0]",
  cyan: "text-[#38bdf8]",
  amber: "text-[#f59e0b]",
  coral: "text-[#fb7185]",
  neutral: "text-[#fafafa]",
};

/**
 * shipbits.dev-inspired indexed telemetry pill card.
 * Features uppercase micro-headers, bold tabular readout, live signal LED, and corner index stamp.
 */
export const TelemetryPill: React.FC<TelemetryPillProps> = ({
  index,
  label,
  value,
  sublabel,
  tone = "mint",
  pulse = false,
  className = "",
}) => {
  return (
    <div
      className={`relative tactile-card rounded-lg px-3 py-1.5 min-w-[138px] select-none overflow-hidden ${className}`}
    >
      {/* Index corner stamp */}
      <span className="absolute top-1.5 right-2 font-mono text-[9px] font-semibold tracking-wider text-[#5a5a5a] tabular-nums">
        {index}
      </span>

      <div className="flex items-center gap-1.5 pr-4">
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {pulse ? (
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${TONE_DOT[tone]}`}
            />
          ) : null}
          <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${TONE_DOT[tone]}`} />
        </span>
        <span className="micro-label truncate">{label}</span>
      </div>

      <div className="mt-1 flex items-baseline gap-1.5">
        <span className={`text-[12px] font-semibold tracking-tight tabular-nums ${TONE_TEXT[tone]}`}>
          {value}
        </span>
        {sublabel ? (
          <span className="font-mono text-[10px] text-[#777777] truncate tabular-nums">
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
};
