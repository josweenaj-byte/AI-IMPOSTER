import React from 'react';
import { Award, Crown, Flame, Medal, ShieldCheck, Timer, Trash2, UserCheck } from 'lucide-react';
import { AvatarBadge } from './Avatars';

export function LeaderboardView({
  players = [],
  cutoffCount = null,
  highlightPlayerId = null,
  compact = false,
  isAdmin = false,
  onKickPlayer = null,
  onToggleQualify = null,
  showQualificationBadges = false,
}) {
  if (!players.length) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
        No agents in the arena yet.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {players.map((p, idx) => {
        const rank = p.rank || idx + 1;
        const isCutLine = cutoffCount && idx === cutoffCount - 1 && players.length > cutoffCount;
        const isQualified = showQualificationBadges ? p.qualifiedForFinale : cutoffCount ? rank <= cutoffCount : false;
        const isMe = highlightPlayerId && p.id === highlightPlayerId;
        const avgSec = p.totalAnswered > 0 ? (p.totalResponseMs / p.totalAnswered / 1000).toFixed(1) : '—';

        return (
          <React.Fragment key={p.id}>
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border transition-all ${
                compact ? 'px-3.5 py-2.5' : 'px-5 py-3.5'
              } ${
                isMe
                  ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_24px_rgba(0,240,255,0.18)]'
                  : isQualified
                  ? 'border-amber-400/50 bg-gradient-to-r from-amber-500/10 via-slate-900/90 to-slate-900/90'
                  : 'border-slate-800/90 bg-slate-900/75'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono font-bold text-sm shrink-0 ${
                    rank === 1
                      ? 'bg-amber-400 text-slate-950'
                      : rank === 2
                      ? 'bg-slate-200 text-slate-950'
                      : rank === 3
                      ? 'bg-amber-700 text-amber-100'
                      : isQualified
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {rank === 1 ? <Crown size={16} /> : `#${rank}`}
                </div>

                <AvatarBadge avatarId={p.avatar} size={compact ? 'sm' : 'md'} />

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`font-display font-bold truncate ${compact ? 'text-sm' : 'text-base sm:text-lg'} text-white`}>
                      {p.name}
                    </span>
                    {isMe && (
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                        YOU
                      </span>
                    )}
                    <span
                      title={p.connected ? 'Online' : 'Offline'}
                      className={`w-2 h-2 rounded-full shrink-0 ${p.connected ? 'bg-emerald-400' : 'bg-slate-600'}`}
                    />
                    {p.streak >= 2 && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-mono text-orange-400 bg-orange-500/10 border border-orange-500/30 px-1.5 py-0.5 rounded-full">
                        <Flame size={12} /> {p.streak}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400 font-mono mt-0.5">
                    <span>{p.correctCount}/{p.totalAnswered} hits</span>
                    <span className="inline-flex items-center gap-1">
                      <Timer size={11} /> {avgSec}s avg
                    </span>
                    {isQualified && (
                      <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                        <ShieldCheck size={12} /> FINALIST
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <div className={`font-mono font-bold ${compact ? 'text-lg' : 'text-xl sm:text-2xl'} text-cyan-300`}>
                    {p.displayScore ?? p.score}
                  </div>
                  <div className="text-[10px] uppercase tracking-widest text-slate-500 font-mono">PTS</div>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1.5 pl-2 border-l border-slate-800">
                    {onToggleQualify && (
                      <button
                        onClick={() => onToggleQualify(p.id)}
                        title={p.qualifiedForFinale ? 'Remove Finalist Status' : 'Grant Finalist Status'}
                        className={`p-1.5 rounded-lg border text-xs transition ${
                          p.qualifiedForFinale
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        <UserCheck size={15} />
                      </button>
                    )}
                    {onKickPlayer && (
                      <button
                        onClick={() => onKickPlayer(p.id)}
                        title="Remove Agent"
                        className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-rose-400 hover:border-rose-500/40 transition"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {isCutLine && (
              <div className="flex items-center gap-3 py-1.5">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
                <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-amber-300 px-3 py-0.5 rounded-full border border-amber-400/40 bg-amber-500/10">
                  TOP {cutoffCount} FINALE CUTOFF LINE
                </span>
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export function PodiumView({ finalists = [] }) {
  const first = finalists[0];
  const second = finalists[1];
  const rest = finalists.slice(2);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
        {first && (
          <div className="relative overflow-hidden rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-amber-500/20 via-slate-900 to-slate-950 p-7 text-center shadow-[0_0_50px_rgba(251,191,36,0.25)]">
            <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-400 text-slate-950 font-mono font-bold text-xs uppercase tracking-widest mb-4">
              <Crown size={15} /> 1ST PLACE — CHAMPION
            </div>
            <div className="flex justify-center mb-4">
              <AvatarBadge avatarId={first.avatar} size="xl" className="ring-4 ring-amber-400/60" />
            </div>
            <h3 className="font-display text-3xl font-bold text-white truncate">{first.name}</h3>
            <div className="mt-3 font-mono text-4xl font-bold text-amber-300">
              {first.displayScore ?? first.score} <span className="text-sm text-amber-200/70">PTS</span>
            </div>
            <p className="mt-2 text-xs font-mono text-slate-300">
              {first.correctCount}/{first.totalAnswered} Accurate •{' '}
              {first.totalAnswered > 0 ? `${(first.totalResponseMs / first.totalAnswered / 1000).toFixed(2)}s avg` : '—'}
            </p>
          </div>
        )}

        {second && (
          <div className="relative overflow-hidden rounded-3xl border-2 border-slate-300/70 bg-gradient-to-b from-slate-300/15 via-slate-900 to-slate-950 p-7 text-center shadow-[0_0_40px_rgba(203,213,225,0.15)]">
            <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-slate-200 text-slate-950 font-mono font-bold text-xs uppercase tracking-widest mb-4">
              <Medal size={15} /> 2ND PLACE — RUNNER-UP
            </div>
            <div className="flex justify-center mb-4">
              <AvatarBadge avatarId={second.avatar} size="xl" className="ring-4 ring-slate-300/50" />
            </div>
            <h3 className="font-display text-3xl font-bold text-white truncate">{second.name}</h3>
            <div className="mt-3 font-mono text-4xl font-bold text-slate-200">
              {second.displayScore ?? second.score} <span className="text-sm text-slate-400">PTS</span>
            </div>
            <p className="mt-2 text-xs font-mono text-slate-300">
              {second.correctCount}/{second.totalAnswered} Accurate •{' '}
              {second.totalAnswered > 0 ? `${(second.totalResponseMs / second.totalAnswered / 1000).toFixed(2)}s avg` : '—'}
            </p>
          </div>
        )}
      </div>

      {rest.length > 0 && (
        <div className="max-w-3xl mx-auto">
          <div className="text-xs font-mono uppercase tracking-[0.2em] text-slate-400 mb-3 flex items-center gap-2">
            <Award size={14} className="text-cyan-400" /> Other Finale Contenders
          </div>
          <LeaderboardView players={rest.map((p, i) => ({ ...p, rank: i + 3 }))} compact />
        </div>
      )}
    </div>
  );
}
