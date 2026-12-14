import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  CheckCircle2,
  Crown,
  QrCode,
  ShieldAlert,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { socket, useServerCountdown } from '../socket';
import { AvatarBadge } from '../components/Avatars';
import { CountdownRing } from '../components/CountdownRing';
import { LeaderboardView, PodiumView } from '../components/LeaderboardView';

const ROUND_LABELS = {
  1: 'ROUND 1 • AI OR HUMAN ART',
  2: 'ROUND 2 • 2-PIC SHOWDOWN (SPOT THE AI)',
  3: 'ROUND 3 • 4-PIC CHALLENGE (SPOT THE AI)',
  4: 'ROUND 4 • 30-SECOND FINALE BLITZ',
};

export default function BigScreenPage() {
  const [gameState, setGameState] = useState(null);
  const [netInfo, setNetInfo] = useState(null);

  useEffect(() => {
    const onState = (s) => setGameState(s);
    socket.on('game:state', onState);
    fetch('/api/network-info')
      .then((r) => r.json())
      .then(setNetInfo)
      .catch(() => {});
    return () => socket.off('game:state', onState);
  }, []);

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
      <div className="min-h-screen cyber-grid flex items-center justify-center text-cyan-300 font-mono text-lg">
        CONNECTING TO ARENA DISPLAY...
      </div>
    );
  }

  const { phase, activeQuestion, leaderboard, voteCounts, currentRound } = gameState;
  const totalVotes = voteCounts ? Object.values(voteCounts).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="min-h-screen cyber-grid scanlines flex flex-col px-6 py-5 lg:px-10 lg:py-6">
      {/* Top Broadcast Header */}
      <header className="flex items-center justify-between gap-4 border-b border-slate-800/80 pb-4 mb-5">
        <div className="flex items-center gap-4">
          <div className="px-3.5 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 font-display font-bold tracking-wider text-xl text-white">
            AI <span className="text-rose-400">IMPOSTER</span>
          </div>
          <div className="hidden md:block text-sm font-mono uppercase tracking-[0.18em] text-cyan-300">
            {phase === 'LOBBY'
              ? 'THE MISSION: SPOT THE IMPOSTER'
              : phase === 'QUALIFICATION'
              ? `TOP ${gameState.settings.finalistCount} FINALE QUALIFIERS`
              : phase === 'FINALE_PODIUM'
              ? 'GRAND FINALE WINNERS'
              : ROUND_LABELS[currentRound] || 'LIVE ARENA'}
          </div>
        </div>

        <div className="flex items-center gap-4">
          {phase === 'QUESTION' && (
            <div className="px-4 py-1.5 rounded-xl bg-slate-900 border border-slate-700 font-mono text-sm text-slate-200">
              <span className="text-cyan-300 font-bold">{gameState.answeredCount}</span> /{' '}
              <span>{gameState.eligibleCount}</span> LOCKED IN
            </div>
          )}
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 font-mono text-sm text-slate-300">
            <Users size={16} className="text-cyan-400" />
            <span>{gameState.connectedPlayers}</span>
            <span className="text-slate-500">ONLINE</span>
          </div>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 flex flex-col justify-center max-w-7xl w-full mx-auto">
        {/* LOBBY */}
        {phase === 'LOBBY' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 font-mono text-xs tracking-widest uppercase">
                <Sparkles size={14} /> THE MISSION: SPOT THE IMPOSTER
              </div>
              <h1 className="font-display text-4xl xl:text-5xl font-bold leading-tight text-white">
                Can you tell <span className="text-cyan-300">human creativity</span> apart from{' '}
                <span className="text-rose-400">artificial intelligence</span>?
              </h1>
              <p className="text-slate-300 text-base leading-relaxed">
                Uncover the truth behind each visual — celebrate genuine human creations, expose AI-generated
                imposters, and survive to the 30-second Top {gameState.settings.finalistCount} Finale.
              </p>

              {netInfo && (
                <div className="rounded-3xl border border-cyan-400/30 bg-slate-950/90 p-5 flex items-center gap-5 shadow-[0_0_40px_rgba(0,240,255,0.12)]">
                  <img
                    src={netInfo.qrDataUrl}
                    alt="Join QR Code"
                    className="w-36 h-36 rounded-2xl bg-white p-1.5 shrink-0"
                  />
                  <div className="min-w-0 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-cyan-300">
                      <QrCode size={14} /> Scan To Join
                    </div>
                    <div className="font-mono text-lg xl:text-xl font-bold text-white break-all">
                      {netInfo.joinUrl}
                    </div>
                    <p className="text-xs text-slate-400">
                      Connect to the same Wi-Fi, scan the QR code, and create your agent profile.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-slate-950/80 p-6 min-h-[380px] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-xl font-bold text-white">
                  Agents In Arena ({leaderboard.length})
                </h2>
                <span className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" /> LIVE ROSTER
                </span>
              </div>
              {leaderboard.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-slate-500 font-mono text-sm">
                  Waiting for agents to join via phone...
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 content-start overflow-y-auto max-h-[420px] pr-1">
                  {leaderboard.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 flex items-center gap-2.5"
                    >
                      <AvatarBadge avatarId={p.avatar} size="sm" />
                      <span className="font-display font-semibold text-sm text-white truncate">{p.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* QUESTION & REVEAL */}
        {(phase === 'QUESTION' || phase === 'REVEAL') && activeQuestion && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-6">
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-300">
                  {ROUND_LABELS[activeQuestion.round]}
                </div>
                <h2 className="font-display text-2xl lg:text-4xl font-bold text-white mt-1">
                  {activeQuestion.prompt}
                </h2>
              </div>

              {phase === 'QUESTION' ? (
                <CountdownRing
                  remainingSec={remainingSec}
                  totalSec={gameState.questionDurationSec}
                  timerExpired={gameState.timerExpired}
                  size={104}
                />
              ) : (
                <div
                  className={`px-6 py-3 rounded-2xl border-2 font-display font-bold text-xl lg:text-2xl flex items-center gap-2.5 shrink-0 ${
                    activeQuestion.correctSlot === 'HUMAN'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-rose-500 bg-rose-500/20 text-rose-200'
                  }`}
                >
                  {activeQuestion.correctSlot === 'HUMAN' ? (
                    <>
                      <CheckCircle2 size={26} /> VERIFIED HUMAN ART
                    </>
                  ) : activeQuestion.correctSlot === 'AI' ? (
                    <>
                      <ShieldAlert size={26} /> AI IMPOSTER EXPOSED
                    </>
                  ) : (
                    <>
                      <ShieldAlert size={26} /> IMPOSTER: IMAGE {activeQuestion.correctSlot}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Visual Stage */}
            {activeQuestion.type === 'binary' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div
                  className={`${
                    phase === 'REVEAL' ? 'lg:col-span-8' : 'lg:col-span-12'
                  } rounded-3xl overflow-hidden border-2 bg-black/90 p-3 flex items-center justify-center ${
                    phase === 'REVEAL'
                      ? activeQuestion.correctSlot === 'AI'
                        ? 'border-rose-500 shadow-[0_0_50px_rgba(244,63,94,0.3)]'
                        : 'border-cyan-400 shadow-[0_0_50px_rgba(0,240,255,0.3)]'
                      : 'border-slate-800'
                  }`}
                >
                  <img
                    src={activeQuestion.imageUrl}
                    alt="Mystery Artwork"
                    className="max-h-[58vh] w-auto object-contain rounded-2xl"
                  />
                </div>

                {phase === 'REVEAL' && voteCounts && (
                  <div className="lg:col-span-4 rounded-3xl border border-slate-800 bg-slate-950/90 p-6 space-y-5">
                    <h3 className="font-display text-xl font-bold text-white">Arena Votes ({totalVotes})</h3>
                    {['HUMAN', 'AI'].map((slot) => {
                      const count = voteCounts[slot] || 0;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      const isCorrect = activeQuestion.correctSlot === slot;
                      return (
                        <div key={slot} className="space-y-1.5">
                          <div className="flex items-center justify-between text-sm font-mono">
                            <span className={isCorrect ? 'text-white font-bold' : 'text-slate-400'}>
                              {slot === 'HUMAN' ? 'HUMAN ART' : 'AI IMPOSTER'} {isCorrect && '✓'}
                            </span>
                            <span className="text-slate-300">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-4 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                            <div
                              className={`h-full transition-all duration-700 ${
                                slot === 'HUMAN' ? 'bg-cyan-400' : 'bg-rose-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {activeQuestion.explanation && (
                      <p className="text-sm text-slate-300 pt-3 border-t border-slate-800">
                        {activeQuestion.explanation}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* 2-Pic or 4-Pic Grid */
              <div
                className={`grid gap-5 ${
                  activeQuestion.options.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-2 lg:grid-cols-4'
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
                      className={`relative rounded-3xl overflow-hidden border-2 bg-slate-950 flex flex-col transition-all ${
                        isReveal
                          ? isImposter
                            ? 'border-rose-500 shadow-[0_0_45px_rgba(244,63,94,0.35)] scale-[1.02]'
                            : 'border-cyan-500/40 opacity-80'
                          : 'border-slate-800'
                      }`}
                    >
                      <div className="p-2 bg-black flex-1 flex items-center justify-center min-h-[240px]">
                        <img
                          src={opt.url}
                          alt={`Option ${opt.slot}`}
                          className={`w-full object-contain rounded-2xl ${
                            activeQuestion.options.length === 2 ? 'max-h-[48vh]' : 'max-h-[38vh]'
                          }`}
                        />
                      </div>

                      <div className="px-4 py-3 bg-slate-900/95 border-t border-slate-800 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-9 h-9 rounded-xl flex items-center justify-center font-display font-bold text-lg ${
                              isImposter
                                ? 'bg-rose-500 text-white'
                                : isReveal
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-cyan-400 text-slate-950'
                            }`}
                          >
                            {opt.slot}
                          </span>
                          <span className="font-display font-bold text-white">
                            {isReveal ? (isImposter ? 'AI IMPOSTER' : 'Human Art') : `IMAGE ${opt.slot}`}
                          </span>
                        </div>
                        {isReveal && (
                          <span className="font-mono text-sm text-slate-300">
                            {count} ({pct}%)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* LEADERBOARD */}
        {phase === 'LEADERBOARD' && (
          <div className="max-w-4xl w-full mx-auto space-y-5">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-3xl lg:text-4xl font-bold text-white flex items-center gap-3">
                <Trophy className="text-amber-400" size={34} /> Arena Leaderboard
              </h1>
              <span className="font-mono text-sm text-slate-400">
                Top {gameState.settings.finalistCount} advance after Round 3
              </span>
            </div>
            <LeaderboardView players={leaderboard.slice(0, 10)} />
          </div>
        )}

        {/* QUALIFICATION */}
        {phase === 'QUALIFICATION' && (
          <div className="max-w-4xl w-full mx-auto space-y-6">
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 font-mono text-xs uppercase tracking-[0.2em]">
                <Crown size={15} /> ROUND 4 ELIGIBILITY LOCKED
              </div>
              <h1 className="font-display text-3xl lg:text-5xl font-bold text-white">
                TOP {gameState.settings.finalistCount} FINALE CONTENDERS
              </h1>
              <p className="text-slate-300">
                Only the highlighted agents below advance to the 30-second Grand Finale!
              </p>
            </div>
            <LeaderboardView
              players={leaderboard}
              cutoffCount={gameState.settings.finalistCount}
              showQualificationBadges
            />
          </div>
        )}

        {/* FINALE PODIUM */}
        {phase === 'FINALE_PODIUM' && (
          <div className="space-y-8">
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 font-mono text-xs uppercase tracking-[0.25em]">
                <Trophy size={15} /> AI IMPOSTER CHAMPIONS
              </div>
              <h1 className="font-display text-4xl lg:text-6xl font-bold text-white">
                FINAL STANDINGS
              </h1>
            </div>
            <PodiumView finalists={leaderboard} />
          </div>
        )}
      </main>
    </div>
  );
}
