import React from 'react';

export function CountdownRing({ remainingSec, totalSec, timerExpired, size = 96 }) {
  const pct = totalSec > 0 ? Math.max(0, Math.min(1, remainingSec / totalSec)) : 0;
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);
  const urgent = !timerExpired && remainingSec <= 8 && remainingSec > 0;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(148, 163, 184, 0.16)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={timerExpired ? '#64748b' : urgent ? '#ff2e63' : '#00f0ff'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-150 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-mono font-bold leading-none ${
            size >= 90 ? 'text-2xl' : 'text-lg'
          } ${timerExpired ? 'text-slate-400' : urgent ? 'text-rose-400 animate-pulse' : 'text-cyan-300'}`}
        >
          {timerExpired ? '0' : remainingSec}
        </span>
        <span className="text-[10px] uppercase tracking-widest text-slate-400 mt-0.5">
          {timerExpired ? 'LOCK' : 'SEC'}
        </span>
      </div>
    </div>
  );
}
