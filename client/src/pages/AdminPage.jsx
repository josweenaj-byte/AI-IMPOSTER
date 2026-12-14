import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  Eye,
  KeyRound,
  Layers,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shuffle,
  Sliders,
  Trash2,
  Trophy,
  Upload,
  Users,
} from 'lucide-react';
import { socket, useServerCountdown } from '../socket';
import { CountdownRing } from '../components/CountdownRing';
import { LeaderboardView } from '../components/LeaderboardView';

const ADMIN_PIN_KEY = 'aiimposter_admin_pin';

export default function AdminPage() {
  const [pin, setPin] = useState(() => sessionStorage.getItem(ADMIN_PIN_KEY) || '');
  const [pinInput, setPinInput] = useState('');
  const [authed, setAuthed] = useState(false);
  const [authError, setAuthError] = useState('');
  const [adminState, setAdminState] = useState(null);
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

  useEffect(() => {
    const onAdminState = (s) => setAdminState(s);
    const onConnect = () => {
      const saved = sessionStorage.getItem(ADMIN_PIN_KEY);
      if (saved) {
        socket.emit('admin:auth', { pin: saved }, (res) => {
          if (res?.ok) setAuthed(true);
        });
      }
    };
    socket.on('admin:state', onAdminState);
    socket.on('connect', onConnect);
    if (socket.connected && pin) onConnect();

    return () => {
      socket.off('admin:state', onAdminState);
      socket.off('connect', onConnect);
    };
  }, [pin]);

  const { remainingSec } = useServerCountdown(
    adminState?.questionEndsAt,
    adminState?.serverTime,
    adminState?.timerExpired
  );

  const handleLogin = (e) => {
    e.preventDefault();
    setAuthError('');
    socket.emit('admin:auth', { pin: pinInput }, (res) => {
      if (res?.ok) {
        sessionStorage.setItem(ADMIN_PIN_KEY, pinInput);
        setPin(pinInput);
        setAuthed(true);
      } else {
        setAuthError(res?.error || 'Invalid PIN');
      }
    });
  };

  const emitAdmin = (event, payload = {}, successMsg = '') => {
    socket.emit(event, payload, (res) => {
      if (!res?.ok) {
        showToast(`Error: ${res?.error || 'Action failed'}`);
      } else if (successMsg) {
        showToast(successMsg);
      }
    });
  };

  // Upload image helper
  const uploadSingleImage = async (file) => {
    const fd = new FormData();
    fd.append('images', file);
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { 'x-admin-pin': pin },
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

      const res = await fetch('/api/admin/questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': pin,
        },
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
    const res = await fetch(`/api/admin/questions/${id}`, {
      method: 'DELETE',
      headers: { 'x-admin-pin': pin },
    });
    if (res.ok) showToast('Question deleted');
  };

  const handleShuffleRound = async (round) => {
    const res = await fetch(`/api/admin/questions/shuffle/${round}`, {
      method: 'POST',
      headers: { 'x-admin-pin': pin },
    });
    if (res.ok) showToast(`Round ${round} questions & slots shuffled!`);
  };

  // --- Admin Login Gate ---
  if (!authed) {
    return (
      <div className="min-h-screen cyber-grid flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-950/90 p-7 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center mx-auto text-cyan-300">
              <KeyRound size={24} />
            </div>
            <h1 className="font-display text-2xl font-bold text-white">Host Admin Console</h1>
            <p className="text-xs text-slate-400">
              Enter your Admin PIN (default: <code className="text-cyan-300">admin123</code>)
            </p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Admin PIN"
              className="w-full rounded-xl bg-slate-900 border border-slate-700 px-4 py-3 text-white focus:outline-none focus:border-cyan-400"
              autoFocus
            />
            {authError && <p className="text-xs text-rose-400">{authError}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold py-3 transition"
            >
              Unlock Console
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!adminState) {
    return <div className="min-h-screen cyber-grid flex items-center justify-center text-cyan-300 font-mono">Loading Admin State...</div>;
  }

  const { phase, currentRound, activeQuestion, leaderboard, questions, completedQuestionIds, settings, adminLiveStats } =
    adminState;
  const roundQuestions = (questions || []).filter((q) => Number(q.round) === selectedRound);
  const completedSet = new Set(completedQuestionIds || []);

  return (
    <div className="min-h-screen cyber-grid flex flex-col">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 border border-cyan-400/50 px-4 py-3 text-sm text-cyan-200 shadow-2xl">
          {toast}
        </div>
      )}

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur-md px-5 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-display font-bold text-lg text-white">
              AI <span className="text-rose-400">IMPOSTER</span>{' '}
              <span className="text-xs font-mono text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-2 py-0.5 rounded-md ml-1">
                ADMIN
              </span>
            </span>
            <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-amber-300">
              PHASE: {phase}
            </span>
            <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
              <Users size={14} className="text-cyan-400" /> {adminState.connectedPlayers}/{adminState.totalPlayers} Agents
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex rounded-xl bg-slate-900 border border-slate-800 p-1">
              {[
                { id: 'live', label: 'Live Control', Icon: Play },
                { id: 'questions', label: 'Questions & Pics', Icon: Layers },
                { id: 'settings', label: 'Settings', Icon: Settings },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    tab === id ? 'bg-cyan-400 text-slate-950 font-bold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>

            <a
              href="/screen"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30 text-xs font-semibold transition"
            >
              <ExternalLink size={14} /> Open Big Screen
            </a>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-semibold transition"
            >
              <ExternalLink size={14} /> Player View
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-5">
        {/* TAB 1: LIVE CONTROL & DYNAMIC LEADERBOARD */}
        {tab === 'live' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 7 Cols: Stage & Round Control */}
            <div className="lg:col-span-7 space-y-5">
              {/* Active Question Monitor */}
              <div className="rounded-3xl border border-slate-800 bg-slate-950/85 p-5 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono uppercase tracking-widest text-cyan-400">
                      STAGE MONITOR • ROUND {currentRound}
                    </div>
                    <h2 className="font-display text-xl font-bold text-white mt-0.5">
                      {activeQuestion ? activeQuestion.prompt : 'No Question Active'}
                    </h2>
                  </div>
                  {phase === 'QUESTION' && (
                    <CountdownRing
                      remainingSec={remainingSec}
                      totalSec={adminState.questionDurationSec}
                      timerExpired={adminState.timerExpired}
                      size={74}
                    />
                  )}
                </div>

                {activeQuestion && (phase === 'QUESTION' || phase === 'REVEAL') && (
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-300">
                        Submissions: <strong className="text-cyan-300">{adminState.answeredCount}</strong> /{' '}
                        {adminState.eligibleCount}
                      </span>
                      <span className="text-amber-300">
                        SECRET ANSWER: <strong>{adminLiveStats?.correctSlot}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {activeQuestion.options.map((opt) => (
                        <div
                          key={opt.slot}
                          className={`rounded-xl border px-3 py-2 text-xs font-mono ${
                            opt.slot === adminLiveStats?.correctSlot
                              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                              : 'border-slate-800 bg-slate-950 text-slate-300'
                          }`}
                        >
                          <div className="font-bold">{opt.slot}</div>
                          <div>{adminLiveStats?.voteCounts?.[opt.slot] || 0} votes</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Primary Stage Action Bar */}
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {phase === 'QUESTION' && !adminState.timerExpired && (
                    <button
                      onClick={() => emitAdmin('admin:force_expire_timer', {}, 'Timer locked')}
                      className="px-4 py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Lock size={14} /> Lock Timer Early
                    </button>
                  )}

                  {phase === 'QUESTION' && (
                    <button
                      onClick={() => emitAdmin('admin:reveal', {}, 'Answer revealed & scores updated!')}
                      className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-500/20"
                    >
                      <Eye size={14} /> Reveal Answer & Score
                    </button>
                  )}

                  <button
                    onClick={() => emitAdmin('admin:show_leaderboard', {}, 'Showing leaderboard on Big Screen')}
                    className="px-4 py-2.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Trophy size={14} /> Show Leaderboard
                  </button>

                  <button
                    onClick={() => emitAdmin('admin:return_lobby', {}, 'Returned to Lobby')}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold"
                  >
                    Lobby
                  </button>
                </div>
              </div>

              {/* Round Progression & Question Launcher */}
              <div className="rounded-3xl border border-slate-800 bg-slate-950/85 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-white">Round Deck</h3>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4].map((r) => (
                      <button
                        key={r}
                        onClick={() => setSelectedRound(r)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition ${
                          selectedRound === r
                            ? r === 4
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-cyan-400 text-slate-950 border-cyan-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        R{r} ({adminState.roundCompleted[r]}/{adminState.roundTotals[r]})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900/70 border border-slate-800 p-3.5">
                  <div className="text-xs text-slate-300">
                    {selectedRound === 1 && 'Round 1: 1 Picture — AI Imposter or Human Art'}
                    {selectedRound === 2 && 'Round 2: 2 Pictures — Spot the AI Imposter (Slots auto-shuffled)'}
                    {selectedRound === 3 && 'Round 3: 4 Pictures — Spot the AI Imposter (Slots auto-shuffled)'}
                    {selectedRound === 4 && 'Round 4 (FINALE): Top Finalists only — Under 30 Seconds!'}
                  </div>
                  <button
                    onClick={() =>
                      emitAdmin('admin:next_question', { round: selectedRound }, `Launched next Round ${selectedRound} question!`)
                    }
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 shrink-0"
                  >
                    <Play size={14} /> Launch Next R{selectedRound} Q
                  </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {roundQuestions.length === 0 ? (
                    <div className="text-xs text-slate-500 py-4 text-center">
                      No questions in Round {selectedRound}. Add images in the Questions &amp; Pics tab.
                    </div>
                  ) : (
                    roundQuestions.map((q, idx) => {
                      const done = completedSet.has(q.id);
                      const isCurrent = activeQuestion?.id === q.id;
                      return (
                        <div
                          key={q.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                            isCurrent
                              ? 'border-cyan-400 bg-cyan-500/10'
                              : 'border-slate-800 bg-slate-900/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs text-slate-400">#{idx + 1}</span>
                              <span className="font-semibold text-sm text-white truncate">{q.title}</span>
                              {done && (
                                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                                  PLAYED
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => emitAdmin('admin:start_question', { questionId: q.id }, `Started ${q.title}`)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-400 hover:text-slate-950 text-xs font-mono font-bold text-cyan-300 transition shrink-0"
                          >
                            {done ? 'Replay' : 'Launch'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Qualification & Finale Podium Milestones */}
              <div className="rounded-3xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-slate-950 to-slate-950 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                    <Crown size={18} /> Finale Qualification &amp; Podium
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs font-mono">
                    <span className="text-slate-400">Cut:</span>
                    {[4, 5].map((n) => (
                      <button
                        key={n}
                        onClick={() =>
                          emitAdmin('admin:update_settings', { settings: { finalistCount: n } }, `Cutoff set to Top ${n}`)
                        }
                        className={`px-2.5 py-1 rounded-lg border ${
                          settings.finalistCount === n
                            ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        Top {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => {
                      emitAdmin(
                        'admin:qualify_finalists',
                        { count: settings.finalistCount },
                        `Top ${settings.finalistCount} Finalists qualified!`
                      );
                      setSelectedRound(4);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
                  >
                    <CheckCircle2 size={15} /> 1. Lock &amp; Show Top {settings.finalistCount} Finalists
                  </button>

                  <button
                    onClick={() => emitAdmin('admin:show_podium', {}, '1st & 2nd Place Podium Displayed!')}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
                  >
                    <Trophy size={15} /> 2. Declare 1st &amp; 2nd Place Winners
                  </button>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      if (window.confirm('Reset all scores and progress (keep player profiles)?')) {
                        emitAdmin('admin:reset_game', { keepPlayers: true }, 'Scores reset (players kept)');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 hover:text-white flex items-center gap-1"
                  >
                    <RotateCcw size={13} /> Reset Scores
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm('Remove ALL players and reset the entire game?')) {
                        emitAdmin('admin:reset_game', { keepPlayers: false }, 'Full arena reset');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/25 flex items-center gap-1"
                  >
                    <Trash2 size={13} /> Full Reset (Clear Players)
                  </button>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: Dynamic Profile Leaderboard */}
            <div className="lg:col-span-5 rounded-3xl border border-slate-800 bg-slate-950/85 p-5 flex flex-col max-h-[82vh]">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Trophy size={18} className="text-amber-400" /> Dynamic Leaderboard
                  </h3>
                  <p className="text-xs text-slate-400">Updates automatically after every question</p>
                </div>
                <span className="font-mono text-xs text-cyan-300">Top {settings.finalistCount} cut</span>
              </div>

              <div className="overflow-y-auto flex-1 pr-1">
                <LeaderboardView
                  players={leaderboard}
                  cutoffCount={settings.finalistCount}
                  showQualificationBadges={phase === 'QUALIFICATION' || currentRound === 4}
                  compact
                  isAdmin
                  onKickPlayer={(playerId) => emitAdmin('admin:kick_player', { playerId }, 'Agent removed')}
                  onToggleQualify={(playerId) => emitAdmin('admin:toggle_qualify', { playerId }, 'Finalist status updated')}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: QUESTIONS & PICTURE UPLOADER */}
        {tab === 'questions' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Upload / Add Question Form */}
            <form
              onSubmit={handleCreateQuestion}
              className="lg:col-span-5 rounded-3xl border border-slate-800 bg-slate-950/90 p-5 space-y-4 h-fit"
            >
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Plus size={20} className="text-cyan-400" /> Add Question &amp; Pictures
              </h2>

              <div>
                <label className="block text-xs font-mono text-slate-400 uppercase mb-1.5">Target Round</label>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setQRound(r)}
                      className={`py-2 rounded-xl text-xs font-mono font-bold border ${
                        qRound === r
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      Round {r}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  {qRound === 1 && 'Round 1: Upload 1 image (AI or Human).'}
                  {qRound === 2 && 'Round 2: Upload 2 images (1 AI Imposter, 1 Real Art). Positions A/B auto-shuffle.'}
                  {qRound === 3 && 'Round 3: Upload 4 images (1 AI Imposter, 3 Real Art). Positions A/B/C/D auto-shuffle.'}
                  {qRound === 4 && 'Round 4 Finale: Upload 1 image (30s blitz: AI or Human).'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-400 uppercase mb-1">Question Title (Admin label)</label>
                <input
                  type="text"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder={`e.g. R${qRound} Portrait Challenge`}
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-400 uppercase mb-1">On-Screen Prompt (Optional)</label>
                <input
                  type="text"
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Leave blank for default round prompt"
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              {qRound === 1 || qRound === 4 ? (
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                  <label className="block text-xs font-mono text-slate-300 uppercase">1. Upload Picture</label>
                  <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700 hover:border-cyan-400 p-4 cursor-pointer transition">
                    <Upload size={22} className="text-cyan-400 mb-1" />
                    <span className="text-xs text-slate-300">
                      {uploadingSlot === 'binary' ? 'Uploading...' : 'Click to upload PNG / JPG / WEBP'}
                    </span>
                    <input type="file" accept="image/*" onChange={handleBinaryUpload} className="hidden" />
                  </label>
                  {qBinaryUrl && (
                    <img src={qBinaryUrl} alt="Preview" className="w-full max-h-40 object-contain rounded-xl bg-black" />
                  )}

                  <div>
                    <label className="block text-xs font-mono text-slate-300 uppercase mb-1.5">2. True Identity</label>
                    <div className="grid grid-cols-2 gap-2">
                      {['AI', 'HUMAN'].map((ans) => (
                        <button
                          type="button"
                          key={ans}
                          onClick={() => setQCorrectBinary(ans)}
                          className={`py-2.5 rounded-xl font-mono text-xs font-bold border ${
                            qCorrectBinary === ans
                              ? ans === 'AI'
                                ? 'bg-rose-500 text-white border-rose-400'
                                : 'bg-cyan-400 text-slate-950 border-cyan-300'
                              : 'bg-slate-950 border-slate-700 text-slate-400'
                          }`}
                        >
                          {ans === 'AI' ? 'AI IMPOSTER' : 'HUMAN ART'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="text-xs font-mono text-slate-300 uppercase">
                    Upload {qRound === 2 ? '2' : '4'} Pictures &amp; Mark the 1 AI Imposter
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {qSlots.slice(0, qRound === 2 ? 2 : 4).map((slot, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-2.5 space-y-2 ${
                          slot.isAi ? 'border-rose-500/60 bg-rose-500/10' : 'border-slate-700 bg-slate-950'
                        }`}
                      >
                        <label className="block text-center cursor-pointer">
                          {slot.url ? (
                            <img src={slot.url} alt={`Pic ${idx + 1}`} className="w-full h-24 object-cover rounded-lg" />
                          ) : (
                            <div className="h-24 rounded-lg border border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-400 hover:text-cyan-300">
                              <Upload size={18} />
                              <span className="text-[11px] mt-1">
                                {uploadingSlot === idx ? 'Uploading...' : `Upload Pic ${idx + 1}`}
                              </span>
                            </div>
                          )}
                          <input type="file" accept="image/*" onChange={(e) => handleMultiSlotUpload(idx, e)} className="hidden" />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setQSlots((prev) => prev.map((s, i) => ({ ...s, isAi: i === idx })))
                          }
                          className={`w-full py-1 rounded-lg text-[11px] font-mono font-bold ${
                            slot.isAi
                              ? 'bg-rose-500 text-white'
                              : 'bg-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {slot.isAi ? 'AI IMPOSTER ✓' : 'Real Human Art'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-mono text-slate-400 uppercase mb-1">Reveal Note (Optional)</label>
                <input
                  type="text"
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  placeholder="Shown after answer reveal (e.g. Artist name or AI clue)"
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <button
                type="submit"
                disabled={savingQ}
                className="w-full rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold py-3 transition disabled:opacity-50"
              >
                {savingQ ? 'Saving...' : `Save to Round ${qRound}`}
              </button>
            </form>

            {/* Existing Question Bank */}
            <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-slate-950/90 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-white">Question Bank ({questions.length})</h2>
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      await fetch('/api/admin/questions/clear-demo', { method: 'POST', headers: { 'x-admin-pin': pin } });
                      showToast('Removed demo sample questions');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/25"
                  >
                    Clear Demo Samples
                  </button>
                  <button
                    onClick={async () => {
                      await fetch('/api/admin/questions/restore-demo', { method: 'POST', headers: { 'x-admin-pin': pin } });
                      showToast('Demo samples restored');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-300 hover:text-white"
                  >
                    Restore Demos
                  </button>
                </div>
              </div>

              <div className="space-y-5">
                {[1, 2, 3, 4].map((r) => {
                  const list = questions.filter((q) => Number(q.round) === r);
                  return (
                    <div key={r} className="space-y-2.5">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="font-mono text-xs uppercase tracking-widest text-cyan-300 font-bold">
                          Round {r} ({list.length} questions)
                        </span>
                        <button
                          onClick={() => handleShuffleRound(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 hover:text-cyan-300"
                        >
                          <Shuffle size={12} /> Shuffle Order (Anti-Pattern)
                        </button>
                      </div>

                      {list.length === 0 ? (
                        <div className="text-xs text-slate-500 italic py-2">No questions in Round {r}.</div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {list.map((q) => (
                            <div
                              key={q.id}
                              className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3 flex flex-col justify-between gap-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-semibold text-sm text-white truncate">{q.title}</div>
                                  <div className="text-[11px] font-mono text-slate-400">
                                    {q.type === 'binary'
                                      ? `Answer: ${q.correctAnswer}`
                                      : `${q.images.length} pics (shuffled on start)`}
                                  </div>
                                </div>
                                <button
                                  onClick={() => handleDeleteQuestion(q.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>

                              {q.type === 'binary' ? (
                                <img src={q.imageUrl} alt={q.title} className="w-full h-24 object-cover rounded-xl bg-black" />
                              ) : (
                                <div className="grid grid-cols-4 gap-1.5">
                                  {q.images.map((img) => (
                                    <div key={img.id} className="relative">
                                      <img
                                        src={img.url}
                                        alt=""
                                        className={`w-full h-14 object-cover rounded-lg border ${
                                          img.isAi ? 'border-rose-500' : 'border-slate-700'
                                        }`}
                                      />
                                      {img.isAi && (
                                        <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-rose-600 text-[9px] font-mono font-bold text-white">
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
          <div className="max-w-2xl mx-auto rounded-3xl border border-slate-800 bg-slate-950/90 p-6 space-y-6">
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <Sliders size={20} className="text-cyan-400" /> Event Rules &amp; Display Settings
            </h2>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div>
                  <div className="font-semibold text-sm text-white">Mirror Images on Player Phones</div>
                  <div className="text-xs text-slate-400">
                    Off = Players view images on the Big Screen only. On = Thumbnails also appear on player phones.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.mirrorImagesToPlayers}
                  onChange={(e) =>
                    emitAdmin('admin:update_settings', { settings: { mirrorImagesToPlayers: e.target.checked } }, 'Updated!')
                  }
                  className="w-5 h-5 accent-cyan-400"
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div>
                  <div className="font-semibold text-sm text-white">Auto-Reveal When Timer Ends</div>
                  <div className="text-xs text-slate-400">
                    Automatically reveal the answer and award points as soon as the countdown hits 0.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoRevealOnTimeout}
                  onChange={(e) =>
                    emitAdmin('admin:update_settings', { settings: { autoRevealOnTimeout: e.target.checked } }, 'Updated!')
                  }
                  className="w-5 h-5 accent-cyan-400"
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div>
                  <div className="font-semibold text-sm text-white">Fresh Score Reset for Finale Finalists</div>
                  <div className="text-xs text-slate-400">
                    Off = Cumulative total across all 4 rounds. On = Top {settings.finalistCount} start Round 4 tied at 0.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.finaleResetScores}
                  onChange={(e) =>
                    emitAdmin('admin:update_settings', { settings: { finaleResetScores: e.target.checked } }, 'Updated!')
                  }
                  className="w-5 h-5 accent-cyan-400"
                />
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <div className="font-semibold text-sm text-white">Round Timers (Seconds)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[1, 2, 3, 4].map((r) => (
                    <div key={r}>
                      <label className="block text-[11px] font-mono text-slate-400 mb-1">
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
                        className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <div className="font-semibold text-sm text-white">Base Points Per Round</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[1, 2, 3, 4].map((r) => (
                    <div key={r}>
                      <label className="block text-[11px] font-mono text-slate-400 mb-1">Round {r}</label>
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
                        className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono text-white"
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
