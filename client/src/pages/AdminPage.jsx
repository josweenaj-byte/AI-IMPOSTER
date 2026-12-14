import React, { useEffect, useRef, useState } from 'react';
import { socket, useServerCountdown } from '../socket';
import { apiUrl, assetUrl } from '../config';
import { ARENA_CODES, ROUTES } from '../routes';
import { CountdownRing } from '../components/CountdownRing';
import { LeaderboardView } from '../components/LeaderboardView';

const ADMIN_CREDS_KEY = 'aiimposter_admin_creds';

function loadSavedCreds() {
  try {
    const raw = sessionStorage.getItem(ADMIN_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.username && parsed?.password) return parsed;
  } catch {
    // ignore invalid stored payload
  }
  return null;
}

export default function AdminPage() {
  const [creds, setCreds] = useState(() => loadSavedCreds());
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authed, setAuthed] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [connected, setConnected] = useState(socket.connected);
  const [authError, setAuthError] = useState('');
  const [arena, setArena] = useState('live'); // 'live' | 'test'
  const arenaRef = useRef(arena);
  const [adminState, setAdminState] = useState(null);
  const [netInfo, setNetInfo] = useState(null);
  const [tab, setTab] = useState('live'); // live | questions | settings
  const [selectedRound, setSelectedRound] = useState(1);
  const [toast, setToast] = useState('');

  // Question Builder State
  const [qRound, setQRound] = useState(1);
  const [qTitle, setQTitle] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qExplanation, setQExplanation] = useState('');
  const [qCorrectBinary, setQCorrectBinary] = useState('AI');
  const [qBinaryUrl, setQBinaryUrl] = useState('');
  const [qSlots, setQSlots] = useState([
    { url: '', isAi: true },
    { url: '', isAi: false },
    { url: '', isAi: false },
    { url: '', isAi: false },
  ]);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [savingQ, setSavingQ] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const adminHeaders = (extra = {}) => ({
    'x-admin-user': creds?.username || '',
    'x-admin-pin': creds?.password || '',
    'x-arena': arena,
    ...extra,
  });

  useEffect(() => {
    arenaRef.current = arena;
  }, [arena]);

  const refreshNetInfo = () => {
    const originQuery =
      typeof window !== 'undefined' ? `?origin=${encodeURIComponent(window.location.origin)}` : '';
    fetch(apiUrl(`/api/network-info${originQuery}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.live && data?.test) setNetInfo(data);
      })
      .catch(() => {});
  };

  useEffect(() => {
    const onAdminState = (s) => setAdminState(s);
    const onDisconnect = () => setConnected(false);
    const onConnect = () => {
      setConnected(true);
      refreshNetInfo();
      const saved = loadSavedCreds();
      if (saved) {
        socket.emit(
          'admin:auth',
          { username: saved.username, password: saved.password, arena: arenaRef.current },
          (res) => {
            if (res?.ok) {
              setAuthed(true);
            } else {
              sessionStorage.removeItem(ADMIN_CREDS_KEY);
              setCreds(null);
              setAuthed(false);
            }
          }
        );
      }
    };
    socket.on('admin:state', onAdminState);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    if (socket.connected) {
      onConnect();
    } else {
      refreshNetInfo();
    }

    return () => {
      socket.off('admin:state', onAdminState);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [creds]);

  useEffect(() => {
    if (authed && socket.connected) {
      socket.emit('admin:select_arena', { arena }, (res) => {
        if (!res?.ok) {
          showToast(`Could not switch to ${arena} arena`);
        }
      });
    }
  }, [arena, authed]);

  const { remainingSec } = useServerCountdown(
    adminState?.questionEndsAt,
    adminState?.serverTime,
    adminState?.timerExpired
  );

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    const username = usernameInput.trim();
    const password = passwordInput;
    if (!username || !password) {
      setAuthError('Enter both username and password');
      return;
    }

    setSigningIn(true);
    try {
      if (socket.connected) {
        socket.emit('admin:auth', { username, password, arena: arenaRef.current }, (res) => {
          setSigningIn(false);
          if (res?.ok) {
            const nextCreds = { username, password };
            sessionStorage.setItem(ADMIN_CREDS_KEY, JSON.stringify(nextCreds));
            setCreds(nextCreds);
            setPasswordInput('');
            setAuthed(true);
          } else {
            setAuthError(res?.error || 'Invalid username or password');
          }
        });
        return;
      }

      const verifyRes = await fetch(apiUrl('/api/admin/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const verifyData = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok || !verifyData?.ok) {
        setAuthError(verifyData?.error || 'Game server is waking up — wait a few seconds and retry.');
        setSigningIn(false);
        return;
      }

      const nextCreds = { username, password };
      sessionStorage.setItem(ADMIN_CREDS_KEY, JSON.stringify(nextCreds));
      setCreds(nextCreds);
      setPasswordInput('');
      setAuthed(true);
      setSigningIn(false);
      if (!socket.connected) socket.connect();
    } catch {
      setAuthError('Cannot reach game server yet (Render may be waking up). Please retry in a few seconds.');
      setSigningIn(false);
    }
  };

  const handleSignOut = () => {
    sessionStorage.removeItem(ADMIN_CREDS_KEY);
    setCreds(null);
    setAuthed(false);
    setAdminState(null);
    setUsernameInput('');
    setPasswordInput('');
    socket.disconnect();
    socket.connect();
  };

  const handleSyncLiveToTest = async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/sync-questions-to-test'), {
        method: 'POST',
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      showToast(`Synced ${data.count} questions from Live Arena into Test Sandbox!`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const emitAdmin = (event, payload = {}, successMsg = '') => {
    if (!socket.connected) {
      showToast('Reconnecting to game server — please wait and try again.');
      return;
    }
    socket.emit(event, { ...payload, arena }, (res) => {
      if (!res?.ok) {
        showToast(`Error: ${res?.error || 'Action failed'}`);
      } else if (successMsg) {
        showToast(successMsg);
      }
    });
  };

  const uploadSingleImage = async (file) => {
    const fd = new FormData();
    fd.append('images', file);
    const res = await fetch(apiUrl('/api/admin/upload'), {
      method: 'POST',
      headers: adminHeaders(),
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data.files[0].url;
  };

  const handleBinaryUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingSlot('binary');
      const url = await uploadSingleImage(file);
      setQBinaryUrl(url);
      showToast('Image uploaded (filename anonymized)');
    } catch (err) {
      showToast(err.message);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleMultiSlotUpload = async (idx, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingSlot(idx);
      const url = await uploadSingleImage(file);
      setQSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, url } : s)));
      showToast(`Slot ${idx + 1} uploaded`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleCreateQuestion = async (e) => {
    e.preventDefault();
    setSavingQ(true);
    try {
      const isBinary = qRound === 1 || qRound === 4;
      const neededSlots = qRound === 2 ? 2 : 4;
      const body = isBinary
        ? {
            round: qRound,
            title: qTitle || `Round ${qRound} Challenge`,
            prompt:
              qPrompt ||
              (qRound === 4
                ? 'FINALE BLITZ (30s): AI Imposter or Human Art?'
                : 'Is this artwork AI-Generated or Human-Made?'),
            imageUrl: qBinaryUrl,
            correctAnswer: qCorrectBinary,
            explanation: qExplanation,
          }
        : {
            round: qRound,
            title: qTitle || `Round ${qRound} ${neededSlots}-Pic`,
            prompt:
              qPrompt ||
              (qRound === 2
                ? 'One image is real human art, one is an AI Imposter. Spot the AI!'
                : 'Three are genuine human art. One is the AI IMPOSTER. Find it!'),
            images: qSlots.slice(0, neededSlots),
            explanation: qExplanation,
          };

      const res = await fetch(apiUrl('/api/admin/questions'), {
        method: 'POST',
        headers: adminHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save question');

      setQTitle('');
      setQPrompt('');
      setQExplanation('');
      setQBinaryUrl('');
      setQSlots([
        { url: '', isAi: true },
        { url: '', isAi: false },
        { url: '', isAi: false },
        { url: '', isAi: false },
      ]);
      showToast(`Added question to Round ${qRound}!`);
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingQ(false);
    }
  };

  const handleDeleteQuestion = async (id) => {
    const res = await fetch(apiUrl(`/api/admin/questions/${id}`), {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    if (res.ok) showToast('Question deleted');
  };

  const handleShuffleRound = async (round) => {
    const res = await fetch(apiUrl(`/api/admin/questions/shuffle/${round}`), {
      method: 'POST',
      headers: adminHeaders(),
    });
    if (res.ok) showToast(`Round ${round} questions & slots shuffled!`);
  };

  // --- Admin Login Gate ---
  if (!authed) {
    return (
      <div className="min-h-screen w-full pixel-heart-bg flex items-center justify-center p-gutter-lg">
        <div className="w-full max-w-sm flex flex-col items-center gap-gutter-md">
          <div className="round-float glass-pixel-badge rounded-sm px-gutter-lg py-gutter-xs flex items-center gap-2">
            <span className="font-pixel text-title-md pixel-title-glow">ADMIN CONSOLE</span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 bg-[#0284c7] text-white border border-ink rounded-full">
              BEACHHACK&apos;27
            </span>
          </div>

          <div className="w-full p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
            <div className="text-center flex flex-col items-center gap-gutter-xs">
              <div className="w-12 h-12 rounded-md bg-pink-tint border-2 border-ink flex items-center justify-center text-light-on-secondary-container">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  lock
                </span>
              </div>
              <h1 className="font-pixel text-body-md text-light-on-surface mt-1">HOST SIGN IN</h1>
              <p className="font-mono text-label-sm text-light-on-surface-variant">
                AUTHORIZED EVENT HOST CREDENTIALS REQUIRED
              </p>
              <div
                className={`mt-1 inline-flex items-center gap-1.5 px-gutter-sm py-0.5 rounded-full border border-ink font-mono text-[11px] ${
                  connected ? 'bg-pink-tint text-success' : 'bg-blue-tint text-light-primary'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${connected ? 'bg-success' : 'bg-light-primary animate-pulse'}`} />
                <span>{connected ? 'GAME SERVER ONLINE' : 'CONNECTING TO GAME SERVER...'}</span>
              </div>
            </div>

            <form onSubmit={handleLogin} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-mono text-label-sm text-light-on-surface-variant">USERNAME</span>
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Enter host username..."
                  autoComplete="username"
                  autoFocus
                  className="w-full px-gutter-md py-gutter-sm bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-md arcade-shadow-sm font-body text-body-lg focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-mono text-label-sm text-light-on-surface-variant">PASSWORD</span>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter host password..."
                  autoComplete="current-password"
                  className="w-full px-gutter-md py-gutter-sm bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-md arcade-shadow-sm font-body text-body-lg focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary"
                />
              </label>

              {authError && <p className="font-mono text-label-sm text-light-error">{authError}</p>}
              <button
                type="submit"
                disabled={signingIn}
                className="w-full mt-1 px-gutter-lg py-gutter-sm bg-light-primary text-light-on-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer transition-transform duration-state-change hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-60"
              >
                {signingIn ? 'Signing In...' : 'Sign In to Console'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (!adminState) {
    return (
      <div className="min-h-screen w-full pixel-heart-bg flex items-center justify-center p-gutter-xl">
        <div className="round-float glass-pixel-badge rounded-sm px-gutter-xl py-gutter-md">
          <span className="font-pixel text-title-md pixel-title-glow">LOADING ADMIN STATE...</span>
        </div>
      </div>
    );
  }

  const {
    phase,
    currentRound,
    activeQuestion,
    leaderboard,
    questions,
    completedQuestionIds,
    settings,
    adminLiveStats,
  } = adminState;

  const roundQuestions = (questions || []).filter((q) => Number(q.round) === selectedRound);
  const completedSet = new Set(completedQuestionIds || []);
  const finalistCount = settings.finalistCount || 5;

  const activePreviewUrl = activeQuestion
    ? activeQuestion.type === 'binary'
      ? activeQuestion.imageUrl
      : activeQuestion.options?.[0]?.url
    : null;

  return (
    <div className="min-h-screen w-full pixel-heart-bg py-gutter-lg">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-gutter-md py-gutter-sm bg-light-surface-bright border-2 border-ink rounded-md arcade-shadow font-mono text-label-sm text-light-primary">
          {toast}
        </div>
      )}

      <main className="w-full max-w-[1280px] mx-auto px-gutter-xl flex flex-col gap-gutter-lg">
        {/* Top Admin Header */}
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div className="round-float glass-pixel-badge rounded-sm px-gutter-md py-gutter-xs inline-flex items-center justify-center gap-2">
              <span className="font-pixel text-title-md pixel-title-glow whitespace-nowrap">
                ADMIN CONSOLE
              </span>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 bg-[#0284c7] text-white border border-ink rounded-full">
                BEACHHACK&apos;27
              </span>
            </div>
            <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-light-surface-bright text-light-primary border-2 border-ink rounded-full arcade-shadow-sm tabular-nums">
              {adminState.connectedPlayers} / {adminState.totalPlayers} PLAYERS JOINED
            </span>
            <span
              className={`font-mono text-label-sm px-gutter-sm py-gutter-xs border-2 border-ink rounded-full arcade-shadow-sm inline-flex items-center gap-1.5 ${
                connected ? 'bg-light-surface-bright text-success' : 'bg-light-error-container text-light-on-error-container'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${connected ? 'bg-success' : 'bg-light-error animate-pulse'}`} />
              {connected ? 'SERVER ONLINE' : 'RECONNECTING...'}
            </span>
            <span className="font-mono text-label-sm px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-full arcade-shadow-sm">
              PHASE: {phase}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {/* Arena Room Switcher */}
            <div className="inline-flex rounded-md bg-light-surface-bright border-2 border-ink p-1 arcade-shadow-sm gap-1">
              {[
                { id: 'live', label: 'Live Arena (30P)', icon: 'public' },
                { id: 'test', label: 'Test Sandbox', icon: 'science' },
              ].map(({ id, label, icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setArena(id)}
                  className={`inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded-sm font-mono text-label-sm transition ${
                    arena === id
                      ? id === 'test'
                        ? 'bg-pink-tint text-light-on-secondary-container border border-ink font-bold'
                        : 'bg-light-primary text-light-on-primary border border-ink font-bold'
                      : 'text-light-on-surface hover:bg-blue-tint'
                  }`}
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    {icon}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Console Tabs */}
            <div className="inline-flex rounded-md bg-light-surface-bright border-2 border-ink p-1 arcade-shadow-sm gap-1">
              {[
                { id: 'live', label: 'Live Control', icon: 'play_circle' },
                { id: 'questions', label: 'Questions & Pics', icon: 'collections' },
                { id: 'settings', label: 'Settings', icon: 'tune' },
              ].map(({ id, label, icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded-sm font-body text-label-lg transition ${
                    tab === id
                      ? 'bg-light-primary text-light-on-primary border border-ink'
                      : 'text-light-on-surface hover:bg-pink-tint'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {icon}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <a
              href={arena === 'test' ? ROUTES.BIG_SCREEN_TEST : ROUTES.BIG_SCREEN_LIVE}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg transition-transform duration-state-change hover:bg-pink-tint hover:-translate-y-0.5"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                cast
              </span>
              Open {arena === 'test' ? 'Test' : 'Live'} Screen
            </a>

            <a
              href={arena === 'test' ? ROUTES.JOIN_TEST : ROUTES.JOIN_LIVE}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm bg-blue-tint text-light-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg transition-transform duration-state-change hover:-translate-y-0.5"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                smartphone
              </span>
              {arena === 'test' ? 'Test Player' : 'Live Player'}
            </a>

            <button
              type="button"
              onClick={() => window.open(`${ROUTES.JOIN_TEST}?slot=test_${Date.now()}`, '_blank', 'noopener')}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg transition-transform duration-state-change hover:-translate-y-0.5"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                person_add
              </span>
              + Test Player
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm bg-light-error-container text-light-on-error-container border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg transition-transform duration-state-change hover:-translate-y-0.5"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                logout
              </span>
              Sign Out
            </button>
          </div>
        </header>

        {/* Dual Arena Join QR & Access Codes Bar */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {[
            {
              key: 'live',
              title: '30-PARTICIPANT LIVE ARENA',
              badge: arena === 'live' ? 'ACTIVE CONTROL' : 'LIVE ROOM',
              info: netInfo?.live,
              fallbackRoute: ROUTES.JOIN_LIVE,
              screenRoute: ROUTES.BIG_SCREEN_LIVE,
              code: ARENA_CODES.live,
              cardBg: arena === 'live' ? 'bg-blue-tint' : 'bg-light-surface-bright',
            },
            {
              key: 'test',
              title: 'ISOLATED TEST SANDBOX',
              badge: arena === 'test' ? 'ACTIVE CONTROL' : 'SAFE TEST ROOM',
              info: netInfo?.test,
              fallbackRoute: ROUTES.JOIN_TEST,
              screenRoute: ROUTES.BIG_SCREEN_TEST,
              code: ARENA_CODES.test,
              cardBg: arena === 'test' ? 'bg-pink-tint' : 'bg-light-surface-bright',
            },
          ].map((card) => {
            const joinUrl =
              card.info?.joinUrl ||
              (typeof window !== 'undefined' ? `${window.location.origin}${card.fallbackRoute}` : card.fallbackRoute);
            return (
              <div
                key={card.key}
                className={`p-gutter-md ${card.cardBg} border-2 border-ink rounded-lg arcade-shadow-sm flex items-center gap-gutter-md`}
              >
                {card.info?.qrDataUrl && (
                  <img
                    src={card.info.qrDataUrl}
                    alt={`${card.title} QR`}
                    className="w-24 h-24 rounded-md border-2 border-ink bg-light-surface-bright p-1 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-pixel text-label-sm text-light-on-surface">{card.title}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-light-surface-bright border border-ink font-bold text-ink">
                      CODE: {card.info?.code || card.code}
                    </span>
                  </div>
                  <div className="font-mono text-label-sm text-light-on-surface-variant break-all">{joinUrl}</div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <button
                      type="button"
                      onClick={() => setArena(card.key)}
                      className="px-2 py-0.5 rounded-sm bg-light-surface-bright border border-ink font-mono text-[11px] text-light-primary hover:bg-light-primary hover:text-light-on-primary transition"
                    >
                      {arena === card.key ? 'Controlling Now' : 'Switch Control Here'}
                    </button>
                    <a
                      href={card.screenRoute}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded-sm bg-light-surface-bright border border-ink font-mono text-[11px] text-ink hover:underline"
                    >
                      Screen
                    </a>
                    {card.key === 'test' && (
                      <button
                        type="button"
                        onClick={handleSyncLiveToTest}
                        className="px-2 py-0.5 rounded-sm bg-light-surface-bright border border-ink font-mono text-[11px] text-light-on-secondary-container hover:bg-light-primary hover:text-light-on-primary transition"
                      >
                        Sync Live Qs &rarr; Test
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Round Stage Switcher & Quick Controls */}
        <nav aria-label="Game round stages" className="flex flex-wrap items-center gap-gutter-sm">
          {[1, 2, 3].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setTab('live');
                setSelectedRound(r);
              }}
              className={`px-gutter-md py-gutter-xs border-2 border-ink rounded-full arcade-shadow-sm font-mono text-label-sm cursor-pointer transition ${
                selectedRound === r && currentRound === r
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-bright text-light-on-surface hover:bg-pink-tint'
              }`}
            >
              ROUND {r} ({adminState.roundCompleted[r]}/{adminState.roundTotals[r]})
            </button>
          ))}

          <button
            type="button"
            onClick={() => emitAdmin('admin:show_leaderboard', {}, 'Showing Leaderboard on Big Screen')}
            className={`px-gutter-md py-gutter-xs border-2 border-ink rounded-full arcade-shadow-sm font-mono text-label-sm cursor-pointer transition ${
              phase === 'LEADERBOARD'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-bright text-light-on-surface hover:bg-pink-tint'
            }`}
          >
            LIVE SCOREBOARD
          </button>

          <button
            type="button"
            onClick={() => {
              emitAdmin('admin:qualify_finalists', { count: finalistCount }, `Top ${finalistCount} Finalists locked!`);
              setSelectedRound(4);
            }}
            className={`px-gutter-md py-gutter-xs border-2 border-ink rounded-full arcade-shadow-sm font-mono text-label-sm cursor-pointer transition ${
              phase === 'QUALIFICATION'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-bright text-light-on-surface hover:bg-pink-tint'
            }`}
          >
            TOP {finalistCount} QUALIFIERS
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('live');
              setSelectedRound(4);
            }}
            className={`px-gutter-md py-gutter-xs border-2 border-ink rounded-full arcade-shadow-sm font-mono text-label-sm cursor-pointer transition ${
              selectedRound === 4 || currentRound === 4
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-bright text-light-on-surface hover:bg-pink-tint'
            }`}
          >
            30s FINALE ({adminState.roundCompleted[4]}/{adminState.roundTotals[4]})
          </button>

          <button
            type="button"
            onClick={() => emitAdmin('admin:show_podium', {}, 'Championship Podium displayed!')}
            className="px-gutter-md py-gutter-xs bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-full arcade-shadow-sm font-mono text-label-sm cursor-pointer hover:bg-light-primary hover:text-light-on-primary transition"
          >
            END SESSION (PODIUM!)
          </button>
        </nav>

        {/* TAB 1: LIVE CONTROL */}
        {tab === 'live' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
            {/* Left 7 Cols */}
            <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
              {/* Live Question Control */}
              <section aria-labelledby="active-question-heading">
                <article className="p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <div>
                      <h1 id="active-question-heading" className="font-pixel text-body-md text-light-on-surface">
                        LIVE QUESTION CONTROL
                      </h1>
                      <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                        {activeQuestion ? activeQuestion.prompt : 'No Question Active — Launch one from Round Deck below.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-gutter-sm shrink-0">
                      <span className="font-mono text-label-sm px-gutter-sm py-0.5 bg-blue-tint text-light-primary border border-ink rounded-full tabular-nums">
                        R{currentRound} • {phase}
                      </span>
                      {phase === 'QUESTION' && (
                        <CountdownRing
                          remainingSec={remainingSec}
                          totalSec={adminState.questionDurationSec}
                          timerExpired={adminState.timerExpired}
                          size={68}
                        />
                      )}
                    </div>
                  </div>

                  {activeQuestion && (phase === 'QUESTION' || phase === 'REVEAL') && (
                    <div className="grid grid-cols-12 gap-gutter-md items-center">
                      <div className="col-span-12 sm:col-span-5 rounded-md border-2 border-ink overflow-hidden bg-light-surface-container">
                        {activeQuestion.type === 'binary' && activePreviewUrl ? (
                          <img
                            src={assetUrl(activePreviewUrl)}
                            alt="Current mystery artwork"
                            className="w-full aspect-square object-cover"
                          />
                        ) : (
                          <div className="grid grid-cols-2 gap-1 p-1">
                            {activeQuestion.options.map((opt) => (
                              <div key={opt.slot} className="relative">
                                <img
                                  src={assetUrl(opt.url)}
                                  alt={`Option ${opt.slot}`}
                                  className={`w-full aspect-square object-cover rounded-sm border ${
                                    opt.slot === adminLiveStats?.correctSlot
                                      ? 'border-light-error ring-2 ring-light-secondary-container'
                                      : 'border-ink'
                                  }`}
                                />
                                <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-sm bg-light-surface-bright border border-ink font-pixel text-[9px] text-ink">
                                  {opt.slot}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="col-span-12 sm:col-span-7 flex flex-col gap-gutter-sm">
                        <div className="p-gutter-sm bg-pink-tint border-2 border-ink rounded-md flex items-center justify-between gap-gutter-sm">
                          <span className="font-mono text-label-sm text-light-on-secondary-container">
                            ADMIN ANSWER KEY
                          </span>
                          <span className="font-pixel text-label-sm text-light-on-secondary-container">
                            {adminLiveStats?.correctSlot === 'AI'
                              ? 'AI IMPOSTER'
                              : adminLiveStats?.correctSlot === 'HUMAN'
                              ? 'HUMAN ART'
                              : `IMAGE ${adminLiveStats?.correctSlot}`}
                          </span>
                        </div>

                        <div className="p-gutter-sm bg-light-surface-container border-2 border-ink rounded-md flex items-center justify-between gap-gutter-sm">
                          <span className="font-body text-body-md text-light-on-surface">Locked Answers</span>
                          <span className="font-mono text-label-sm text-light-primary tabular-nums font-bold">
                            {adminState.answeredCount} / {adminState.eligibleCount}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs">
                          {activeQuestion.options.map((opt) => (
                            <div
                              key={opt.slot}
                              className={`p-gutter-xs rounded-sm border text-center font-mono text-[11px] ${
                                opt.slot === adminLiveStats?.correctSlot
                                  ? 'border-success bg-blue-tint text-success font-bold'
                                  : 'border-ink bg-light-surface-bright text-light-on-surface'
                              }`}
                            >
                              <div>{opt.slot}</div>
                              <div>{adminLiveStats?.voteCounts?.[opt.slot] || 0} votes</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Primary Stage Action Bar */}
                  <div className="flex flex-wrap gap-gutter-sm pt-gutter-xs">
                    {phase === 'QUESTION' && !adminState.timerExpired && (
                      <button
                        type="button"
                        onClick={() => emitAdmin('admin:force_expire_timer', {}, 'Timer locked')}
                        className="px-gutter-md py-gutter-sm bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:-translate-y-0.5 transition-transform"
                      >
                        Lock Timer Early
                      </button>
                    )}

                    {phase === 'QUESTION' && (
                      <button
                        type="button"
                        onClick={() => emitAdmin('admin:reveal', {}, 'Answer revealed & scores updated!')}
                        className="px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:-translate-y-0.5 transition-transform"
                      >
                        Reveal Answer &amp; Score
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        emitAdmin(
                          'admin:next_question',
                          { round: selectedRound },
                          `Launched next Round ${selectedRound} question!`
                        )
                      }
                      className="px-gutter-md py-gutter-sm bg-light-surface-bright text-light-on-surface border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:bg-pink-tint hover:-translate-y-0.5 transition-transform"
                    >
                      Next Question →
                    </button>

                    <button
                      type="button"
                      onClick={() => emitAdmin('admin:show_leaderboard', {}, 'Showing leaderboard on Big Screen')}
                      className="px-gutter-md py-gutter-sm bg-blue-tint text-light-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:-translate-y-0.5 transition-transform"
                    >
                      Show Leaderboard
                    </button>

                    <button
                      type="button"
                      onClick={() => emitAdmin('admin:return_lobby', {}, 'Returned to Lobby')}
                      className="px-gutter-md py-gutter-sm bg-light-surface-container text-light-on-surface border-2 border-ink rounded-md font-mono text-label-sm cursor-pointer hover:bg-pink-tint"
                    >
                      LOBBY
                    </button>
                  </div>
                </article>
              </section>

              {/* Round Deck */}
              <section aria-labelledby="round-deck-heading">
                <article className="p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <h2 id="round-deck-heading" className="font-pixel text-body-md text-light-on-surface">
                      ROUND DECK
                    </h2>
                    <div className="flex gap-gutter-xs">
                      {[1, 2, 3, 4].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setSelectedRound(r)}
                          className={`px-gutter-sm py-1 rounded-sm font-mono text-label-sm font-bold border-2 border-ink transition ${
                            selectedRound === r
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-container text-light-on-surface hover:bg-pink-tint'
                          }`}
                        >
                          R{r} ({adminState.roundCompleted[r]}/{adminState.roundTotals[r]})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-sm bg-blue-tint border-2 border-ink rounded-md">
                    <span className="font-body text-body-md text-light-primary font-medium">
                      {selectedRound === 1 && 'Round 1: 1 Picture — AI Imposter or Human Art'}
                      {selectedRound === 2 && 'Round 2: 2 Pictures — Spot the AI Imposter (Slots auto-shuffled)'}
                      {selectedRound === 3 && 'Round 3: 4 Pictures — Spot the AI Imposter (Slots auto-shuffled)'}
                      {selectedRound === 4 && 'Round 4 (FINALE): Top Finalists only — Under 30 Seconds!'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        emitAdmin(
                          'admin:next_question',
                          { round: selectedRound },
                          `Launched next Round ${selectedRound} question!`
                        )
                      }
                      className="px-gutter-md py-gutter-xs bg-light-primary text-light-on-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg shrink-0"
                    >
                      Launch Next R{selectedRound} Q
                    </button>
                  </div>

                  <div className="flex flex-col gap-gutter-xs max-h-64 overflow-y-auto pr-1">
                    {roundQuestions.length === 0 ? (
                      <div className="font-mono text-label-sm text-light-on-surface-variant py-4 text-center">
                        NO QUESTIONS IN ROUND {selectedRound}. ADD IN QUESTIONS &amp; PICS TAB.
                      </div>
                    ) : (
                      roundQuestions.map((q, idx) => {
                        const done = completedSet.has(q.id);
                        const isCurrent = activeQuestion?.id === q.id;
                        return (
                          <div
                            key={q.id}
                            className={`flex items-center justify-between gap-gutter-sm rounded-md border-2 px-gutter-md py-gutter-xs ${
                              isCurrent
                                ? 'border-light-primary bg-blue-tint'
                                : 'border-ink bg-light-surface-bright'
                            }`}
                          >
                            <div className="flex items-center gap-gutter-xs min-w-0">
                              <span className="font-mono text-label-sm text-light-on-surface-variant">
                                #{idx + 1}
                              </span>
                              <span className="font-body font-semibold text-body-md text-light-on-surface truncate">
                                {q.title}
                              </span>
                              {done && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-pink-tint text-success border border-ink">
                                  PLAYED
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                emitAdmin('admin:start_question', { questionId: q.id }, `Started ${q.title}`)
                              }
                              className="px-gutter-sm py-1 rounded-sm bg-pink-tint hover:bg-light-primary hover:text-light-on-primary border border-ink font-mono text-label-sm font-bold text-light-on-secondary-container transition shrink-0"
                            >
                              {done ? 'REPLAY' : 'LAUNCH'}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </article>
              </section>

              {/* Finale Qualification & Reset */}
              <section aria-labelledby="finale-milestones-heading">
                <article className="p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <h2 id="finale-milestones-heading" className="font-pixel text-body-md text-light-on-surface">
                      FINALE QUALIFICATION &amp; PODIUM
                    </h2>
                    <div className="flex items-center gap-gutter-xs font-mono text-label-sm">
                      <span className="text-light-on-surface-variant">CUTOFF:</span>
                      {[4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            emitAdmin(
                              'admin:update_settings',
                              { settings: { finalistCount: n } },
                              `Cutoff set to Top ${n}`
                            )
                          }
                          className={`px-gutter-sm py-1 rounded-sm border-2 border-ink ${
                            finalistCount === n
                              ? 'bg-light-primary text-light-on-primary font-bold'
                              : 'bg-light-surface-container text-light-on-surface'
                          }`}
                        >
                          TOP {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => {
                        emitAdmin(
                          'admin:qualify_finalists',
                          { count: finalistCount },
                          `Top ${finalistCount} Finalists qualified!`
                        );
                        setSelectedRound(4);
                      }}
                      className="px-gutter-md py-gutter-sm bg-blue-tint text-light-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:-translate-y-0.5 transition-transform"
                    >
                      1. Lock &amp; Show Top {finalistCount} Finalists
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        emitAdmin('admin:show_podium', {}, '1st & 2nd Place Podium Displayed!')
                      }
                      className="px-gutter-md py-gutter-sm bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:-translate-y-0.5 transition-transform"
                    >
                      2. Declare 1st &amp; 2nd Place Winners
                    </button>
                  </div>

                  <div className="pt-gutter-sm border-t-2 border-ink/20 flex flex-wrap gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Reset all scores and progress (keep player profiles)?')) {
                          emitAdmin('admin:reset_game', { keepPlayers: true }, 'Scores reset (players kept)');
                        }
                      }}
                      className="px-gutter-md py-gutter-xs bg-light-surface-container border-2 border-ink rounded-sm font-mono text-label-sm text-light-on-surface hover:bg-pink-tint"
                    >
                      RESET SCORES
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Remove ALL players and reset the entire game?')) {
                          emitAdmin('admin:reset_game', { keepPlayers: false }, 'Full arena reset');
                        }
                      }}
                      className="px-gutter-md py-gutter-xs bg-light-error-container border-2 border-ink rounded-sm font-mono text-label-sm text-light-on-error-container hover:opacity-90"
                    >
                      FULL RESET (CLEAR PLAYERS)
                    </button>
                  </div>
                </article>
              </section>
            </div>

            {/* Right 5 Cols: Live Leaderboard */}
            <aside className="lg:col-span-5" aria-labelledby="leaderboard-heading">
              <article className="p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-sm max-h-[82vh]">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div>
                    <h2 id="leaderboard-heading" className="font-pixel text-body-md text-light-on-surface">
                      LIVE LEADERBOARD
                    </h2>
                    <p className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                      UPDATES AFTER EVERY QUESTION
                    </p>
                  </div>
                  <span className="font-mono text-label-sm px-gutter-sm py-0.5 bg-blue-tint text-light-primary border border-ink rounded-full">
                    TOP {finalistCount} ADVANCE
                  </span>
                </div>

                <div className="overflow-y-auto flex-1 pr-1">
                  <LeaderboardView
                    players={leaderboard}
                    cutoffCount={finalistCount}
                    showQualificationBadges={phase === 'QUALIFICATION' || currentRound === 4}
                    compact
                    isAdmin
                    onKickPlayer={(playerId) => emitAdmin('admin:kick_player', { playerId }, 'Agent removed')}
                    onToggleQualify={(playerId) =>
                      emitAdmin('admin:toggle_qualify', { playerId }, 'Finalist status updated')
                    }
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedRound(4);
                    emitAdmin('admin:next_question', { round: 4 }, 'Launched 30s Finale!');
                  }}
                  className="w-full mt-gutter-xs px-gutter-md py-gutter-sm bg-pink-tint text-light-on-secondary-container border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer hover:bg-light-primary hover:text-light-on-primary transition"
                >
                  Launch 30s Finale for Top {finalistCount}
                </button>
              </article>
            </aside>
          </div>
        )}

        {/* TAB 2: QUESTIONS & PICTURE UPLOADER */}
        {tab === 'questions' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
            <form
              onSubmit={handleCreateQuestion}
              className="lg:col-span-5 p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md"
            >
              <h2 className="font-pixel text-body-md text-light-on-surface">
                ADD QUESTION &amp; PICTURES
              </h2>

              <div>
                <label className="block font-mono text-label-sm text-light-on-surface-variant uppercase mb-1.5">
                  Target Round
                </label>
                <div className="grid grid-cols-4 gap-gutter-xs">
                  {[1, 2, 3, 4].map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setQRound(r)}
                      className={`py-2 rounded-sm font-mono text-label-sm font-bold border-2 border-ink ${
                        qRound === r
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container text-light-on-surface hover:bg-pink-tint'
                      }`}
                    >
                      ROUND {r}
                    </button>
                  ))}
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant mt-1.5">
                  {qRound === 1 && 'Round 1: Upload 1 image (AI or Human).'}
                  {qRound === 2 && 'Round 2: Upload 2 images (1 AI Imposter, 1 Real Art). Slots A/B auto-shuffle.'}
                  {qRound === 3 && 'Round 3: Upload 4 images (1 AI Imposter, 3 Real Art). Slots A/B/C/D auto-shuffle.'}
                  {qRound === 4 && 'Round 4 Finale: Upload 1 image (30s blitz: AI or Human).'}
                </p>
              </div>

              <div>
                <label className="block font-mono text-label-sm text-light-on-surface-variant uppercase mb-1">
                  Question Title (Admin label)
                </label>
                <input
                  type="text"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder={`e.g. R${qRound} Portrait Challenge`}
                  className="w-full rounded-md bg-light-surface-bright border-2 border-ink px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <div>
                <label className="block font-mono text-label-sm text-light-on-surface-variant uppercase mb-1">
                  On-Screen Prompt (Optional)
                </label>
                <input
                  type="text"
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Leave blank for default round prompt"
                  className="w-full rounded-md bg-light-surface-bright border-2 border-ink px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              {qRound === 1 || qRound === 4 ? (
                <div className="p-gutter-md bg-light-surface-container border-2 border-ink rounded-md flex flex-col gap-gutter-sm">
                  <span className="font-mono text-label-sm text-light-on-surface uppercase">
                    1. Upload Picture
                  </span>
                  <label className="flex flex-col items-center justify-center rounded-md border-2 border-dashed border-ink bg-light-surface-bright hover:bg-pink-tint p-gutter-md cursor-pointer transition">
                    <span className="material-symbols-outlined text-title-lg text-light-primary mb-1" aria-hidden="true">
                      upload_file
                    </span>
                    <span className="font-mono text-label-sm text-light-on-surface">
                      {uploadingSlot === 'binary' ? 'UPLOADING...' : 'CLICK TO UPLOAD PNG / JPG / WEBP'}
                    </span>
                    <input type="file" accept="image/*" onChange={handleBinaryUpload} className="hidden" />
                  </label>
                  {qBinaryUrl && (
                    <img
                      src={assetUrl(qBinaryUrl)}
                      alt="Preview"
                      className="w-full max-h-40 object-contain rounded-sm border-2 border-ink bg-light-surface-bright"
                    />
                  )}

                  <div>
                    <span className="block font-mono text-label-sm text-light-on-surface uppercase mb-1.5">
                      2. True Identity
                    </span>
                    <div className="grid grid-cols-2 gap-gutter-xs">
                      {['AI', 'HUMAN'].map((ans) => (
                        <button
                          type="button"
                          key={ans}
                          onClick={() => setQCorrectBinary(ans)}
                          className={`py-2 rounded-sm font-mono text-label-sm font-bold border-2 border-ink ${
                            qCorrectBinary === ans
                              ? ans === 'AI'
                                ? 'bg-pink-tint text-light-on-secondary-container'
                                : 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-bright text-light-on-surface-variant'
                          }`}
                        >
                          {ans === 'AI' ? 'AI IMPOSTER' : 'HUMAN ART'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-gutter-md bg-light-surface-container border-2 border-ink rounded-md flex flex-col gap-gutter-sm">
                  <div className="font-mono text-label-sm text-light-on-surface uppercase">
                    Upload {qRound === 2 ? '2' : '4'} Pictures &amp; Mark the 1 AI Imposter
                  </div>
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    {qSlots.slice(0, qRound === 2 ? 2 : 4).map((slot, idx) => (
                      <div
                        key={idx}
                        className={`rounded-md border-2 border-ink p-gutter-xs flex flex-col gap-gutter-xs ${
                          slot.isAi ? 'bg-pink-tint' : 'bg-light-surface-bright'
                        }`}
                      >
                        <label className="block text-center cursor-pointer">
                          {slot.url ? (
                            <img
                              src={assetUrl(slot.url)}
                              alt={`Pic ${idx + 1}`}
                              className="w-full h-24 object-cover rounded-sm border border-ink"
                            />
                          ) : (
                            <div className="h-24 rounded-sm border-2 border-dashed border-ink flex flex-col items-center justify-center text-light-on-surface-variant hover:text-light-primary">
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                upload
                              </span>
                              <span className="font-mono text-[11px] mt-1">
                                {uploadingSlot === idx ? 'UPLOADING...' : `PIC ${idx + 1}`}
                              </span>
                            </div>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleMultiSlotUpload(idx, e)}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setQSlots((prev) => prev.map((s, i) => ({ ...s, isAi: i === idx })))
                          }
                          className={`w-full py-1 rounded-sm border border-ink font-mono text-[11px] font-bold ${
                            slot.isAi
                              ? 'bg-light-error text-light-on-error'
                              : 'bg-light-surface-container text-light-on-surface hover:bg-blue-tint'
                          }`}
                        >
                          {slot.isAi ? 'AI IMPOSTER ✓' : 'Human Art'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-mono text-label-sm text-light-on-surface-variant uppercase mb-1">
                  Reveal Note (Optional)
                </label>
                <input
                  type="text"
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  placeholder="Shown after answer reveal (e.g. Artist name or AI clue)"
                  className="w-full rounded-md bg-light-surface-bright border-2 border-ink px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
                />
              </div>

              <button
                type="submit"
                disabled={savingQ}
                className="w-full px-gutter-lg py-gutter-sm bg-light-primary text-light-on-primary border-2 border-ink rounded-md arcade-shadow-sm font-body text-label-lg cursor-pointer disabled:opacity-50"
              >
                {savingQ ? 'Saving...' : `Save to Round ${qRound}`}
              </button>
            </form>

            {/* Existing Question Bank */}
            <div className="lg:col-span-7 p-gutter-lg bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-pixel text-body-md text-light-on-surface">
                  QUESTION BANK ({questions.length})
                </h2>
                <div className="flex gap-gutter-xs">
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(apiUrl('/api/admin/questions/clear-demo'), {
                        method: 'POST',
                        headers: adminHeaders(),
                      });
                      showToast('Removed demo sample questions');
                    }}
                    className="px-gutter-sm py-1 rounded-sm bg-light-error-container border-2 border-ink font-mono text-label-sm text-light-on-error-container"
                  >
                    CLEAR DEMOS
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(apiUrl('/api/admin/questions/restore-demo'), {
                        method: 'POST',
                        headers: adminHeaders(),
                      });
                      showToast('Demo samples restored');
                    }}
                    className="px-gutter-sm py-1 rounded-sm bg-blue-tint border-2 border-ink font-mono text-label-sm text-light-primary"
                  >
                    RESTORE DEMOS
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-gutter-md">
                {[1, 2, 3, 4].map((r) => {
                  const list = questions.filter((q) => Number(q.round) === r);
                  return (
                    <div key={r} className="flex flex-col gap-gutter-sm">
                      <div className="flex items-center justify-between border-b-2 border-ink/20 pb-1.5">
                        <span className="font-mono text-label-sm font-bold text-light-primary">
                          ROUND {r} ({list.length} QUESTIONS)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleShuffleRound(r)}
                          className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-sm bg-pink-tint border border-ink font-mono text-label-sm text-light-on-secondary-container hover:bg-light-primary hover:text-light-on-primary transition"
                        >
                          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                            shuffle
                          </span>
                          SHUFFLE ORDER
                        </button>
                      </div>

                      {list.length === 0 ? (
                        <div className="font-mono text-label-sm text-light-on-surface-variant py-2">
                          NO QUESTIONS IN ROUND {r}.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                          {list.map((q) => (
                            <div
                              key={q.id}
                              className="p-gutter-sm bg-light-surface-container border-2 border-ink rounded-md flex flex-col justify-between gap-gutter-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-body font-bold text-body-md text-light-on-surface truncate">
                                    {q.title}
                                  </div>
                                  <div className="font-mono text-[11px] text-light-on-surface-variant">
                                    {q.type === 'binary'
                                      ? `Answer: ${q.correctAnswer}`
                                      : `${q.images.length} pics (shuffled on start)`}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuestion(q.id)}
                                  className="p-1 rounded-sm bg-light-surface-bright border border-ink text-light-error hover:bg-light-error-container"
                                >
                                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                    delete
                                  </span>
                                </button>
                              </div>

                              {q.type === 'binary' ? (
                                <img
                                  src={assetUrl(q.imageUrl)}
                                  alt={q.title}
                                  className="w-full h-24 object-cover rounded-sm border border-ink bg-light-surface-bright"
                                />
                              ) : (
                                <div className="grid grid-cols-4 gap-1">
                                  {q.images.map((img) => (
                                    <div key={img.id} className="relative">
                                      <img
                                        src={assetUrl(img.url)}
                                        alt=""
                                        className={`w-full h-14 object-cover rounded-sm border ${
                                          img.isAi ? 'border-light-error ring-1 ring-light-error' : 'border-ink'
                                        }`}
                                      />
                                      {img.isAi && (
                                        <span className="absolute bottom-0.5 right-0.5 px-1 rounded-sm bg-light-error font-mono text-[9px] font-bold text-light-on-error">
                                          AI
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SETTINGS */}
        {tab === 'settings' && (
          <div className="max-w-2xl w-full mx-auto p-gutter-xl bg-light-surface-bright border-2 border-ink rounded-lg arcade-shadow flex flex-col gap-gutter-md">
            <h2 className="font-pixel text-body-md text-light-on-surface">
              EVENT RULES &amp; DISPLAY SETTINGS
            </h2>

            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-md p-gutter-md bg-light-surface-container border-2 border-ink rounded-md">
                <div>
                  <div className="font-body font-bold text-body-lg text-light-on-surface">
                    Mirror Images on Player Phones
                  </div>
                  <div className="font-body text-body-md text-light-on-surface-variant">
                    Off = Players view images on the Big Screen only. On = Zoomable artwork appears on player phones.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.mirrorImagesToPlayers}
                  onChange={(e) =>
                    emitAdmin(
                      'admin:update_settings',
                      { settings: { mirrorImagesToPlayers: e.target.checked } },
                      'Updated!'
                    )
                  }
                  className="w-5 h-5 accent-light-primary border-2 border-ink rounded"
                />
              </div>

              <div className="flex items-center justify-between gap-gutter-md p-gutter-md bg-light-surface-container border-2 border-ink rounded-md">
                <div>
                  <div className="font-body font-bold text-body-lg text-light-on-surface">
                    Auto-Reveal When Timer Ends
                  </div>
                  <div className="font-body text-body-md text-light-on-surface-variant">
                    Automatically reveal the answer and award points as soon as the countdown hits 0.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoRevealOnTimeout}
                  onChange={(e) =>
                    emitAdmin(
                      'admin:update_settings',
                      { settings: { autoRevealOnTimeout: e.target.checked } },
                      'Updated!'
                    )
                  }
                  className="w-5 h-5 accent-light-primary border-2 border-ink rounded"
                />
              </div>

              <div className="flex items-center justify-between gap-gutter-md p-gutter-md bg-light-surface-container border-2 border-ink rounded-md">
                <div>
                  <div className="font-body font-bold text-body-lg text-light-on-surface">
                    Fresh Score Reset for Finale Finalists
                  </div>
                  <div className="font-body text-body-md text-light-on-surface-variant">
                    Off = Cumulative total across all 4 rounds. On = Top {finalistCount} start Round 4 tied at 0.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.finaleResetScores}
                  onChange={(e) =>
                    emitAdmin(
                      'admin:update_settings',
                      { settings: { finaleResetScores: e.target.checked } },
                      'Updated!'
                    )
                  }
                  className="w-5 h-5 accent-light-primary border-2 border-ink rounded"
                />
              </div>

              <div className="p-gutter-md bg-blue-tint border-2 border-ink rounded-md flex flex-col gap-gutter-sm">
                <div className="font-body font-bold text-body-lg text-light-primary">
                  Round Timers (Seconds)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                  {[1, 2, 3, 4].map((r) => (
                    <div key={r}>
                      <label className="block font-mono text-label-sm text-light-on-surface-variant mb-1">
                        Round {r} {r === 4 ? '(Finale)' : ''}
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={settings.roundTimers[r]}
                        onChange={(e) =>
                          emitAdmin('admin:update_settings', {
                            settings: { roundTimers: { [r]: Number(e.target.value) } },
                          })
                        }
                        className="w-full rounded-sm bg-light-surface-bright border-2 border-ink px-gutter-sm py-1.5 font-mono text-body-md text-light-on-surface"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-gutter-md bg-pink-tint border-2 border-ink rounded-md flex flex-col gap-gutter-sm">
                <div className="font-body font-bold text-body-lg text-light-on-secondary-container">
                  Base Points Per Round
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                  {[1, 2, 3, 4].map((r) => (
                    <div key={r}>
                      <label className="block font-mono text-label-sm text-light-on-surface-variant mb-1">
                        Round {r}
                      </label>
                      <input
                        type="number"
                        min={10}
                        step={10}
                        value={settings.roundPoints[r]}
                        onChange={(e) =>
                          emitAdmin('admin:update_settings', {
                            settings: { roundPoints: { [r]: Number(e.target.value) } },
                          })
                        }
                        className="w-full rounded-sm bg-light-surface-bright border-2 border-ink px-gutter-sm py-1.5 font-mono text-body-md text-light-on-surface"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
