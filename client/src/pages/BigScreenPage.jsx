import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { socket, useServerCountdown } from '../socket';
import { apiUrl, assetUrl } from '../config';
import { AvatarBadge } from '../components/Avatars';
import { CountdownRing } from '../components/CountdownRing';
import { LeaderboardView, PodiumView } from '../components/LeaderboardView';

const ROUND_LABELS = {
  1: 'ROUND 1 • AI OR HUMAN ART',
  2: 'ROUND 2 • 2-PIC SHOWDOWN (SPOT THE AI)',
  3: 'ROUND 3 • 4-PIC CHALLENGE (SPOT THE AI)',
  4: 'ROUND 4 • 30-SECOND FINALE BLITZ',
};

export default function BigScreenPage({ arena = 'live' }) {
  const [gameState, setGameState] = useState(null);
  const [netInfo, setNetInfo] = useState(null);

  useEffect(() => {
    const fetchNetInfo = () => {
      const originQuery =
        typeof window !== 'undefined'
          ? `origin=${encodeURIComponent(window.location.origin)}&arena=${encodeURIComponent(arena)}`
          : `arena=${encodeURIComponent(arena)}`;
      fetch(apiUrl(`/api/network-info?${originQuery}`))
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.qrDataUrl) setNetInfo(data);
        })
        .catch(() => {});
    };

    const onConnect = () => {
      socket.emit('arena:join', { arena });
      fetchNetInfo();
    };
    const onState = (s) => setGameState(s);
    socket.on('connect', onConnect);
    socket.on('game:state', onState);
    if (socket.connected) {
      onConnect();
    } else {
      fetchNetInfo();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('game:state', onState);
    };
  }, [arena]);

  useEffect(() => {
    if (gameState?.phase === 'FINALE_PODIUM') {
      confetti({ particleCount: 150, spread: 100, origin: { y: 0.55 } });
      const t = setTimeout(() => {
        confetti({ particleCount: 100, spread: 120, origin: { y: 0.45 } });
      }, 900);
      return () => clearTimeout(t);
    }
  }, [gameState?.phase]);

  const { remainingSec } = useServerCountdown(
    gameState?.questionEndsAt,
    gameState?.serverTime,
    gameState?.timerExpired
  );

  if (!gameState) {
    return (
      <div className="min-h-screen w-full pixel-heart-bg flex items-center justify-center p-gutter-xl">
        <div className="round-float glass-pixel-badge rounded-sm px-gutter-xl py-gutter-md">
          <span className="font-pixel text-title-md pixel-title-glow">CONNECTING TO ARENA DISPLAY...</span>
        </div>
      </div>
    );
  }

  const { phase, activeQuestion, leaderboard, voteCounts, currentRound } = gameState;
  const totalVotes = voteCounts ? Object.values(voteCounts).reduce((a, b) => a + b, 0) : 0;
  const finalistCount = gameState.settings?.finalistCount || 5;
  const qRound = activeQuestion?.round || currentRound;
  const roundTotal = gameState.roundTotals?.[qRound] || 0;
  const roundDone = gameState.roundCompleted?.[qRound] || 0;
  const qNumber = Math.min(roundTotal || 1, roundDone + (phase === 'QUESTION' ? 1 : 0));

  const stageLabel =
    phase === 'LOBBY'
      ? 'THE MISSION: SPOT THE IMPOSTER'
      : phase === 'QUALIFICATION'
      ? `TOP ${finalistCount} FINALE QUALIFIERS`
      : phase === 'FINALE_PODIUM'
      ? 'AI IMPOSTER • MISSION COMPLETE'
      : phase === 'LEADERBOARD'
      ? 'LIVE ARENA STANDINGS'
      : activeQuestion
      ? `ROUND ${qRound} • QUESTION ${qNumber} OF ${roundTotal || '?'}`
      : ROUND_LABELS[currentRound] || 'LIVE ARENA';

  const revealAnswerText = activeQuestion
    ? activeQuestion.correctSlot === 'HUMAN'
      ? 'HUMAN ART — VERIFIED!'
      : activeQuestion.correctSlot === 'AI'
      ? 'AI ART — IMPOSTER!'
      : `IMAGE ${activeQuestion.correctSlot} — AI IMPOSTER!`
    : '';

  return (
    <div className="min-h-screen w-full pixel-heart-bg py-gutter-lg flex flex-col justify-between">
      <main className="w-full max-w-[1280px] mx-auto px-gutter-xl flex flex-col gap-gutter-lg flex-1">
        {/* Top Broadcast Header */}
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <div className="round-float glass-pixel-badge rounded-sm px-gutter-lg py-gutter-xs inline-flex items-center justify-center gap-2">
              <span className="font-pixel text-title-lg pixel-title-glow whitespace-nowrap">
                {phase === 'FINALE_PODIUM' ? 'FINALE WINNERS' : 'AI IMPOSTER'}
              </span>
              <span className="font-mono text-label-sm font-bold px-2 py-0.5 bg-[#0284c7] text-white border-2 border-ink rounded-full">
                BEACHHACK&apos;27
              </span>
            </div>
            <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-light-surface-bright text-light-primary border-2 border-ink rounded-full arcade-shadow-sm tabular-nums">
              {stageLabel}
            </span>
            {arena === 'test' && (
              <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-full arcade-shadow-sm font-bold">
                TEST SANDBOX
              </span>
            )}
          </div>

          <div className="flex items-center gap-gutter-sm">
            {phase === 'QUESTION' && (
              <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-full arcade-shadow-sm tabular-nums">
                {gameState.answeredCount} / {gameState.eligibleCount} LOCKED IN
              </span>
            )}

            <span className="inline-flex items-center gap-gutter-xs font-mono text-label-sm px-gutter-md py-gutter-xs bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-full arcade-shadow-sm tabular-nums">
              <span className="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">
                groups
              </span>
              {gameState.connectedPlayers} ONLINE
            </span>

            {phase === 'QUESTION' && (
              <span
                className={`inline-flex items-center gap-gutter-xs font-pixel text-title-md px-gutter-lg py-gutter-xs border-2 border-ink rounded-full arcade-shadow-sm tabular-nums ${
                  !gameState.timerExpired && remainingSec <= 8
                    ? 'bg-light-error-container text-light-error animate-pulse'
                    : 'bg-pink-tint text-light-on-secondary-container'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  timer
                </span>
                <span>{gameState.timerExpired ? '0s' : `${remainingSec}s`}</span>
              </span>
            )}
          </div>
        </header>

        {/* LOBBY */}
        {phase === 'LOBBY' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-stretch flex-1">
            <section className="lg:col-span-5 flex flex-col gap-gutter-md justify-center">
              <article className="p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
                <div className="inline-flex items-center gap-gutter-xs self-start px-gutter-md py-gutter-xs bg-pink-tint border-2 border-ink rounded-full font-mono text-label-sm text-light-on-secondary-container">
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    auto_awesome
                  </span>
                  THE MISSION: SPOT THE IMPOSTER
                </div>

                <h1 className="font-headline text-headline-lg text-light-on-surface leading-tight">
                  Can you tell <span className="text-light-primary">human creativity</span> apart from{' '}
                  <span className="text-light-secondary">artificial intelligence</span>?
                </h1>

                <p className="font-body text-body-lg text-light-on-surface-variant">
                  Uncover the truth behind each visual — celebrate genuine human creations, expose AI-generated
                  imposters, and survive to the 30-second Top {finalistCount} Finale.
                </p>

                {netInfo && (
                  <div className="p-gutter-md bg-blue-tint border-2 border-ink rounded-lg arcade-shadow-sm flex items-center gap-gutter-md">
                    <img
                      src={netInfo.qrDataUrl}
                      alt="Join QR Code"
                      className="w-32 h-32 rounded-md border-2 border-ink bg-light-surface-bright p-1 shrink-0"
                    />
                    <div className="min-w-0 flex flex-col gap-gutter-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-pixel text-label-sm text-light-primary">
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            qr_code_2
                          </span>
                          SCAN TO JOIN
                        </span>
                        {netInfo.code && (
                          <span className="font-pixel text-label-sm px-2 py-0.5 bg-light-surface-bright border-2 border-ink rounded-sm text-ink">
                            CODE: {netInfo.code}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-title-md font-bold text-ink break-all">
                        {netInfo.joinUrl}
                      </div>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        {arena === 'test'
                          ? 'Isolated Test Sandbox QR — safe to test without affecting live participants.'
                          : 'Scan the QR or enter the Arena Code above, then pick your pixel hero!'}
                      </p>
                    </div>
                  </div>
                )}
              </article>
            </section>

            <section className="lg:col-span-7 flex flex-col">
              <article className="flex-1 p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md min-h-[420px]">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <h2 className="font-pixel text-title-md text-light-on-surface">
                    AGENTS IN ARENA ({leaderboard.length})
                  </h2>
                  <span className="font-mono text-label-sm px-gutter-sm py-0.5 bg-pink-tint text-success border border-ink rounded-full">
                    LIVE ROSTER
                  </span>
                </div>

                {leaderboard.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-gutter-sm text-center p-gutter-xl bg-light-surface-container border-2 border-ink rounded-md">
                    <span className="material-symbols-outlined text-display-lg text-light-primary" aria-hidden="true">
                      phonelink_ring
                    </span>
                    <span className="font-mono text-body-lg text-light-on-surface-variant">
                      WAITING FOR AGENTS TO JOIN VIA PHONE...
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-gutter-sm content-start overflow-y-auto max-h-[460px] pr-1">
                    {leaderboard.map((p) => (
                      <div
                        key={p.id}
                        className="p-gutter-sm bg-pink-tint/60 border-2 border-ink rounded-md arcade-shadow-sm flex items-center gap-gutter-sm min-w-0"
                      >
                        <AvatarBadge avatarId={p.avatar} size="sm" />
                        <span className="font-body font-bold text-body-md text-light-on-surface truncate">
                          {p.name}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            </section>
          </div>
        )}

        {/* QUESTION & REVEAL */}
        {(phase === 'QUESTION' || phase === 'REVEAL') && activeQuestion && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-stretch flex-1">
            {/* Main Projected Artwork (8 cols) */}
            <section className="lg:col-span-8 flex flex-col" aria-labelledby="bigscreen-heading">
              <article className="flex-1 p-gutter-md bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs">
                  <div className="min-w-0">
                    <div className="font-mono text-label-sm text-light-primary uppercase">
                      {ROUND_LABELS[activeQuestion.round]}
                    </div>
                    <h1 id="bigscreen-heading" className="font-pixel text-title-md text-light-on-surface mt-0.5">
                      {activeQuestion.prompt}
                    </h1>
                  </div>
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    {phase === 'REVEAL' && gameState.roundAutoRun && gameState.roundAutoNextAt && (
                      <span className="font-mono text-label-sm px-gutter-md py-1 bg-light-primary text-light-on-primary border-2 border-ink rounded-full">
                        {gameState.roundAutoFinishPhase === 'FINALE_PODIUM'
                          ? 'PODIUM NEXT...'
                          : gameState.roundAutoFinishPhase === 'LEADERBOARD'
                          ? 'ROUND DONE • SCOREBOARD NEXT...'
                          : 'NEXT QUESTION COMING UP...'}
                      </span>
                    )}
                    <span
                      className={`font-mono text-label-sm px-gutter-md py-1 border-2 border-ink rounded-full ${
                        phase === 'REVEAL'
                          ? 'bg-pink-tint text-light-on-secondary-container font-bold'
                          : 'bg-blue-tint text-light-primary'
                      }`}
                    >
                      {phase === 'REVEAL' ? 'ANSWER REVEALED' : 'VOTE ON YOUR PHONE'}
                    </span>
                    {phase === 'QUESTION' && (
                      <CountdownRing
                        key={activeQuestion?.id || 'screen-ring'}
                        remainingSec={remainingSec}
                        totalSec={gameState.questionDurationSec}
                        timerExpired={gameState.timerExpired}
                        size={74}
                      />
                    )}
                  </div>
                </div>

                {activeQuestion.type === 'binary' ? (
                  <div className="flex flex-col gap-gutter-md flex-1">
                    <div className="relative w-full flex-1 min-h-[340px] max-h-[56vh] rounded-md border-2 border-ink overflow-hidden bg-light-surface-container flex items-center justify-center p-gutter-xs">
                      <img
                        src={assetUrl(activeQuestion.imageUrl)}
                        alt="Projected mystery artwork"
                        className="max-h-[53vh] w-auto object-contain rounded-sm"
                      />

                      {phase === 'REVEAL' && (
                        <div className="absolute inset-x-gutter-lg bottom-gutter-lg p-gutter-md bg-pink-tint border-2 border-ink rounded-md arcade-shadow flex flex-wrap items-center justify-between gap-gutter-sm">
                          <span className="font-pixel text-body-md text-light-on-secondary-container">
                            ANSWER REVEALED
                          </span>
                          <span className="font-pixel text-title-md text-light-primary">
                            {revealAnswerText}
                          </span>
                        </div>
                      )}
                    </div>

                    {phase === 'REVEAL' && voteCounts && (
                      <div className="p-gutter-md bg-blue-tint border-2 border-ink rounded-md flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-pixel text-label-sm text-light-on-surface">
                            ARENA VOTES ({totalVotes})
                          </span>
                          {activeQuestion.explanation && (
                            <span className="font-body text-body-md text-light-on-surface-variant">
                              {activeQuestion.explanation}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-gutter-md">
                          {['HUMAN', 'AI'].map((slot) => {
                            const count = voteCounts[slot] || 0;
                            const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                            const isCorrect = activeQuestion.correctSlot === slot;
                            return (
                              <div key={slot} className="flex flex-col gap-1">
                                <div className="flex items-center justify-between font-mono text-label-sm">
                                  <span className={isCorrect ? 'font-bold text-light-primary' : 'text-light-on-surface'}>
                                    {slot === 'HUMAN' ? 'HUMAN ART' : 'AI IMPOSTER'} {isCorrect ? '✓' : ''}
                                  </span>
                                  <span className="tabular-nums">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                                <div className="h-4 rounded-full bg-light-surface-bright border-2 border-ink overflow-hidden">
                                  <div
                                    className={`h-full transition-all duration-700 ${
                                      slot === 'HUMAN' ? 'bg-light-primary' : 'bg-light-secondary-container'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* 2-Pic or 4-Pic Grid */
                  <div className="flex flex-col gap-gutter-md flex-1">
                    <div
                      className={`grid gap-gutter-md flex-1 ${
                        activeQuestion.options.length === 2 ? 'grid-cols-2' : 'grid-cols-2'
                      }`}
                    >
                      {activeQuestion.options.map((opt) => {
                        const isReveal = phase === 'REVEAL';
                        const isImposter = isReveal && activeQuestion.correctSlot === opt.slot;
                        const count = voteCounts?.[opt.slot] || 0;
                        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

                        return (
                          <div
                            key={opt.slot}
                            className={`rounded-md border-2 overflow-hidden flex flex-col transition-all ${
                              isReveal
                                ? isImposter
                                  ? 'border-light-error bg-pink-tint arcade-shadow ring-2 ring-light-secondary-container'
                                  : 'border-ink bg-light-surface-bright opacity-80'
                                : 'border-ink bg-light-surface-bright arcade-shadow-sm'
                            }`}
                          >
                            <div className="p-gutter-xs bg-light-surface-container flex-1 flex items-center justify-center min-h-[180px]">
                              <img
                                src={assetUrl(opt.url)}
                                alt={`Option ${opt.slot}`}
                                className={`w-full object-contain rounded-sm ${
                                  activeQuestion.options.length === 2 ? 'max-h-[42vh]' : 'max-h-[24vh]'
                                }`}
                              />
                            </div>
                            <div className="px-gutter-md py-gutter-sm border-t-2 border-ink flex items-center justify-between gap-gutter-sm bg-light-surface-bright">
                              <div className="flex items-center gap-gutter-xs">
                                <span
                                  className={`w-8 h-8 rounded-sm border-2 border-ink inline-flex items-center justify-center font-pixel text-label-sm ${
                                    isImposter
                                      ? 'bg-light-error text-light-on-error'
                                      : 'bg-pink-tint text-light-on-secondary-container'
                                  }`}
                                >
                                  {opt.slot}
                                </span>
                                <span className="font-body font-bold text-body-lg text-light-on-surface">
                                  {isReveal ? (isImposter ? 'AI IMPOSTER!' : 'Human Art') : `Image ${opt.slot}`}
                                </span>
                              </div>
                              {isReveal && (
                                <span className="font-mono text-label-sm text-light-primary font-bold tabular-nums">
                                  {count} ({pct}%)
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {phase === 'REVEAL' && activeQuestion.explanation && (
                      <div className="p-gutter-sm bg-pink-tint border-2 border-ink rounded-md font-body text-body-md text-light-on-secondary-container text-center">
                        {activeQuestion.explanation}
                      </div>
                    )}
                  </div>
                )}
              </article>
            </section>

            {/* Right 4 Columns: Live Standings */}
            <aside className="lg:col-span-4 flex flex-col" aria-labelledby="standings-heading">
              <article className="flex-1 p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <h2 id="standings-heading" className="font-pixel text-body-md text-light-on-surface">
                      TOP {finalistCount} STANDINGS
                    </h2>
                    <span className="font-mono text-label-sm px-gutter-sm py-0.5 bg-pink-tint text-light-on-secondary-container border border-ink rounded-full">
                      LIVE
                    </span>
                  </div>

                  <LeaderboardView players={leaderboard.slice(0, finalistCount)} compact />
                </div>

                <div className="p-gutter-sm bg-blue-tint border-2 border-ink rounded-md flex items-center justify-center gap-gutter-xs text-center">
                  <span className="material-symbols-outlined text-title-md text-light-primary shrink-0" aria-hidden="true">
                    emoji_events
                  </span>
                  <span className="font-mono text-label-sm text-light-primary">
                    {currentRound === 4
                      ? 'TOP 2 WIN PODIUM'
                      : `TOP ${finalistCount} QUALIFY FOR 30s FINALE`}
                  </span>
                </div>
              </article>
            </aside>
          </div>
        )}

        {/* LEADERBOARD */}
        {phase === 'LEADERBOARD' && (
          <section className="max-w-4xl w-full mx-auto">
            <article className="p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h1 className="font-pixel text-title-lg text-light-on-surface flex items-center gap-gutter-sm">
                  <span className="material-symbols-outlined text-headline-lg text-light-primary" aria-hidden="true">
                    leaderboard
                  </span>
                  ARENA LEADERBOARD
                </h1>
                <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-full">
                  TOP {finalistCount} ADVANCE AFTER ROUND 3
                </span>
              </div>
              <LeaderboardView players={leaderboard.slice(0, 12)} cutoffCount={finalistCount} />
            </article>
          </section>
        )}

        {/* QUALIFICATION */}
        {phase === 'QUALIFICATION' && (
          <section className="max-w-4xl w-full mx-auto">
            <article className="p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
              <div className="flex flex-col items-center text-center gap-gutter-xs">
                <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-full">
                  ROUND 4 ELIGIBILITY LOCKED
                </span>
                <h1 className="font-pixel text-headline-lg-mobile text-light-on-surface mt-1">
                  TOP {finalistCount} FINALE CONTENDERS
                </h1>
                <p className="font-body text-body-lg text-light-on-surface-variant">
                  Only the IN agents below advance to the 30-second Grand Finale!
                </p>
              </div>
              <LeaderboardView
                players={leaderboard}
                cutoffCount={finalistCount}
                cutoffLabel="CUTOFF LINE"
                showQualificationBadges
              />
            </article>
          </section>
        )}

        {/* FINALE PODIUM */}
        {phase === 'FINALE_PODIUM' && (
          <section aria-labelledby="podium-heading" className="flex flex-col gap-gutter-md">
            <article className="p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-lg">
              <div className="flex items-center justify-between gap-gutter-md">
                <h1 id="podium-heading" className="font-pixel text-title-md text-light-on-surface">
                  CHAMPIONSHIP PODIUM
                </h1>
                <span className="font-mono text-label-sm px-gutter-md py-0.5 bg-pink-tint text-light-on-secondary-container border border-ink rounded-full">
                  1ST &amp; 2ND PLACE
                </span>
              </div>

              <PodiumView finalists={leaderboard} />
            </article>
          </section>
        )}
      </main>
    </div>
  );
}
