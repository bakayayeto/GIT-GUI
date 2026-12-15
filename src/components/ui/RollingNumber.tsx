import React from "react";
import { motion } from "framer-motion";

interface RollingNumberProps {
  value: number;
  padLength?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  digitClassName?: string;
  formatCommas?: boolean;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const DigitReel: React.FC<{ digit: number; digitClassName?: string }> = ({
  digit,
  digitClassName = "",
}) => {
  return (
    <span
      className={`relative inline-block overflow-hidden align-top leading-none ${digitClassName}`}
      style={{ height: "1em", width: "0.62em" }}
      aria-hidden="true"
    >
      <motion.span
        className="flex flex-col items-center will-change-transform"
        initial={false}
        animate={{ y: `${-digit * 10}%` }}
        transition={{
          type: "spring",
          stiffness: 340,
          damping: 30,
          mass: 0.75,
        }}
        style={{ height: "10em" }}
      >
        {DIGITS.map((d) => (
          <span
            key={d}
            className="flex items-center justify-center leading-none"
            style={{ height: "1em" }}
          >
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
};

/**
 * shipbits.dev-inspired mechanical vertical slot-reel odometer.
 * Renders each digit in a vertically stacked 0-9 strip driven by Framer Motion spring physics.
 */
export const RollingNumber: React.FC<RollingNumberProps> = ({
  value,
  padLength = 0,
  prefix = "",
  suffix = "",
  className = "",
  digitClassName = "",
  formatCommas = false,
}) => {
  const safeVal = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  let formatted = formatCommas
    ? safeVal.toLocaleString("en-US")
    : String(safeVal).padStart(padLength, "0");

  const chars = formatted.split("");

  return (
    <span
      className={`inline-flex items-baseline font-mono tabular-nums select-none ${className}`}
      aria-label={`${prefix}${formatted}${suffix}`}
    >
      {prefix ? <span className="leading-none">{prefix}</span> : null}
      <span className="inline-flex items-center">
        {chars.map((ch, idx) => {
          const parsed = Number(ch);
          if (ch >= "0" && ch <= "9" && !Number.isNaN(parsed)) {
            return (
              <DigitReel
                key={`pos-${chars.length - idx}`}
                digit={parsed}
                digitClassName={digitClassName}
              />
            );
          }
          return (
            <span key={`sep-${idx}`} className="leading-none px-[0.04em]">
              {ch}
            </span>
          );
        })}
      </span>
      {suffix ? <span className="leading-none">{suffix}</span> : null}
    </span>
  );
};
