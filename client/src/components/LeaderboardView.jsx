import React from 'react';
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
  cutoffLabel = null,
}) {
  if (!players.length) {
    return (
      <div className="rounded-md border-2 border-ink bg-light-surface-container p-6 text-center font-mono text-label-sm text-light-on-surface-variant">
        NO AGENTS IN THE ARENA YET.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-xs">
      {players.map((p, idx) => {
        const rank = p.rank || idx + 1;
        const isCutLine = cutoffCount && idx === cutoffCount - 1 && players.length > cutoffCount;
        const isQualified = showQualificationBadges
          ? p.qualifiedForFinale
          : cutoffCount
          ? rank <= cutoffCount
          : false;
        const isOutsideCutoff = cutoffCount && rank > cutoffCount && !isQualified;
        const isMe = highlightPlayerId && p.id === highlightPlayerId;
        const avgSec = p.totalAnswered > 0 ? (p.totalResponseMs / p.totalAnswered / 1000).toFixed(1) : '—';

        let rowClass = 'bg-light-surface-bright border-2 border-ink';
        if (isMe) {
          rowClass = 'bg-blue-tint border-2 border-light-primary';
        } else if (rank === 1) {
          rowClass = 'bg-pink-tint border-2 border-ink';
        } else if (isOutsideCutoff) {
          rowClass = 'bg-light-surface-container border border-ink';
        }

        return (
          <React.Fragment key={p.id}>
            <div
              className={`rounded-md flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ${
                compact ? 'p-gutter-xs px-gutter-sm' : 'p-gutter-sm px-gutter-md'
              } ${rowClass}`}
            >
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span
                  className={`font-pixel text-label-sm w-6 text-center shrink-0 ${
                    isMe
                      ? 'text-light-primary'
                      : rank === 1
                      ? 'text-light-on-secondary-container'
                      : isOutsideCutoff
                      ? 'text-light-on-surface-variant'
                      : 'text-light-on-surface'
                  }`}
                >
                  {rank}
                </span>

                <AvatarBadge avatarId={p.avatar} size={compact ? 'sm' : 'sm'} />

                <div className="min-w-0">
                  <div className="flex items-center gap-gutter-xs">
                    <span
                      className={`font-body font-bold truncate ${compact ? 'text-body-md' : 'text-body-lg'} ${
                        isMe
                          ? 'text-light-primary'
                          : isOutsideCutoff
                          ? 'text-light-on-surface-variant'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {p.name}
                      {isMe ? ' (You)' : ''}
                    </span>
                    <span
                      title={p.connected ? 'Online' : 'Offline'}
                      className={`w-2 h-2 rounded-full border border-ink shrink-0 ${
                        p.connected ? 'bg-success' : 'bg-light-surface-dim'
                      }`}
                    />
                    {p.streak >= 2 && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono px-1.5 py-0.5 rounded-full bg-pink-tint text-light-on-secondary-container border border-ink">
                        <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                          local_fire_department
                        </span>
                        {p.streak}
                      </span>
                    )}
                  </div>
                  {!compact && (
                    <div className="flex items-center gap-gutter-sm font-mono text-[11px] text-light-on-surface-variant">
                      <span>
                        {p.correctCount}/{p.totalAnswered} hits
                      </span>
                      <span>{avgSec}s avg</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-gutter-xs shrink-0">
                <span
                  className={`font-mono text-label-sm font-bold tabular-nums ${
                    isMe
                      ? 'text-light-primary'
                      : isOutsideCutoff
                      ? 'text-light-on-surface-variant'
                      : 'text-light-on-surface'
                  }`}
                >
                  {p.displayScore ?? p.score} PTS
                </span>

                {(cutoffCount || showQualificationBadges) && (
                  <span
                    className={`font-mono text-label-sm px-gutter-xs py-0.5 border border-ink rounded-full ${
                      isQualified
                        ? isMe
                          ? 'bg-light-primary text-light-on-primary'
                          : rank === 1
                          ? 'bg-light-surface-bright text-success'
                          : 'bg-pink-tint text-light-on-secondary-container'
                        : 'bg-light-surface-bright text-light-on-surface-variant'
                    }`}
                  >
                    {isQualified ? 'IN' : 'OUT'}
                  </span>
                )}

                {isAdmin && (
                  <div className="flex items-center gap-1 pl-1.5 border-l border-ink/20">
                    {onToggleQualify && (
                      <button
                        type="button"
                        onClick={() => onToggleQualify(p.id)}
                        title={p.qualifiedForFinale ? 'Remove Finalist Status' : 'Grant Finalist Status'}
                        className={`p-1 rounded-sm border border-ink text-xs transition ${
                          p.qualifiedForFinale
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-surface-bright text-light-on-surface-variant hover:bg-pink-tint'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          verified_user
                        </span>
                      </button>
                    )}
                    {onKickPlayer && (
                      <button
                        type="button"
                        onClick={() => onKickPlayer(p.id)}
                        title="Remove Agent"
                        className="p-1 rounded-sm bg-light-surface-bright border border-ink text-light-error hover:bg-light-error-container transition"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {isCutLine && (
              <div className="flex items-center gap-gutter-sm py-gutter-xs">
                <div className="h-0.5 flex-1 bg-ink" />
                <span className="font-mono text-label-sm text-light-error font-bold">
                  {cutoffLabel || `CUTOFF LINE • TOP ${cutoffCount}`}
                </span>
                <div className="h-0.5 flex-1 bg-ink" />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export function PodiumView({ finalists = [], compact = false }) {
  const first = finalists[0];
  const second = finalists[1];
  const rest = finalists.slice(2);

  if (!finalists.length) {
    return (
      <div className="p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow text-center font-mono text-label-sm text-light-on-surface-variant">
        NO FINALISTS RECORDED YET.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className={`grid gap-gutter-lg items-stretch ${compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
        {first && (
          <div
            className={`${
              compact ? '' : 'lg:col-span-7'
            } p-gutter-xl bg-pink-tint border-2 border-ink rounded-lg arcade-shadow flex items-center justify-between gap-gutter-lg`}
          >
            <div className="flex items-center gap-gutter-lg min-w-0">
              <AvatarBadge avatarId={first.avatar} size="xl" rounded="lg" className="arcade-shadow-sm" floating />
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="inline-flex items-center gap-gutter-xs self-start font-pixel text-label-sm px-gutter-sm py-0.5 bg-light-surface-bright text-light-on-secondary-container border border-ink rounded-full">
                  <span
                    className="material-symbols-outlined text-body-md"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                    aria-hidden="true"
                  >
                    emoji_events
                  </span>
                  1ST PLACE
                </span>
                <span className="font-pixel text-title-lg text-light-on-surface truncate">{first.name}</span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  30s Finale Champion • {first.correctCount}/{first.totalAnswered} Hits
                </span>
              </div>
            </div>
            <div className="flex flex-col items-end shrink-0">
              <span className="font-pixel text-headline-lg-mobile text-light-on-secondary-container tabular-nums">
                {first.displayScore ?? first.score}
              </span>
              <span className="font-mono text-label-sm text-light-on-surface-variant">TOTAL PTS</span>
            </div>
          </div>
        )}

        {second && (
          <div
            className={`${
              compact ? '' : 'lg:col-span-5'
            } p-gutter-xl bg-blue-tint border-2 border-ink rounded-lg arcade-shadow flex items-center justify-between gap-gutter-md`}
          >
            <div className="flex items-center gap-gutter-md min-w-0">
              <AvatarBadge avatarId={second.avatar} size="lg" rounded="lg" className="arcade-shadow-sm" floating />
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="inline-flex items-center gap-gutter-xs self-start font-pixel text-label-sm px-gutter-sm py-0.5 bg-light-surface-bright text-light-primary border border-ink rounded-full">
                  2ND PLACE
                </span>
                <span className="font-pixel text-title-md text-light-primary truncate">{second.name}</span>
                <span className="font-body text-body-md text-light-on-surface-variant">
                  Finale Runner-Up • {second.correctCount}/{second.totalAnswered} Hits
                </span>
              </div>
            </div>
            <div className="flex flex-col items-end shrink-0">
              <span className="font-pixel text-title-lg text-light-primary tabular-nums">
                {second.displayScore ?? second.score}
              </span>
              <span className="font-mono text-label-sm text-light-on-surface-variant">TOTAL PTS</span>
            </div>
          </div>
        )}
      </div>

      {rest.length > 0 && (
        <div className={`grid gap-gutter-md ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
          {rest.map((p, idx) => (
            <div
              key={p.id}
              className="p-gutter-md bg-light-surface-container border-2 border-ink rounded-md flex items-center justify-between gap-gutter-sm"
            >
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="font-pixel text-label-sm text-light-on-surface w-5 text-center shrink-0">
                  {idx + 3}
                </span>
                <AvatarBadge avatarId={p.avatar} size="sm" />
                <span className="font-body text-body-md text-light-on-surface truncate">{p.name}</span>
              </div>
              <span className="font-mono text-label-sm text-light-on-surface tabular-nums shrink-0">
                {p.displayScore ?? p.score} PTS
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
