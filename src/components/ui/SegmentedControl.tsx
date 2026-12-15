import React from "react";
import { motion } from "framer-motion";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  index?: string;
  badge?: string | number;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Tactile spring-animated segmented pill control with shared Framer Motion layoutId highlight.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  size = "md",
  className = "",
}: SegmentedControlProps<T>): React.ReactElement {
  const paddingClass = size === "sm" ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-[11px]";

  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-lg bg-[#0d0d0d] p-0.5 border border-[rgba(250,250,250,0.12)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.7)] ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            className={`relative inline-flex items-center gap-1.5 rounded-md font-medium transition-colors select-none cursor-pointer ${paddingClass} ${
              isActive ? "text-[#fafafa]" : "text-[#888888] hover:text-[#d4d4d4]"
            }`}
          >
            {isActive ? (
              <motion.span
                layoutId={layoutId}
                transition={{
                  type: "spring",
                  stiffness: 420,
                  damping: 32,
                }}
                className="absolute inset-0 rounded-md bg-[#1c1c1c] border border-[rgba(33,255,192,0.28)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_14px_-4px_rgba(33,255,192,0.28)]"
              />
            ) : null}

            <span className="relative z-10 inline-flex items-center gap-1.5">
              {opt.index ? (
                <span
                  className={`font-mono text-[9px] tabular-nums ${
                    isActive ? "text-[#21ffc0]" : "text-[#606060]"
                  }`}
                >
                  {opt.index}
                </span>
              ) : null}
              <span className="tracking-tight">{opt.label}</span>
              {opt.badge !== undefined ? (
                <span
                  className={`font-mono text-[9px] px-1 py-0.2 rounded tabular-nums ${
                    isActive
                      ? "bg-[#21ffc0]/15 text-[#21ffc0]"
                      : "bg-white/[0.05] text-[#777777]"
                  }`}
                >
                  {opt.badge}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
