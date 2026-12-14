import React from 'react';

export function CountdownRing({ remainingSec, totalSec, timerExpired, size = 84 }) {
  const pct = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);
  const urgent = !timerExpired && remainingSec <= 8 && remainingSec > 0;

  return (
    <div
      className="relative inline-flex items-center justify-center rounded-full bg-light-surface-bright border-2 border-ink arcade-shadow-sm shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size - 6} height={size - 6} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#EDEDF5"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={timerExpired ? '#424655' : urgent ? '#BA1A1A' : '#004BC3'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-150 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-pixel leading-none tabular-nums ${
            size >= 90 ? 'text-title-md' : 'text-body-md'
          } ${timerExpired ? 'text-light-on-surface-variant' : urgent ? 'text-light-error animate-pulse' : 'text-light-primary'}`}
        >
          {timerExpired ? '0' : remainingSec}
        </span>
        <span className="font-mono text-[9px] uppercase tracking-wider text-light-on-surface-variant mt-0.5">
          {timerExpired ? 'LOCK' : 'SEC'}
        </span>
      </div>
    </div>
  );
}
