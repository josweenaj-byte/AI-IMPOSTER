import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { socket, useServerCountdown } from '../socket';
import { assetUrl } from '../config';
import { AVATARS, AvatarBadge, DONE_HERO_IMG, getAvatarSrc } from '../components/Avatars';
import { LeaderboardView, PodiumView } from '../components/LeaderboardView';
import { ImageLightbox } from '../components/ImageLightbox';

const STORAGE_ID_BASE = 'aiimposter_player_id';

function getSessionConfig(arena = 'live') {
  const scopedBase = `${STORAGE_ID_BASE}_${arena}`;
  if (typeof window === 'undefined') {
    return { storage: null, key: scopedBase, isIsolated: false };
  }
  const params = new URLSearchParams(window.location.search);
  const slot = params.get('slot') || params.get('player');
  const isNew = params.get('new') === '1' || Boolean(slot);
  if (isNew) {
    return {
      storage: window.sessionStorage,
      key: slot ? `${scopedBase}_${slot}` : scopedBase,
      isIsolated: true,
    };
  }
  return { storage: window.localStorage, key: scopedBase, isIsolated: false };
}

export default function ParticipantPage({ arena = 'live' }) {
  const [gameState, setGameState] = useState(null);
  const [me, setMe] = useState(null);
  const [myAnswer, setMyAnswer] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATARS[0].id);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [connected, setConnected] = useState(socket.connected);
  const [lightbox, setLightbox] = useState({ open: false, src: '', caption: '' });

  const sessionCfg = getSessionConfig(arena);

  useEffect(() => {
    setMe(null);
    setMyAnswer(null);

    const onConnect = () => {
      setConnected(true);
      socket.emit('arena:join', { arena });
      const savedId = sessionCfg.storage?.getItem(sessionCfg.key);
      if (savedId) {
        socket.emit('player:reconnect', { playerId: savedId, arena }, (res) => {
          if (res?.ok && res.profile) {
            setMe(res.profile);
            setMyAnswer(res.myAnswer || null);
          } else {
            sessionCfg.storage?.removeItem(sessionCfg.key);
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
  }, [arena]);

  useEffect(() => {
    if (gameState?.phase === 'LOBBY') {
      setMyAnswer(null);
    }
    setLightbox({ open: false, src: '', caption: '' });
  }, [gameState?.phase, gameState?.activeQuestion?.id]);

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
      setError('ENTER A NAME TO JOIN');
      return;
    }
    setJoining(true);
    socket.emit(
      'player:join',
      {
        arena,
        playerId: sessionCfg.storage?.getItem(sessionCfg.key) || null,
        name: nameInput.trim(),
        avatar: selectedAvatar,
      },
      (res) => {
        setJoining(false);
        if (res?.ok && res.profile) {
          sessionCfg.storage?.setItem(sessionCfg.key, res.profile.id);
          setMe(res.profile);
          setMyAnswer(res.myAnswer || null);
        } else {
          setError(res?.error || 'Could not join arena');
        }
      }
    );
  };

  const handleSwitchAccount = () => {
    sessionCfg.storage?.removeItem(sessionCfg.key);
    setMe(null);
    setMyAnswer(null);
    setNameInput('');
    setError('');
    socket.disconnect();
    socket.connect();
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

  const openZoom = (src, caption, e) => {
    if (e) e.stopPropagation();
    if (!src) return;
    setLightbox({ open: true, src, caption: caption || 'MYSTERY ARTWORK' });
  };

  // Live duplicate-name check for Profile Setup
  const trimmedName = nameInput.trim();
  const isNameTaken = Boolean(
    trimmedName &&
      (gameState?.leaderboard || []).some(
        (p) => p.connected && p.name.toLowerCase() === trimmedName.toLowerCase()
      )
  );

  // --- Screen 1: Profile Creation & Pixel Hero Pick ---
  if (!me) {
    return (
      <div className="min-h-screen w-full pixel-heart-bg">
        <div className="min-h-screen w-full backdrop-blur-[1.5px] bg-[#bae6fd]/20 flex flex-col items-center justify-center py-gutter-lg">
          <main className="w-full max-w-md px-page-margin flex flex-col gap-gutter-md">
            <header className="flex flex-col items-center gap-gutter-sm pt-gutter-xs">
              <div className="flex items-center justify-center gap-gutter-xs">
                <span
                  className="material-symbols-outlined text-title-md text-[#0284c7]"
                  aria-hidden="true"
                >
                  waves
                </span>
                <h1 className="font-pixel text-headline-lg-mobile pixel-title-glow text-center whitespace-nowrap">
                  AI IMPOSTER
                </h1>
                <span
                  className="material-symbols-outlined text-title-md text-[#0284c7]"
                  aria-hidden="true"
                >
                  waves
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-gutter-xs">
                <span className="font-mono text-label-sm font-bold px-gutter-sm py-gutter-xs bg-[#0284c7] text-white border-2 border-ink rounded-full arcade-shadow-sm">
                  BEACHHACK&apos;27
                </span>
                <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-full arcade-shadow-sm">
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    groups
                  </span>
                  <span className="font-mono text-label-sm tabular-nums">
                    {gameState?.connectedPlayers ?? 0} ONLINE
                  </span>
                </div>
                {arena === 'test' && (
                  <span className="font-mono text-label-sm px-gutter-sm py-gutter-xs bg-blue-tint text-light-primary border-2 border-ink rounded-full arcade-shadow-sm">
                    TEST SANDBOX
                  </span>
                )}
              </div>
            </header>

            <section aria-label="Player setup">
              <form
                onSubmit={handleJoin}
                className="w-full p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md"
              >
                <div className="flex flex-col gap-gutter-xs">
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-label-lg text-light-on-surface">Your Name</span>
                    <input
                      id="codename-input"
                      type="text"
                      value={nameInput}
                      onChange={(e) => {
                        setNameInput(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Enter a unique name..."
                      maxLength={24}
                      autoFocus
                      className="w-full px-gutter-md py-gutter-sm bg-light-surface-bright text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-lg border-2 border-ink rounded-md arcade-shadow-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary focus:outline-none"
                    />
                    <span
                      className={`font-mono text-label-sm ${
                        !trimmedName
                          ? 'text-light-on-surface-variant'
                          : isNameTaken
                          ? 'text-light-error'
                          : 'text-success'
                      }`}
                    >
                      {!trimmedName
                        ? 'ENTER A UNIQUE AGENT NAME'
                        : isNameTaken
                        ? 'NAME TAKEN — PICK A UNIQUE NAME'
                        : 'NAME AVAILABLE — NO DUPLICATES ALLOWED'}
                    </span>
                  </label>
                </div>

                {/* Scrollable Pixel Heroes Strip */}
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-body text-label-lg text-light-on-surface">Pick Pixel Hero</span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant">SCROLL →</span>
                  </div>

                  <div className="hero-scroll flex items-stretch gap-gutter-sm overflow-x-auto pb-gutter-sm pt-gutter-xs">
                    {AVATARS.map((av, idx) => {
                      const active = selectedAvatar === av.id;
                      return (
                        <button
                          type="button"
                          key={av.id}
                          aria-pressed={active}
                          onClick={() => setSelectedAvatar(av.id)}
                          className={`shrink-0 w-24 p-gutter-sm bg-light-surface-bright border-2 border-ink rounded-lg flex flex-col items-center gap-gutter-xs cursor-pointer text-center transition ${
                            active
                              ? 'selected-arcade-border ring-2 ring-light-secondary-container'
                              : 'hover:bg-pink-tint'
                          }`}
                        >
                          <img
                            src={av.src}
                            alt={`${av.label} pixel sprite`}
                            className="hero-float w-14 h-14 object-contain"
                            style={{ animationDelay: `${(idx * 0.2).toFixed(2)}s` }}
                          />
                          <span className="font-body text-body-md text-light-on-surface truncate w-full">
                            {av.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {error && (
                  <div className="p-gutter-sm bg-light-error-container border-2 border-ink rounded-md flex items-center gap-gutter-xs text-light-on-error-container font-mono text-label-sm">
                    <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                      warning
                    </span>
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joining || !connected || isNameTaken}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md bg-light-primary text-light-on-primary border-2 border-ink rounded-md arcade-shadow font-body text-label-lg transition-transform duration-state-change ease-state-change hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    rocket_launch
                  </span>
                  <span>
                    {joining ? 'Joining Arena...' : connected ? 'Join the Mission' : 'Connecting...'}
                  </span>
                </button>
              </form>
            </section>
          </main>
        </div>
      </div>
    );
  }

  const phase = gameState?.phase || 'LOBBY';
  const activeQ = gameState?.activeQuestion;
  const currentRound = gameState?.currentRound || 1;
  const isFinale = currentRound === 4;
  const isSpectatingFinale = isFinale && !me.qualifiedForFinale;
  const mirrorImages = gameState?.settings?.mirrorImagesToPlayers;
  const finalistCount = gameState?.settings?.finalistCount || 5;

  const leaderboard = gameState?.leaderboard || [];
  const myLeaderboardEntry = leaderboard.find((p) => p.id === me.id);
  const myRank = myLeaderboardEntry?.rank || '—';
  const myDisplayScore = myLeaderboardEntry?.displayScore ?? me.score ?? 0;

  const qRound = activeQ?.round || currentRound;
  const roundTotal = gameState?.roundTotals?.[qRound] || 0;
  const roundDone = gameState?.roundCompleted?.[qRound] || 0;
  const qNumber = Math.min(roundTotal || 1, roundDone + (phase === 'QUESTION' ? 1 : 0));

  const heroBgStyle = {
    backgroundImage: `linear-gradient(rgba(224, 244, 255, 0.8), rgba(186, 230, 253, 0.78)), url("${getAvatarSrc(
      me.avatar
    )}")`,
  };

  const floatingHeading =
    phase === 'LOBBY'
      ? 'AI IMPOSTER'
      : phase === 'LEADERBOARD' || phase === 'QUALIFICATION'
      ? 'SCOREBOARD'
      : phase === 'FINALE_PODIUM'
      ? 'DONE!'
      : qRound === 4
      ? isSpectatingFinale
        ? 'ROUND 4'
        : 'FINALE'
      : `ROUND ${qRound}`;

  const choiceLabel = (choice) => {
    if (choice === 'AI') return 'AI IMPOSTER';
    if (choice === 'HUMAN') return 'HUMAN ART';
    return `IMAGE ${choice}`;
  };

  const finalists = leaderboard.filter((p) => p.qualifiedForFinale);

  return (
    <div
      className={`min-h-screen w-full flex flex-col items-center justify-center py-gutter-lg ${
        phase === 'LOBBY' || phase === 'FINALE_PODIUM' ? 'pixel-heart-bg' : 'pixel-char-bg'
      }`}
      style={phase === 'LOBBY' || phase === 'FINALE_PODIUM' ? undefined : heroBgStyle}
    >
      <main className="w-full max-w-md px-page-margin flex flex-col gap-gutter-md">
        {/* Top Floating Glassy Pixelated Heading (except Finale Podium which places it under Done Hero) */}
        {phase !== 'FINALE_PODIUM' && (
          <div className="flex justify-center">
            <div className="round-float glass-pixel-badge rounded-sm px-gutter-lg py-gutter-xs inline-flex items-center justify-center">
              <span className="font-pixel text-headline-lg-mobile pixel-title-glow tracking-wider whitespace-nowrap">
                {floatingHeading}
              </span>
            </div>
          </div>
        )}

        {/* Top Player & Status Bar */}
        {phase !== 'FINALE_PODIUM' && (
          <header className="flex items-center justify-between gap-gutter-sm">
            <div className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs bg-light-surface-bright border-2 border-ink rounded-full arcade-shadow-sm min-w-0">
              <AvatarBadge avatarId={me.avatar} size="xs" rounded="full" className="!border" />
              <span className="font-body text-label-lg text-light-on-surface truncate">{me.name}</span>
              <span
                className={`w-2 h-2 rounded-full border border-ink shrink-0 ${
                  connected ? 'bg-success' : 'bg-light-error'
                }`}
              />
            </div>

            <div className="flex items-center gap-gutter-xs shrink-0">
              {(phase === 'QUESTION' || phase === 'REVEAL') && activeQ ? (
                <>
                  <span className="font-mono text-label-sm px-gutter-sm py-gutter-xs bg-light-surface-bright text-light-primary border-2 border-ink rounded-full tabular-nums arcade-shadow-sm">
                    {isSpectatingFinale ? `#${myRank} • WATCHING` : `R${qRound} • Q${qNumber}/${roundTotal || '?'}`}
                  </span>
                  {phase === 'QUESTION' && (
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-label-sm px-gutter-sm py-gutter-xs border-2 border-ink rounded-full tabular-nums arcade-shadow-sm ${
                        !gameState.timerExpired && remainingSec <= 8
                          ? 'bg-light-error-container text-light-error animate-pulse'
                          : 'bg-pink-tint text-light-on-secondary-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        timer
                      </span>
                      <span>{gameState.timerExpired ? '0s' : `${remainingSec}s`}</span>
                    </span>
                  )}
                </>
              ) : (
                <span className="font-mono text-label-sm px-gutter-sm py-gutter-xs bg-blue-tint text-light-primary border-2 border-ink rounded-full tabular-nums arcade-shadow-sm">
                  #{myRank} • {myDisplayScore} PTS
                </span>
              )}
              {phase === 'LOBBY' && (
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  title="Switch / Create Another Account"
                  className="w-8 h-8 rounded-full bg-light-surface-bright border-2 border-ink arcade-shadow-sm flex items-center justify-center text-light-on-surface hover:bg-pink-tint transition"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    person_add
                  </span>
                </button>
              )}
            </div>
          </header>
        )}

        {error && (
          <div className="p-gutter-sm bg-light-error-container border-2 border-ink rounded-md flex items-center gap-gutter-xs text-light-on-error-container font-mono text-label-sm">
            <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
              warning
            </span>
            <span>{error}</span>
          </div>
        )}

        {/* LOBBY */}
        {phase === 'LOBBY' && (
          <section aria-live="polite">
            <article className="w-full p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col items-center text-center gap-gutter-md">
              <AvatarBadge avatarId={me.avatar} size="xl" rounded="md" className="arcade-shadow-sm" floating />

              <div className="flex flex-col items-center gap-gutter-xs">
                <span className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border border-ink rounded-full font-mono text-label-sm">
                  WAITING FOR HOST TO START
                </span>
                <h2 className="font-headline text-headline-lg-mobile text-light-on-surface uppercase">
                  {me.name} IS READY
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Watch the <strong className="text-light-primary">Big Screen</strong> for each visual challenge and
                  spot the AI Imposter across 4 rounds!
                </p>
              </div>

              <div className="inline-flex items-end gap-gutter-xs py-gutter-xs" aria-label="Waiting">
                <span className="dot-jump-1 w-2.5 h-2.5 bg-ink border border-light-surface-bright inline-block" />
                <span className="dot-jump-2 w-2.5 h-2.5 bg-ink border border-light-surface-bright inline-block" />
                <span className="dot-jump-3 w-2.5 h-2.5 bg-ink border border-light-surface-bright inline-block" />
              </div>

              <div className="grid grid-cols-2 gap-gutter-sm w-full text-left">
                <div className="p-gutter-sm bg-blue-tint border-2 border-ink rounded-md">
                  <div className="font-mono text-label-sm text-light-on-surface-variant">AGENTS ONLINE</div>
                  <div className="font-pixel text-title-md text-light-primary mt-1 tabular-nums">
                    {gameState?.connectedPlayers || 1}
                  </div>
                </div>
                <div className="p-gutter-sm bg-pink-tint border-2 border-ink rounded-md">
                  <div className="font-mono text-label-sm text-light-on-surface-variant">STATUS</div>
                  <div className="font-mono text-label-lg text-light-on-secondary-container mt-1 font-bold">
                    STANDBY
                  </div>
                </div>
              </div>
            </article>
          </section>
        )}

        {/* QUESTION PHASE */}
        {phase === 'QUESTION' && activeQ && (
          <section aria-labelledby="round-heading">
            {isSpectatingFinale ? (
              /* Round 4 Spectator Live Finale Scoreboard */
              <article className="w-full p-gutter-md bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <h1 id="round-heading" className="font-pixel text-body-md text-light-on-surface tracking-tight">
                    FINALE LIVE BOARD
                  </h1>
                  <span className="shrink-0 font-mono text-label-sm px-gutter-sm py-0.5 bg-blue-tint text-light-primary border border-ink rounded-full tabular-nums">
                    LIVE • 30s BLITZ
                  </span>
                </div>

                <div className="p-gutter-sm bg-pink-tint border-2 border-ink rounded-md flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-xs min-w-0">
                    <span className="material-symbols-outlined text-title-md text-light-on-secondary-container shrink-0" aria-hidden="true">
                      visibility
                    </span>
                    <span className="font-body text-label-lg text-light-on-secondary-container truncate">
                      Top {finalistCount} battling for 1st &amp; 2nd!
                    </span>
                  </div>
                  <span className="font-mono text-label-sm text-light-on-secondary-container shrink-0">
                    SPECTATOR
                  </span>
                </div>

                <LeaderboardView
                  players={finalists.length ? finalists : leaderboard.slice(0, finalistCount)}
                  cutoffCount={2}
                  cutoffLabel="TOP 2 WIN PODIUM"
                  compact
                />
              </article>
            ) : (
              /* Active Player Question Card */
              <article className="w-full p-gutter-sm bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm px-gutter-xs pt-gutter-xs">
                  <h1 id="round-heading" className="font-pixel text-body-md text-light-on-surface tracking-tight">
                    SPOT THE IMPOSTER
                  </h1>
                  <span className="shrink-0 font-mono text-label-sm px-gutter-sm py-0.5 bg-pink-tint text-light-on-secondary-container border border-ink rounded-full">
                    {myAnswer ? 'LOCKED' : gameState.timerExpired ? 'TIME UP' : isFinale ? '30s BLITZ' : 'PICK ONE'}
                  </span>
                </div>

                <p className="px-gutter-xs font-body text-body-md text-light-on-surface-variant">
                  {activeQ.prompt}
                </p>

                {myAnswer ? (
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="p-gutter-md bg-blue-tint border-2 border-ink rounded-md flex flex-col items-center text-center gap-gutter-xs">
                      <div className="flex items-center gap-gutter-xs text-light-primary">
                        <span
                          className="material-symbols-outlined text-title-lg"
                          style={{ fontVariationSettings: "'FILL' 1" }}
                          aria-hidden="true"
                        >
                          check_circle
                        </span>
                        <span className="font-pixel text-body-md">
                          LOCKED IN: {choiceLabel(myAnswer.choice)}
                        </span>
                      </div>
                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                        RESPONSE TIME: {(myAnswer.responseTimeMs / 1000).toFixed(2)}s
                      </span>
                    </div>

                    {/* Jumping Dots Waiting Box */}
                    <div className="p-gutter-md bg-pink-tint border-2 border-ink rounded-md flex flex-col items-center text-center gap-gutter-sm">
                      <div className="inline-flex items-end gap-gutter-xs">
                        <span className="font-pixel text-title-md text-light-on-secondary-container">
                          {isFinale ? 'RESULTS' : 'WAITING'}
                        </span>
                        <span className="dot-jump-1 w-2 h-2 bg-ink inline-block" />
                        <span className="dot-jump-2 w-2 h-2 bg-ink inline-block" />
                        <span className="dot-jump-3 w-2 h-2 bg-ink inline-block" />
                      </div>
                      <span className="font-mono text-label-sm text-light-on-secondary-container">
                        WATCH THE BIG SCREEN FOR HOST REVEAL
                      </span>
                    </div>
                  </div>
                ) : gameState.timerExpired ? (
                  <div className="p-gutter-lg bg-pink-tint border-2 border-ink rounded-md flex flex-col items-center text-center gap-gutter-xs">
                    <span className="material-symbols-outlined text-display-lg-mobile text-light-error" aria-hidden="true">
                      timer_off
                    </span>
                    <h2 className="font-pixel text-title-md text-light-on-surface">TIME&apos;S UP!</h2>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Submissions are locked. Watch the Big Screen for the reveal!
                    </p>
                  </div>
                ) : (
                  <>
                    {!mirrorImages && (
                      <div className="p-gutter-sm bg-blue-tint border-2 border-ink rounded-md flex items-center justify-center gap-gutter-xs text-center">
                        <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                          tv
                        </span>
                        <span className="font-mono text-label-sm text-light-primary">
                          WATCH THE BIG SCREEN &amp; TAP YOUR ANSWER
                        </span>
                      </div>
                    )}

                    {/* Binary Challenge (Round 1 & Round 4 Finale) */}
                    {activeQ.type === 'binary' ? (
                      <div className="flex flex-col gap-gutter-sm">
                        {mirrorImages && activeQ.imageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              openZoom(assetUrl(activeQ.imageUrl), `ROUND ${qRound} MYSTERY ARTWORK`)
                            }
                            aria-label="Tap to enlarge artwork"
                            className="relative w-full aspect-square rounded-md border-2 border-ink overflow-hidden bg-light-surface-container cursor-zoom-in block p-0 group"
                          >
                            <img
                              src={assetUrl(activeQ.imageUrl)}
                              alt="Mystery artwork"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-2 right-2 px-2 py-1 rounded-full bg-light-surface-bright/95 border border-ink font-mono text-[11px] text-ink inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                zoom_in
                              </span>
                              TAP TO ZOOM
                            </span>
                          </button>
                        )}

                        <div className="grid grid-cols-2 gap-gutter-sm items-stretch">
                          <button
                            type="button"
                            onClick={() => handleAnswer('AI')}
                            disabled={submitting}
                            className="p-gutter-md bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow-sm flex flex-col items-center justify-center gap-gutter-xs cursor-pointer transition-transform duration-state-change ease-state-change hover:bg-pink-tint hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 text-center"
                          >
                            <div className="w-11 h-11 rounded-md border-2 border-ink bg-pink-tint flex items-center justify-center">
                              <span className="material-symbols-outlined text-title-lg text-light-on-secondary-container" aria-hidden="true">
                                smart_toy
                              </span>
                            </div>
                            <span className="font-body text-label-lg text-light-on-surface">
                              AI Generated
                            </span>
                            <span className="font-mono text-[11px] text-light-on-surface-variant">
                              AI IMPOSTER
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAnswer('HUMAN')}
                            disabled={submitting}
                            className="p-gutter-md bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow-sm flex flex-col items-center justify-center gap-gutter-xs cursor-pointer transition-transform duration-state-change ease-state-change hover:bg-blue-tint hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 text-center"
                          >
                            <div className="w-11 h-11 rounded-md border-2 border-ink bg-blue-tint flex items-center justify-center">
                              <span className="material-symbols-outlined text-title-lg text-light-primary" aria-hidden="true">
                                palette
                              </span>
                            </div>
                            <span className="font-body text-label-lg text-light-on-surface">
                              Human Art
                            </span>
                            <span className="font-mono text-[11px] text-light-on-surface-variant">
                              REAL ART
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Multi-Pic Challenge (Round 2: 2 stacked, Round 3: 2x2 grid) */
                      <div
                        className={`grid gap-gutter-sm items-stretch ${
                          activeQ.options.length === 2 ? 'grid-cols-1' : 'grid-cols-2'
                        }`}
                      >
                        {activeQ.options.map((opt) => (
                          <button
                            type="button"
                            key={opt.slot}
                            onClick={() => handleAnswer(opt.slot)}
                            disabled={submitting}
                            className="p-gutter-xs bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow-sm flex flex-col gap-gutter-xs cursor-pointer transition-transform duration-state-change ease-state-change hover:bg-pink-tint hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 text-left"
                          >
                            {mirrorImages && opt.url && (
                              <div
                                className={`relative w-full rounded-sm border-2 border-ink overflow-hidden bg-light-surface-container ${
                                  activeQ.options.length === 2 ? 'aspect-[16/10]' : 'aspect-square'
                                }`}
                              >
                                <img
                                  src={assetUrl(opt.url)}
                                  alt={`Option ${opt.slot} artwork`}
                                  className="w-full h-full object-cover"
                                />
                                <span
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`Zoom Image ${opt.slot}`}
                                  onClick={(e) =>
                                    openZoom(assetUrl(opt.url), `ROUND ${qRound} — IMAGE ${opt.slot}`, e)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter')
                                      openZoom(assetUrl(opt.url), `ROUND ${qRound} — IMAGE ${opt.slot}`, e);
                                  }}
                                  className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-light-surface-bright/95 border border-ink flex items-center justify-center text-ink"
                                >
                                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                    zoom_in
                                  </span>
                                </span>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-gutter-xs px-gutter-xs py-gutter-xs">
                              <div className="inline-flex items-center gap-gutter-xs">
                                <span className="w-7 h-7 rounded-sm border-2 border-ink bg-pink-tint inline-flex items-center justify-center font-pixel text-label-sm text-light-on-secondary-container shrink-0">
                                  {opt.slot}
                                </span>
                                <span className="font-body text-label-lg text-light-on-surface">
                                  Image {opt.slot}
                                </span>
                              </div>
                              {activeQ.options.length === 2 && (
                                <span className="font-mono text-label-sm text-light-on-surface-variant">
                                  TAP TO PICK
                                </span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </article>
            )}
          </section>
        )}

        {/* REVEAL PHASE */}
        {phase === 'REVEAL' && activeQ && (
          <section className="flex flex-col gap-gutter-md">
            <article className="w-full p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col items-center text-center gap-gutter-md">
              {isSpectatingFinale ? (
                <>
                  <div className="w-16 h-16 rounded-md border-2 border-ink bg-blue-tint flex items-center justify-center">
                    <span className="material-symbols-outlined text-display-lg-mobile text-light-primary" aria-hidden="true">
                      visibility
                    </span>
                  </div>
                  <h2 className="font-pixel text-title-md text-light-on-surface">ANSWER REVEALED!</h2>
                </>
              ) : myAnswer?.isCorrect ? (
                <>
                  <div className="w-16 h-16 rounded-md border-2 border-ink bg-blue-tint flex items-center justify-center">
                    <span
                      className="material-symbols-outlined text-display-lg-mobile text-success"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                      aria-hidden="true"
                    >
                      check_circle
                    </span>
                  </div>
                  <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-blue-tint text-success border border-ink rounded-full font-bold">
                    IMPOSTER SPOTTED!
                  </span>
                  <h2 className="font-pixel text-headline-lg-mobile text-light-primary">
                    +{myAnswer.pointsAwarded} PTS
                  </h2>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 rounded-md border-2 border-ink bg-pink-tint flex items-center justify-center">
                    <span
                      className="material-symbols-outlined text-display-lg-mobile text-light-error"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                      aria-hidden="true"
                    >
                      cancel
                    </span>
                  </div>
                  <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-pink-tint text-light-error border border-ink rounded-full font-bold">
                    {myAnswer ? 'FOOLED BY THE IMPOSTER!' : 'NO ANSWER SUBMITTED'}
                  </span>
                  <h2 className="font-pixel text-title-lg text-light-on-surface">+0 PTS</h2>
                </>
              )}

              <div className="w-full p-gutter-sm bg-light-surface-container border-2 border-ink rounded-md flex flex-col gap-gutter-xs">
                <div className="font-mono text-label-sm text-light-on-surface">
                  CORRECT ANSWER:{' '}
                  <strong className="text-light-primary">{choiceLabel(activeQ.correctSlot)}</strong>
                </div>
                {activeQ.explanation && (
                  <p className="font-body text-body-md text-light-on-surface-variant">{activeQ.explanation}</p>
                )}
              </div>

              {gameState?.roundAutoRun && gameState?.roundAutoNextAt && (
                <div className="w-full px-gutter-md py-gutter-xs bg-blue-tint border-2 border-ink rounded-md font-mono text-label-sm text-light-primary">
                  {gameState.roundAutoFinishPhase === 'FINALE_PODIUM'
                    ? 'FINALE COMPLETE — LOADING PODIUM...'
                    : gameState.roundAutoFinishPhase === 'LEADERBOARD'
                    ? `ROUND ${qRound} COMPLETE — LOADING SCOREBOARD...`
                    : 'NEXT QUESTION STARTING AUTOMATICALLY...'}
                </div>
              )}

              <div className="grid grid-cols-2 gap-gutter-sm w-full">
                <div className="p-gutter-sm bg-pink-tint border-2 border-ink rounded-md">
                  <div className="font-mono text-label-sm text-light-on-surface-variant">STANDING</div>
                  <div className="font-pixel text-title-md text-light-on-secondary-container mt-1">
                    #{myRank}
                  </div>
                </div>
                <div className="p-gutter-sm bg-blue-tint border-2 border-ink rounded-md">
                  <div className="font-mono text-label-sm text-light-on-surface-variant">TOTAL SCORE</div>
                  <div className="font-pixel text-title-md text-light-primary mt-1 tabular-nums">
                    {myDisplayScore}
                  </div>
                </div>
              </div>
            </article>
          </section>
        )}

        {/* LEADERBOARD PHASE */}
        {phase === 'LEADERBOARD' && (
          <section aria-labelledby="lb-heading">
            <article className="w-full p-gutter-md bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h1 id="lb-heading" className="font-pixel text-body-md text-light-on-surface">
                  LIVE STANDINGS
                </h1>
                <span className="font-mono text-label-sm px-gutter-sm py-0.5 bg-pink-tint text-light-on-secondary-container border border-ink rounded-full">
                  TOP {finalistCount} CUT
                </span>
              </div>

              <LeaderboardView
                players={leaderboard}
                cutoffCount={finalistCount}
                highlightPlayerId={me.id}
                compact
              />
            </article>
          </section>
        )}

        {/* QUALIFICATION PHASE (TOP 4 / 5) */}
        {phase === 'QUALIFICATION' && (
          <section aria-labelledby="scoreboard-heading">
            <article className="w-full p-gutter-md bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h1 id="scoreboard-heading" className="font-pixel text-body-md text-light-on-surface tracking-tight">
                  TOP {finalistCount} QUALIFY
                </h1>
                <span className="shrink-0 font-mono text-label-sm px-gutter-sm py-0.5 bg-pink-tint text-light-on-secondary-container border border-ink rounded-full">
                  FINALE CUTOFF
                </span>
              </div>

              {/* Eligibility Banner */}
              <div
                className={`p-gutter-sm border-2 border-ink rounded-md flex items-center justify-between gap-gutter-sm ${
                  me.qualifiedForFinale ? 'bg-blue-tint text-light-primary' : 'bg-pink-tint text-light-on-secondary-container'
                }`}
              >
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <span
                    className="material-symbols-outlined text-title-md shrink-0"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                    aria-hidden="true"
                  >
                    {me.qualifiedForFinale ? 'verified' : 'visibility'}
                  </span>
                  <span className="font-body text-label-lg truncate">
                    {me.qualifiedForFinale
                      ? 'You Qualified for the Finale!'
                      : `Finished #${myRank} — Watch Finale!`}
                  </span>
                </div>
                <span className="font-mono text-label-sm shrink-0">TOP {finalistCount}</span>
              </div>

              <LeaderboardView
                players={leaderboard}
                cutoffCount={finalistCount}
                cutoffLabel="CUTOFF LINE"
                highlightPlayerId={me.id}
                showQualificationBadges
                compact
              />

              <div className="p-gutter-sm bg-pink-tint border-2 border-ink rounded-md flex items-center justify-center gap-gutter-xs text-center">
                <span className="material-symbols-outlined text-title-md text-light-on-secondary-container shrink-0" aria-hidden="true">
                  hourglass_top
                </span>
                <span className="font-mono text-label-sm text-light-on-secondary-container">
                  WAITING FOR ADMIN TO START 30s FINALE
                </span>
              </div>
            </article>
          </section>
        )}

        {/* FINALE PODIUM (SESSION COMPLETE DONE!) */}
        {phase === 'FINALE_PODIUM' && (
          <section aria-label="Session summary" className="flex flex-col items-center gap-gutter-md">
            <div className="round-float mix-blend-multiply flex items-center justify-center">
              <img
                src={DONE_HERO_IMG}
                alt="Pixel hero winking and giving a big thumbs up"
                className="w-48 h-48 object-contain"
              />
            </div>

            <div className="round-float glass-pixel-badge rounded-sm px-gutter-xl py-gutter-sm inline-flex items-center justify-center">
              <h1 className="font-pixel text-headline-lg-mobile pixel-title-glow tracking-wider whitespace-nowrap">
                DONE!
              </h1>
            </div>

            <article className="w-full p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col items-center text-center gap-gutter-md">
              <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs bg-pink-tint border-2 border-ink rounded-full">
                <span className="font-pixel text-label-sm text-light-on-secondary-container">
                  SESSION COMPLETE
                </span>
              </div>

              <p className="font-body text-body-lg text-light-on-surface">
                Thanks for playing AI Imposter! Look up at the Big Screen for the final Winners Podium.
              </p>

              <div className="w-full p-gutter-sm bg-blue-tint border-2 border-ink rounded-md flex items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-xs min-w-0">
                  <AvatarBadge avatarId={me.avatar} size="xs" />
                  <span className="font-body text-label-lg text-light-primary truncate">{me.name}</span>
                </div>
                <span className="font-mono text-label-sm text-light-primary tabular-nums shrink-0">
                  #{myRank} • {myDisplayScore} PTS
                </span>
              </div>
            </article>

            <div className="w-full">
              <PodiumView finalists={leaderboard} compact />
            </div>
          </section>
        )}
      </main>

      <ImageLightbox
        open={lightbox.open}
        src={lightbox.src}
        caption={lightbox.caption}
        onClose={() => setLightbox({ open: false, src: '', caption: '' })}
      />
    </div>
  );
}
