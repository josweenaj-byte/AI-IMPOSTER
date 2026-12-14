import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Eye,
  Flame,
  Lock,
  Monitor,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { socket, useServerCountdown } from '../socket';
import { AVATARS, AvatarBadge } from '../components/Avatars';
import { CountdownRing } from '../components/CountdownRing';
import { LeaderboardView, PodiumView } from '../components/LeaderboardView';

const STORAGE_ID_KEY = 'aiimposter_player_id';

export default function ParticipantPage() {
  const [gameState, setGameState] = useState(null);
  const [me, setMe] = useState(null);
  const [myAnswer, setMyAnswer] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATARS[0].id);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const savedId = localStorage.getItem(STORAGE_ID_KEY);
      if (savedId) {
        socket.emit('player:reconnect', { playerId: savedId }, (res) => {
          if (res?.ok && res.profile) {
            setMe(res.profile);
            setMyAnswer(res.myAnswer || null);
          } else {
            localStorage.removeItem(STORAGE_ID_KEY);
            setMe(null);
          }
        });
      }
    };
    const onDisconnect = () => setConnected(false);
    const onGameState = (state) => setGameState(state);
    const onPlayerMe = (payload) => {
      if (payload?.profile) {
        setMe(payload.profile);
        setMyAnswer(payload.myAnswer || null);
      } else {
        setMe(null);
        setMyAnswer(null);
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('game:state', onGameState);
    socket.on('player:me', onPlayerMe);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('game:state', onGameState);
      socket.off('player:me', onPlayerMe);
    };
  }, []);

  // Reset local myAnswer when activeQuestion changes
  useEffect(() => {
    if (gameState?.phase === 'LOBBY') {
      setMyAnswer(null);
    }
  }, [gameState?.phase, gameState?.activeQuestion?.id]);

  // Confetti for Top Winner or Qualified Finalist!
  useEffect(() => {
    if (!me || !gameState) return;
    if (gameState.phase === 'QUALIFICATION' && me.qualifiedForFinale) {
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.65 } });
    }
    if (gameState.phase === 'FINALE_PODIUM') {
      const top2 = (gameState.leaderboard || []).slice(0, 2).map((p) => p.id);
      if (top2.includes(me.id)) {
        confetti({ particleCount: 110, spread: 90, origin: { y: 0.6 } });
      }
    }
  }, [gameState?.phase, me?.id, me?.qualifiedForFinale]);

  const { remainingSec } = useServerCountdown(
    gameState?.questionEndsAt,
    gameState?.serverTime,
    gameState?.timerExpired
  );

  const handleJoin = (e) => {
    e.preventDefault();
    setError('');
    if (!nameInput.trim()) {
      setError('Enter your Agent / Team name');
      return;
    }
    setJoining(true);
    socket.emit(
      'player:join',
      {
        playerId: localStorage.getItem(STORAGE_ID_KEY),
        name: nameInput.trim(),
        avatar: selectedAvatar,
      },
      (res) => {
        setJoining(false);
        if (res?.ok && res.profile) {
          localStorage.setItem(STORAGE_ID_KEY, res.profile.id);
          setMe(res.profile);
          setMyAnswer(res.myAnswer || null);
        } else {
          setError(res?.error || 'Could not join arena');
        }
      }
    );
  };

  const handleAnswer = (choice) => {
    if (submitting || myAnswer || gameState?.timerExpired) return;
    setSubmitting(true);
    setError('');
    socket.emit('player:answer', { choice }, (res) => {
      setSubmitting(false);
      if (res?.ok) {
        setMyAnswer(res.myAnswer);
      } else {
        setError(res?.error || 'Could not submit answer');
      }
    });
  };

  const myLeaderboardEntry = gameState?.leaderboard?.find((p) => p.id === me?.id);
  const myRank = myLeaderboardEntry?.rank || '—';
  const myDisplayScore = myLeaderboardEntry?.displayScore ?? me?.score ?? 0;

  // --- Screen 1: Profile Creation ---
  if (!me) {
    return (
      <div className="min-h-screen cyber-grid flex flex-col items-center justify-center px-4 py-8 relative">
        <div className="w-full max-w-md rounded-3xl border border-cyan-500/25 bg-slate-950/90 backdrop-blur-xl p-6 sm:p-8 shadow-[0_0_50px_rgba(0,240,255,0.12)]">
          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 font-mono text-xs tracking-widest uppercase mb-3">
              <Sparkles size={13} /> THE MISSION: SPOT THE IMPOSTER
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              AI <span className="text-rose-500">IMPOSTER</span>
            </h1>
            <p className="text-sm text-slate-400 mt-2">
              Create your agent profile to join the live arena.
            </p>
          </div>

          <form onSubmit={handleJoin} className="space-y-5">
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">
                Agent / Team Name
              </label>
              <input
                type="text"
                maxLength={24}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. PixelHawks or Alex"
                className="w-full rounded-xl bg-slate-900 border border-slate-700 px-4 py-3.5 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 font-medium"
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">
                Choose Your Emblem
              </label>
              <div className="grid grid-cols-5 gap-2.5">
                {AVATARS.map((av) => {
                  const active = selectedAvatar === av.id;
                  return (
                    <button
                      type="button"
                      key={av.id}
                      onClick={() => setSelectedAvatar(av.id)}
                      className={`p-1.5 rounded-2xl border flex items-center justify-center transition ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/20 scale-105 shadow-[0_0_16px_rgba(0,240,255,0.3)]'
                          : 'border-slate-800 bg-slate-900/70 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <AvatarBadge avatarId={av.id} size="md" />
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-sm text-rose-300 flex items-center gap-2">
                <AlertTriangle size={16} /> {error}
              </div>
            )}

            <button
              type="submit"
              disabled={joining || !connected}
              className="w-full rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-display font-bold text-lg py-3.5 shadow-lg shadow-cyan-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <UserPlus size={20} />
              {joining ? 'Joining Arena...' : connected ? 'Enter Arena' : 'Connecting...'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const phase = gameState?.phase || 'LOBBY';
  const activeQ = gameState?.activeQuestion;
  const isFinale = gameState?.currentRound === 4;
  const isSpectatingFinale = isFinale && !me.qualifiedForFinale;
  const mirrorImages = gameState?.settings?.mirrorImagesToPlayers;

  return (
    <div className="min-h-screen cyber-grid flex flex-col">
      {/* Top Player Status Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AvatarBadge avatarId={me.avatar} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-bold text-sm text-white truncate">{me.name}</span>
                <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-500'}`} />
              </div>
              <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
                <span>Rank #{myRank}</span>
                {me.streak >= 2 && (
                  <span className="text-orange-400 inline-flex items-center gap-0.5">
                    <Flame size={11} /> {me.streak}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {me.qualifiedForFinale && (
              <span className="hidden xs:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-mono font-bold">
                <ShieldCheck size={12} /> FINALIST
              </span>
            )}
            <div className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-1.5 text-right">
              <div className="font-mono font-bold text-base text-cyan-300 leading-none">{myDisplayScore}</div>
              <div className="text-[9px] font-mono uppercase tracking-widest text-slate-500">PTS</div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-6 max-w-xl w-full mx-auto flex flex-col justify-center">
        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-sm text-rose-300 flex items-center gap-2">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        {/* LOBBY */}
        {phase === 'LOBBY' && (
          <div className="rounded-3xl border border-slate-800 bg-slate-950/85 p-6 sm:p-8 text-center space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono text-xs">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" /> PROFILE REGISTERED
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Ready, Agent {me.name}?
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Watch the <span className="text-cyan-300 font-semibold">Big Screen</span> for each visual challenge.
              Distinguish genuine human creativity from AI-generated imposters across 4 rounds!
            </p>
            <div className="grid grid-cols-2 gap-3 text-left pt-2">
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5">
                <div className="text-[11px] font-mono text-slate-400 uppercase">Agents Online</div>
                <div className="font-mono text-2xl font-bold text-white mt-0.5">{gameState?.connectedPlayers || 1}</div>
              </div>
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5">
                <div className="text-[11px] font-mono text-slate-400 uppercase">Mission Status</div>
                <div className="font-mono text-sm font-bold text-amber-300 mt-1.5">Awaiting Host...</div>
              </div>
            </div>
          </div>
        )}

        {/* QUESTION */}
        {phase === 'QUESTION' && activeQ && (
          <div className="space-y-5">
            {/* Round Header & Countdown */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 flex items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-cyan-400">
                  {isFinale ? (
                    <span className="text-amber-300 font-bold">ROUND 4 — FINALE BLITZ</span>
                  ) : (
                    <span>ROUND {activeQ.round}</span>
                  )}
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-0.5">
                  {activeQ.prompt}
                </h2>
              </div>
              <CountdownRing
                remainingSec={remainingSec}
                totalSec={gameState.questionDurationSec}
                timerExpired={gameState.timerExpired}
                size={76}
              />
            </div>

            {isSpectatingFinale ? (
              <div className="rounded-3xl border border-slate-800 bg-slate-950/90 p-8 text-center space-y-3">
                <Eye size={36} className="mx-auto text-slate-400" />
                <h3 className="font-display text-xl font-bold text-white">Spectator Mode</h3>
                <p className="text-sm text-slate-400">
                  Only the Top {gameState?.settings?.finalistCount} finalists compete in the 30-second Finale! Watch the Big Screen to see who wins 1st &amp; 2nd place.
                </p>
              </div>
            ) : myAnswer ? (
              <div className="rounded-3xl border border-cyan-400/40 bg-cyan-500/10 p-8 text-center space-y-3 glow-cyan">
                <Lock size={38} className="mx-auto text-cyan-300" />
                <div className="text-xs font-mono uppercase tracking-widest text-cyan-300">Signal Locked In</div>
                <h3 className="font-display text-2xl font-bold text-white">
                  You selected:{' '}
                  <span className="text-cyan-300">
                    {myAnswer.choice === 'AI'
                      ? 'AI IMPOSTER'
                      : myAnswer.choice === 'HUMAN'
                      ? 'HUMAN ART'
                      : `IMAGE ${myAnswer.choice}`}
                  </span>
                </h3>
                <p className="text-xs font-mono text-slate-400">
                  Response time: {(myAnswer.responseTimeMs / 1000).toFixed(2)}s • Waiting for host reveal...
                </p>
              </div>
            ) : gameState.timerExpired ? (
              <div className="rounded-3xl border border-rose-500/40 bg-rose-500/10 p-8 text-center space-y-2">
                <XCircle size={38} className="mx-auto text-rose-400" />
                <h3 className="font-display text-2xl font-bold text-white">Time&apos;s Up!</h3>
                <p className="text-sm text-slate-300">Submissions are locked. Watch the Big Screen for the reveal.</p>
              </div>
            ) : (
              <>
                {!mirrorImages && (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-xs text-slate-300 flex items-center justify-center gap-2">
                    <Monitor size={15} className="text-cyan-400" /> Look at the <span className="font-semibold text-white">Big Screen</span> and tap your answer below!
                  </div>
                )}

                {mirrorImages && activeQ.type === 'binary' && activeQ.imageUrl && (
                  <div className="rounded-2xl overflow-hidden border border-slate-800 bg-black">
                    <img src={activeQ.imageUrl} alt="Mystery Visual" className="w-full max-h-64 object-contain mx-auto" />
                  </div>
                )}

                {activeQ.type === 'binary' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <button
                      onClick={() => handleAnswer('HUMAN')}
                      disabled={submitting}
                      className="rounded-3xl border-2 border-cyan-400/50 bg-gradient-to-br from-cyan-500/20 to-slate-900 hover:border-cyan-300 active:scale-[0.98] p-7 text-center transition shadow-lg"
                    >
                      <div className="text-xs font-mono uppercase tracking-widest text-cyan-300 mb-1">Authentic</div>
                      <div className="font-display text-2xl font-bold text-white">HUMAN ART</div>
                      <div className="text-xs text-slate-400 mt-1">Created by a real human</div>
                    </button>

                    <button
                      onClick={() => handleAnswer('AI')}
                      disabled={submitting}
                      className="rounded-3xl border-2 border-rose-500/50 bg-gradient-to-br from-rose-500/20 to-slate-900 hover:border-rose-400 active:scale-[0.98] p-7 text-center transition shadow-lg"
                    >
                      <div className="text-xs font-mono uppercase tracking-widest text-rose-300 mb-1">Synthetic</div>
                      <div className="font-display text-2xl font-bold text-white">AI IMPOSTER</div>
                      <div className="text-xs text-slate-400 mt-1">Generated / altered by AI</div>
                    </button>
                  </div>
                ) : (
                  <div className={`grid gap-3.5 ${activeQ.options.length === 2 ? 'grid-cols-2' : 'grid-cols-2'}`}>
                    {activeQ.options.map((opt) => (
                      <button
                        key={opt.slot}
                        onClick={() => handleAnswer(opt.slot)}
                        disabled={submitting}
                        className="rounded-3xl border-2 border-slate-700 hover:border-cyan-400 active:scale-[0.98] bg-slate-900/90 p-4 flex flex-col items-center justify-center gap-2.5 transition shadow-lg"
                      >
                        {mirrorImages && opt.url && (
                          <img
                            src={opt.url}
                            alt={`Option ${opt.slot}`}
                            className="w-full h-28 object-cover rounded-xl border border-slate-800"
                          />
                        )}
                        <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center font-display text-2xl font-bold text-cyan-300">
                          {opt.slot}
                        </div>
                        <span className="font-display font-bold text-sm text-white">IMAGE {opt.slot}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* REVEAL */}
        {phase === 'REVEAL' && activeQ && (
          <div className="space-y-4">
            <div
              className={`rounded-3xl border-2 p-7 text-center space-y-3 ${
                isSpectatingFinale
                  ? 'border-slate-700 bg-slate-900/80'
                  : myAnswer?.isCorrect
                  ? 'border-emerald-400 bg-emerald-500/15'
                  : 'border-rose-500/60 bg-rose-500/15'
              }`}
            >
              {isSpectatingFinale ? (
                <>
                  <Eye size={40} className="mx-auto text-slate-400" />
                  <h2 className="font-display text-2xl font-bold text-white">Answer Revealed!</h2>
                </>
              ) : myAnswer?.isCorrect ? (
                <>
                  <CheckCircle2 size={46} className="mx-auto text-emerald-400" />
                  <div className="font-mono text-xs uppercase tracking-widest text-emerald-300">Imposter Spotted!</div>
                  <h2 className="font-display text-3xl font-bold text-white">+{myAnswer.pointsAwarded} PTS</h2>
                </>
              ) : (
                <>
                  <XCircle size={46} className="mx-auto text-rose-400" />
                  <div className="font-mono text-xs uppercase tracking-widest text-rose-300">
                    {myAnswer ? 'Fooled by the Imposter!' : 'No Answer Submitted'}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white">+0 PTS</h2>
                </>
              )}

              <div className="pt-2 border-t border-white/10 text-sm text-slate-200">
                Correct Answer:{' '}
                <span className="font-mono font-bold text-cyan-300">
                  {activeQ.correctSlot === 'AI'
                    ? 'AI IMPOSTER'
                    : activeQ.correctSlot === 'HUMAN'
                    ? 'HUMAN ART'
                    : `IMAGE ${activeQ.correctSlot}`}
                </span>
              </div>
              {activeQ.explanation && <p className="text-xs text-slate-300">{activeQ.explanation}</p>}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/85 p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-slate-400">CURRENT STANDING</div>
                <div className="font-display text-xl font-bold text-white">Rank #{myRank}</div>
              </div>
              <div className="text-right">
                <div className="text-xs font-mono text-slate-400">TOTAL SCORE</div>
                <div className="font-mono text-xl font-bold text-cyan-300">{myDisplayScore} PTS</div>
              </div>
            </div>
          </div>
        )}

        {/* LEADERBOARD */}
        {phase === 'LEADERBOARD' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Trophy size={20} className="text-amber-400" /> Live Standings
              </h2>
              <span className="text-xs font-mono text-slate-400">You are #{myRank}</span>
            </div>
            <LeaderboardView
              players={gameState?.leaderboard || []}
              highlightPlayerId={me.id}
              compact
            />
          </div>
        )}

        {/* QUALIFICATION (TOP 4 / 5) */}
        {phase === 'QUALIFICATION' && (
          <div className="space-y-5">
            <div
              className={`rounded-3xl border-2 p-7 text-center space-y-3 ${
                me.qualifiedForFinale
                  ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 to-slate-950'
                  : 'border-slate-700 bg-slate-950/90'
              }`}
            >
              {me.qualifiedForFinale ? (
                <>
                  <Crown size={46} className="mx-auto text-amber-400" />
                  <div className="text-xs font-mono uppercase tracking-[0.2em] text-amber-300">
                    TOP {gameState?.settings?.finalistCount} QUALIFIER
                  </div>
                  <h2 className="font-display text-3xl font-bold text-white">YOU MADE THE FINALE!</h2>
                  <p className="text-sm text-slate-300">
                    Get ready for Round 4: 30 seconds per image. Trust your instincts!
                  </p>
                </>
              ) : (
                <>
                  <ShieldCheck size={42} className="mx-auto text-slate-500" />
                  <h2 className="font-display text-2xl font-bold text-white">Mission Complete</h2>
                  <p className="text-sm text-slate-400">
                    You finished #{myRank}. The Top {gameState?.settings?.finalistCount} agents advance to the 30-second Finale!
                  </p>
                </>
              )}
            </div>

            <LeaderboardView
              players={gameState?.leaderboard || []}
              cutoffCount={gameState?.settings?.finalistCount}
              highlightPlayerId={me.id}
              showQualificationBadges
              compact
            />
          </div>
        )}

        {/* FINALE PODIUM */}
        {phase === 'FINALE_PODIUM' && (
          <div className="space-y-6">
            <div className="text-center space-y-1">
              <div className="text-xs font-mono uppercase tracking-[0.25em] text-amber-300">MISSION COMPLETE</div>
              <h2 className="font-display text-3xl font-bold text-white">FINAL WINNERS</h2>
            </div>
            <PodiumView finalists={gameState?.leaderboard || []} />
          </div>
        )}
      </main>
    </div>
  );
}
