import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

export function ProgressRing({
  value,
  label,
  size = 112,
  strokeWidth = 8,
  className = "",
}) {
  const prefersReduced = useReducedMotion();
  const normalized = Math.max(0, Math.min(Number(value) || 0, 100));
  const [displayValue, setDisplayValue] = useState(
    prefersReduced ? normalized : 0,
  );

  useEffect(() => {
    if (prefersReduced) {
      setDisplayValue(normalized);
      return undefined;
    }
    let rafId;
    const startValue = displayValue;
    const delta = normalized - startValue;
    if (Math.abs(delta) < 0.05) {
      setDisplayValue(normalized);
      return undefined;
    }
    const duration = 650;
    const startedAt = performance.now();
    const tick = (now) => {
      const t = Math.min((now - startedAt) / duration, 1);
      // Cubic ease-out matching --ease-detent feel
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(startValue + delta * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, prefersReduced]);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (displayValue / 100) * circumference;

  const formatted =
    Number.isInteger(normalized) && Math.abs(displayValue - normalized) < 0.2
      ? `${normalized}%`
      : `${displayValue.toFixed(1)}%`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(normalized)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--chart-track)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <strong
          className="font-mono-num text-[var(--ink)] font-semibold leading-none"
          style={{ fontSize: size >= 110 ? "1.35rem" : "1.05rem" }}
        >
          {formatted}
        </strong>
        <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
          {label}
        </span>
      </div>
    </div>
  );
}
