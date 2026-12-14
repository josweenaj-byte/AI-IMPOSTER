const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createSeedQuestions } = require('./seed');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

function getArenaFiles(arena) {
  const safeArena = arena === 'test' ? 'test' : 'live';
  return {
    arena: safeArena,
    questionsFile: path.join(DATA_DIR, safeArena === 'test' ? 'questions_test.json' : 'questions.json'),
    stateFile: path.join(DATA_DIR, safeArena === 'test' ? 'state_test.json' : 'state.json'),
  };
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function cryptoShuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const DEFAULT_SETTINGS = {
  finalistCount: 5, // Top 4 or Top 5 eligible for Round 4 Finale
  roundTimers: {
    1: 25,
    2: 30,
    3: 35,
    4: 30, // Finale strictly under 30 seconds
  },
  roundPoints: {
    1: 100,
    2: 150,
    3: 200,
    4: 250,
  },
  speedBonusMax: {
    1: 0,
    2: 0,
    3: 0,
    4: 150, // Reward fast, accurate reflexes in the 30s Finale
  },
  finaleResetScores: false, // false = cumulative score, true = fresh Finale score for top finalists
  mirrorImagesToPlayers: false, // false = questions/images on Big Screen only; true = also show thumbnails on player phones
  autoRevealOnTimeout: true,
  autoAdvanceDelaySec: 0,
  fastAdvanceWhenAllAnswered: true,
};

function createDefaultState() {
  return {
    phase: 'LOBBY', // LOBBY | QUESTION | REVEAL | LEADERBOARD | QUALIFICATION | FINALE_PODIUM
    currentRound: 1,
    activeQuestionId: null,
    activeOptions: [], // For pick_ai questions: [{ slot: 'A', imageId, url }] (NO isAi leak!)
    activeCorrectSlot: null, // 'A' | 'B' | 'C' | 'D' (for pick_ai) or 'AI' | 'HUMAN' (for binary)
    questionStartedAt: null,
    questionEndsAt: null,
    questionDurationSec: 25,
    timerExpired: false,
    roundAutoRun: false,
    roundAutoNextAt: null,
    roundAutoFinishPhase: null,
    completedQuestionIds: [],
    players: {}, // playerId -> profile
    answers: {}, // questionId -> { [playerId]: { choice, answeredAt, responseTimeMs, isCorrect, pointsAwarded } }
    scoredQuestionIds: [], // tracks which questions have already had points applied
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
  };
}

class GameStore {
  constructor(arena = 'live') {
    ensureDirs();
    const files = getArenaFiles(arena);
    this.arena = files.arena;
    this.questionsFile = files.questionsFile;
    this.stateFile = files.stateFile;
    this.questions = this.loadQuestions();
    this.state = this.loadState();
    // Mark all players disconnected on fresh boot until sockets reconnect
    for (const p of Object.values(this.state.players)) {
      p.connected = false;
    }
    this.saveState();
  }

  loadQuestions() {
    try {
      if (fs.existsSync(this.questionsFile)) {
        const raw = fs.readFileSync(this.questionsFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } else if (this.arena === 'test') {
        const liveQuestionsFile = getArenaFiles('live').questionsFile;
        if (fs.existsSync(liveQuestionsFile)) {
          const liveRaw = fs.readFileSync(liveQuestionsFile, 'utf8');
          const parsed = JSON.parse(liveRaw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.writeAtomic(this.questionsFile, parsed);
            return parsed;
          }
        }
      }
    } catch (err) {
      console.error(`Failed to read ${this.questionsFile}, falling back to seed:`, err);
    }
    const seeded = createSeedQuestions();
    this.writeAtomic(this.questionsFile, seeded);
    return seeded;
  }

  loadState() {
    try {
      if (fs.existsSync(this.stateFile)) {
        const raw = fs.readFileSync(this.stateFile, 'utf8');
        const parsed = JSON.parse(raw);
        return {
          ...createDefaultState(),
          ...parsed,
          settings: {
            ...DEFAULT_SETTINGS,
            ...(parsed.settings || {}),
            roundTimers: { ...DEFAULT_SETTINGS.roundTimers, ...((parsed.settings && parsed.settings.roundTimers) || {}) },
            roundPoints: { ...DEFAULT_SETTINGS.roundPoints, ...((parsed.settings && parsed.settings.roundPoints) || {}) },
            speedBonusMax: { ...DEFAULT_SETTINGS.speedBonusMax, ...((parsed.settings && parsed.settings.speedBonusMax) || {}) },
          },
        };
      }
    } catch (err) {
      console.error(`Failed to read ${this.stateFile}, starting fresh:`, err);
    }
    const fresh = createDefaultState();
    this.writeAtomic(this.stateFile, fresh);
    return fresh;
  }

  writeAtomic(filePath, data) {
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  }

  saveQuestions() {
    this.writeAtomic(this.questionsFile, this.questions);
  }

  saveState() {
    this.writeAtomic(this.stateFile, this.state);
  }

  replaceQuestions(questionsList) {
    this.questions = JSON.parse(JSON.stringify(questionsList || []));
    this.saveQuestions();
  }

  // --- Leaderboard & Qualification Logic ---
  getSortedPlayers({ finaleOnly = false } = {}) {
    let list = Object.values(this.state.players);
    if (finaleOnly) {
      list = list.filter((p) => p.qualifiedForFinale);
    }
    const useFinaleScore = this.state.settings.finaleResetScores && (this.state.currentRound === 4 || this.state.phase === 'FINALE_PODIUM');

    return list
      .map((p) => ({
        ...p,
        displayScore: useFinaleScore ? (p.finaleScore || 0) : p.score,
      }))
      .sort((a, b) => {
        if (b.displayScore !== a.displayScore) return b.displayScore - a.displayScore;
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        // Tie-breaker: faster cumulative response time ranks higher
        const aTime = a.totalAnswered > 0 ? a.totalResponseMs : Number.MAX_SAFE_INTEGER;
        const bTime = b.totalAnswered > 0 ? b.totalResponseMs : Number.MAX_SAFE_INTEGER;
        if (aTime !== bTime) return aTime - bTime;
        return a.joinedAt - b.joinedAt;
      })
      .map((p, idx) => ({
        ...p,
        rank: idx + 1,
      }));
  }

  // --- Player Management ---
  registerOrReconnectPlayer({ playerId, name, avatar }) {
    const cleanName = String(name || '').trim().slice(0, 24);
    if (!cleanName) throw new Error('Profile name is required');

    if (playerId && this.state.players[playerId]) {
      const existing = this.state.players[playerId];
      existing.name = cleanName;
      if (avatar) existing.avatar = avatar;
      existing.connected = true;
      this.saveState();
      return existing;
    }

    // Prevent duplicate exact name collisions (case-insensitive) for new players
    const lower = cleanName.toLowerCase();
    const duplicate = Object.values(this.state.players).find(
      (p) => p.name.toLowerCase() === lower
    );
    if (duplicate) {
      if (!duplicate.connected) {
        // Reclaim disconnected profile with same name
        duplicate.connected = true;
        if (avatar) duplicate.avatar = avatar;
        this.saveState();
        return duplicate;
      }
      throw new Error('That agent name is already taken. Choose another!');
    }

    const id = crypto.randomUUID();
    const profile = {
      id,
      name: cleanName,
      avatar: avatar || 'cipher',
      score: 0,
      finaleScore: 0,
      correctCount: 0,
      totalAnswered: 0,
      streak: 0,
      totalResponseMs: 0,
      qualifiedForFinale: false,
      connected: true,
      joinedAt: Date.now(),
    };
    this.state.players[id] = profile;
    this.saveState();
    return profile;
  }

  reconnectPlayerById(playerId) {
    const p = this.state.players[playerId];
    if (!p) return null;
    p.connected = true;
    this.saveState();
    return p;
  }

  setPlayerDisconnected(playerId) {
    const p = this.state.players[playerId];
    if (p) {
      p.connected = false;
      this.saveState();
    }
  }

  removePlayer(playerId) {
    if (this.state.players[playerId]) {
      delete this.state.players[playerId];
      for (const qAnswers of Object.values(this.state.answers)) {
        delete qAnswers[playerId];
      }
      this.saveState();
      return true;
    }
    return false;
  }

  // --- Question Bank Management ---
  getRoundQuestions(round) {
    return this.questions.filter((q) => Number(q.round) === Number(round));
  }

  addQuestion(payload) {
    const round = Number(payload.round);
    if (![1, 2, 3, 4].includes(round)) throw new Error('Invalid round');
    const type = round === 2 || round === 3 ? 'pick_ai' : 'binary';

    const q = {
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      round,
      type,
      title: String(payload.title || `Round ${round} Question`).trim(),
      prompt: String(payload.prompt || (type === 'binary' ? 'Is this image AI-Generated or Human Art?' : 'Spot the AI IMPOSTER!')).trim(),
      explanation: String(payload.explanation || '').trim(),
    };

    if (type === 'binary') {
      if (!payload.imageUrl) throw new Error('Image is required');
      if (!['AI', 'HUMAN'].includes(payload.correctAnswer)) {
        throw new Error('correctAnswer must be AI or HUMAN');
      }
      q.imageUrl = payload.imageUrl;
      q.correctAnswer = payload.correctAnswer;
    } else {
      const imgs = Array.isArray(payload.images) ? payload.images : [];
      const expected = round === 2 ? 2 : 4;
      if (imgs.length !== expected) {
        throw new Error(`Round ${round} requires exactly ${expected} images`);
      }
      const aiCount = imgs.filter((i) => i.isAi).length;
      if (aiCount !== 1) {
        throw new Error(`Exactly 1 image must be marked as the AI Imposter`);
      }
      q.images = imgs.map((img) => ({
        id: img.id || crypto.randomUUID().slice(0, 8),
        url: img.url,
        isAi: Boolean(img.isAi),
      }));
    }

    this.questions.push(q);
    this.saveQuestions();
    return q;
  }

  deleteQuestion(questionId) {
    const idx = this.questions.findIndex((q) => q.id === questionId);
    if (idx === -1) return false;
    this.questions.splice(idx, 1);
    this.saveQuestions();
    return true;
  }

  shuffleRoundOrder(round) {
    const r = Number(round);
    const others = this.questions.filter((q) => Number(q.round) !== r);
    let target = cryptoShuffle(this.questions.filter((q) => Number(q.round) === r));
    // Also re-shuffle internal image arrays for pick_ai so even admin default view has zero pattern
    target = target.map((q) => {
      if (q.type === 'pick_ai' && Array.isArray(q.images)) {
        return { ...q, images: cryptoShuffle(q.images) };
      }
      return q;
    });
    // Reassemble sorted by round 1..4
    const combined = [...others, ...target].sort((a, b) => a.round - b.round);
    this.questions = combined;
    this.saveQuestions();
    return this.getRoundQuestions(r);
  }

  clearDemoQuestions() {
    this.questions = this.questions.filter((q) => !q.imageUrl?.startsWith('/api/demo-asset/') && !(q.images || []).some((i) => i.url?.startsWith('/api/demo-asset/')));
    this.saveQuestions();
    return this.questions;
  }

  restoreDemoQuestions() {
    const demos = createSeedQuestions();
    const existingIds = new Set(this.questions.map((q) => q.id));
    for (const d of demos) {
      if (!existingIds.has(d.id)) {
        this.questions.push(d);
      }
    }
    this.saveQuestions();
    return this.questions;
  }

  // --- Live Game Flow ---
  startQuestion(questionId, { keepAutoRun = false } = {}) {
    const q = this.questions.find((item) => item.id === questionId);
    if (!q) throw new Error('Question not found');

    this.state.currentRound = Number(q.round);
    this.state.activeQuestionId = q.id;
    this.state.phase = 'QUESTION';
    this.state.timerExpired = false;
    if (!keepAutoRun) {
      this.state.roundAutoRun = false;
    }
    this.state.roundAutoNextAt = null;
    this.state.roundAutoFinishPhase = null;

    const duration = Number(this.state.settings.roundTimers[q.round]) || 30;
    const now = Date.now();
    this.state.questionStartedAt = now;
    this.state.questionDurationSec = duration;
    this.state.questionEndsAt = now + duration * 1000;

    if (q.type === 'pick_ai') {
      // Cryptographically shuffle image slots every time a question starts -> ZERO pattern!
      const slots = ['A', 'B', 'C', 'D'];
      const shuffled = cryptoShuffle(q.images);
      this.state.activeOptions = shuffled.map((img, i) => ({
        slot: slots[i],
        imageId: img.id,
        url: img.url,
      }));
      const aiIdx = shuffled.findIndex((img) => img.isAi);
      this.state.activeCorrectSlot = slots[aiIdx];
    } else {
      this.state.activeOptions = [
        { slot: 'HUMAN', label: 'Human Art' },
        { slot: 'AI', label: 'AI Imposter' },
      ];
      this.state.activeCorrectSlot = q.correctAnswer;
    }

    if (!this.state.answers[q.id]) {
      this.state.answers[q.id] = {};
    }
    // If re-running a question, clear previous answers for it
    if (!this.state.completedQuestionIds.includes(q.id)) {
      // Fresh question
    } else {
      this.state.answers[q.id] = {};
      this.state.scoredQuestionIds = this.state.scoredQuestionIds.filter((id) => id !== q.id);
    }

    this.saveState();
    return q;
  }

  startNextQuestion(targetRound = null, { keepAutoRun = false } = {}) {
    const round = targetRound ? Number(targetRound) : this.state.currentRound;
    const roundQs = this.getRoundQuestions(round);
    const next = roundQs.find((q) => !this.state.completedQuestionIds.includes(q.id));
    if (!next) {
      throw new Error(`All questions in Round ${round} have been completed!`);
    }
    return this.startQuestion(next.id, { keepAutoRun });
  }

  startRound(targetRound) {
    const round = Number(targetRound);
    if (![1, 2, 3, 4].includes(round)) throw new Error('Invalid round');
    const roundQs = this.getRoundQuestions(round);
    if (roundQs.length === 0) {
      throw new Error(`No questions in Round ${round}. Add questions first.`);
    }

    // If every question in this round was already played, reset completion for this round so host can re-run it
    const roundIds = new Set(roundQs.map((q) => q.id));
    const nextUnplayed = roundQs.find((q) => !this.state.completedQuestionIds.includes(q.id));
    if (!nextUnplayed) {
      this.state.completedQuestionIds = this.state.completedQuestionIds.filter((id) => !roundIds.has(id));
      this.state.scoredQuestionIds = this.state.scoredQuestionIds.filter((id) => !roundIds.has(id));
      for (const id of roundIds) {
        delete this.state.answers[id];
      }
    }

    this.state.roundAutoRun = true;
    return this.startNextQuestion(round, { keepAutoRun: true });
  }

  stopAutoRun() {
    this.state.roundAutoRun = false;
    this.state.roundAutoNextAt = null;
    this.state.roundAutoFinishPhase = null;
    this.saveState();
  }

  skipToNextQuestion() {
    const keepAutoRun = Boolean(this.state.roundAutoRun);
    const round = Number(this.state.currentRound) || 1;

    // Stop active timer & score/mark current question completed before advancing
    if (this.state.phase === 'QUESTION' && this.state.activeQuestionId) {
      this.markTimerExpired();
      this.revealActiveQuestion();
    }

    const roundQs = this.getRoundQuestions(round);
    const next = roundQs.find((q) => !this.state.completedQuestionIds.includes(q.id));
    if (next) {
      return this.startQuestion(next.id, { keepAutoRun });
    }

    if (round === 4) {
      this.showFinalePodium();
    } else {
      this.showLeaderboard();
    }
    return null;
  }

  areAllConnectedEligibleAnswered() {
    if (this.state.phase !== 'QUESTION' || !this.state.activeQuestionId) return false;
    const qId = this.state.activeQuestionId;
    const qAnswers = this.state.answers[qId] || {};
    const eligibleConnected = Object.values(this.state.players).filter(
      (p) => p.connected && (this.state.currentRound !== 4 || p.qualifiedForFinale)
    );
    if (eligibleConnected.length === 0) return false;
    return eligibleConnected.every((p) => Boolean(qAnswers[p.id]));
  }

  submitAnswer(playerId, choice) {
    if (this.state.phase !== 'QUESTION') {
      throw new Error('No active question accepting answers');
    }
    const player = this.state.players[playerId];
    if (!player) throw new Error('Player not found');

    if (this.state.currentRound === 4 && !player.qualifiedForFinale) {
      throw new Error('Spectators cannot answer during the Finale');
    }

    const now = Date.now();
    if (now > this.state.questionEndsAt + 750 || this.state.timerExpired) {
      throw new Error("Time's up! Submissions are locked.");
    }

    const validSlots = this.state.activeOptions.map((o) => o.slot);
    if (!validSlots.includes(choice)) {
      throw new Error('Invalid answer choice');
    }

    const qId = this.state.activeQuestionId;
    if (!this.state.answers[qId]) this.state.answers[qId] = {};

    // Allow changing answer? Better: lock on first submit so responseTimeMs is fair & instant!
    if (this.state.answers[qId][playerId]) {
      return this.state.answers[qId][playerId];
    }

    const responseTimeMs = Math.max(50, now - this.state.questionStartedAt);
    const record = {
      choice,
      answeredAt: now,
      responseTimeMs,
      isCorrect: null,
      pointsAwarded: 0,
    };
    this.state.answers[qId][playerId] = record;
    this.saveState();
    return record;
  }

  markTimerExpired() {
    if (this.state.phase === 'QUESTION' && !this.state.timerExpired) {
      this.state.timerExpired = true;
      this.saveState();
      return true;
    }
    return false;
  }

  revealActiveQuestion() {
    if (!this.state.activeQuestionId) throw new Error('No active question');
    const qId = this.state.activeQuestionId;
    const q = this.questions.find((item) => item.id === qId);
    if (!q) throw new Error('Question not found');

    this.state.phase = 'REVEAL';
    this.state.timerExpired = true;

    if (!this.state.completedQuestionIds.includes(qId)) {
      this.state.completedQuestionIds.push(qId);
    }

    if (this.state.roundAutoRun) {
      const delaySec = Number(this.state.settings.autoAdvanceDelaySec);
      const delayMs = Number.isFinite(delaySec) && delaySec > 0 ? delaySec * 1000 : 0;
      const remainingInRound = this.getRoundQuestions(q.round).some(
        (item) => !this.state.completedQuestionIds.includes(item.id)
      );
      this.state.roundAutoNextAt = delayMs > 0 ? Date.now() + delayMs : null;
      this.state.roundAutoFinishPhase = remainingInRound
        ? null
        : Number(q.round) === 4
        ? 'FINALE_PODIUM'
        : 'LEADERBOARD';
    } else {
      this.state.roundAutoNextAt = null;
      this.state.roundAutoFinishPhase = null;
    }

    // Apply scores once per question reveal
    if (!this.state.scoredQuestionIds.includes(qId)) {
      this.state.scoredQuestionIds.push(qId);
      const qAnswers = this.state.answers[qId] || {};
      const basePts = Number(this.state.settings.roundPoints[q.round]) || 100;
      const maxSpeedBonus = Number(this.state.settings.speedBonusMax[q.round]) || 0;
      const durationMs = (this.state.questionDurationSec || 30) * 1000;

      const eligiblePlayers = Object.values(this.state.players).filter(
        (p) => q.round !== 4 || p.qualifiedForFinale
      );

      for (const player of eligiblePlayers) {
        const ans = qAnswers[player.id];
        if (!ans) {
          // Missed question breaks streak
          player.streak = 0;
          continue;
        }
        player.totalAnswered += 1;
        player.totalResponseMs += ans.responseTimeMs;

        if (ans.choice === this.state.activeCorrectSlot) {
          const remainingRatio = Math.max(0, Math.min(1, (durationMs - ans.responseTimeMs) / durationMs));
          const speedBonus = Math.round(maxSpeedBonus * remainingRatio);
          const pts = basePts + speedBonus;
          ans.isCorrect = true;
          ans.pointsAwarded = pts;
          if (q.round === 4) {
            player.finaleScore = (player.finaleScore || 0) + pts;
            if (!this.state.settings.finaleResetScores) {
              player.score += pts;
            }
          } else {
            player.score += pts;
          }
          player.correctCount += 1;
          player.streak += 1;
        } else {
          ans.isCorrect = false;
          ans.pointsAwarded = 0;
          player.streak = 0;
        }
      }
    }

    this.saveState();
  }

  showLeaderboard() {
    this.state.phase = 'LEADERBOARD';
    this.state.roundAutoRun = false;
    this.state.roundAutoNextAt = null;
    this.state.roundAutoFinishPhase = null;
    this.saveState();
  }

  qualifyTopFinalists(countOverride = null) {
    const count = countOverride ? Number(countOverride) : Number(this.state.settings.finalistCount);
    if (![4, 5].includes(count)) throw new Error('Finalist count must be 4 or 5');
    this.state.settings.finalistCount = count;

    // Sort by pre-finale overall score
    const sorted = Object.values(this.state.players).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      const aTime = a.totalAnswered > 0 ? a.totalResponseMs : Number.MAX_SAFE_INTEGER;
      const bTime = b.totalAnswered > 0 ? b.totalResponseMs : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.joinedAt - b.joinedAt;
    });

    const qualifiedIds = new Set(sorted.slice(0, count).map((p) => p.id));
    for (const p of Object.values(this.state.players)) {
      p.qualifiedForFinale = qualifiedIds.has(p.id);
      p.finaleScore = 0;
    }

    this.state.phase = 'QUALIFICATION';
    this.state.currentRound = 3;
    this.state.roundAutoRun = false;
    this.state.roundAutoNextAt = null;
    this.state.roundAutoFinishPhase = null;
    this.saveState();
  }

  togglePlayerQualification(playerId) {
    const p = this.state.players[playerId];
    if (!p) throw new Error('Player not found');
    p.qualifiedForFinale = !p.qualifiedForFinale;
    this.saveState();
  }

  showFinalePodium() {
    this.state.currentRound = 4;
    this.state.phase = 'FINALE_PODIUM';
    this.state.roundAutoRun = false;
    this.state.roundAutoNextAt = null;
    this.state.roundAutoFinishPhase = null;
    this.saveState();
  }

  returnToLobby() {
    this.state.phase = 'LOBBY';
    this.state.activeQuestionId = null;
    this.state.activeOptions = [];
    this.state.activeCorrectSlot = null;
    this.state.timerExpired = false;
    this.state.roundAutoRun = false;
    this.state.roundAutoNextAt = null;
    this.state.roundAutoFinishPhase = null;
    this.saveState();
  }

  resetGame({ keepPlayers = false } = {}) {
    const prevSettings = this.state.settings;
    const prevPlayers = this.state.players;
    this.state = createDefaultState();
    this.state.settings = prevSettings;

    if (keepPlayers) {
      for (const [id, p] of Object.entries(prevPlayers)) {
        this.state.players[id] = {
          ...p,
          score: 0,
          finaleScore: 0,
          correctCount: 0,
          totalAnswered: 0,
          streak: 0,
          totalResponseMs: 0,
          qualifiedForFinale: false,
        };
      }
    }
    this.saveState();
  }

  updateSettings(partial) {
    const s = this.state.settings;
    if (partial.finalistCount !== undefined) s.finalistCount = Number(partial.finalistCount) === 4 ? 4 : 5;
    if (partial.finaleResetScores !== undefined) s.finaleResetScores = Boolean(partial.finaleResetScores);
    if (partial.mirrorImagesToPlayers !== undefined) s.mirrorImagesToPlayers = Boolean(partial.mirrorImagesToPlayers);
    if (partial.autoRevealOnTimeout !== undefined) s.autoRevealOnTimeout = Boolean(partial.autoRevealOnTimeout);
    if (partial.autoAdvanceDelaySec !== undefined) {
      const val = Number(partial.autoAdvanceDelaySec);
      s.autoAdvanceDelaySec = Number.isFinite(val) ? Math.max(0, Math.min(15, val)) : 0;
    }
    if (partial.fastAdvanceWhenAllAnswered !== undefined) {
      s.fastAdvanceWhenAllAnswered = Boolean(partial.fastAdvanceWhenAllAnswered);
    }
    if (partial.roundTimers) {
      for (const [r, val] of Object.entries(partial.roundTimers)) {
        const sec = Math.max(5, Math.min(120, Number(val) || 30));
        s.roundTimers[r] = sec;
      }
    }
    if (partial.roundPoints) {
      for (const [r, val] of Object.entries(partial.roundPoints)) {
        s.roundPoints[r] = Math.max(10, Number(val) || 100);
      }
    }
    if (partial.speedBonusMax) {
      for (const [r, val] of Object.entries(partial.speedBonusMax)) {
        s.speedBonusMax[r] = Math.max(0, Number(val) || 0);
      }
    }
    this.saveState();
    return s;
  }

  // --- State Projections (Security boundary!) ---
  getVoteStats(questionId) {
    const qAnswers = this.state.answers[questionId] || {};
    const counts = {};
    for (const opt of this.state.activeOptions) {
      counts[opt.slot] = 0;
    }
    let total = 0;
    for (const ans of Object.values(qAnswers)) {
      if (counts[ans.choice] !== undefined) {
        counts[ans.choice] += 1;
      }
      total += 1;
    }
    return { counts, total };
  }

  getPublicState() {
    const activeQ = this.questions.find((q) => q.id === this.state.activeQuestionId) || null;
    const isReveal = this.state.phase === 'REVEAL';
    const isFinale = this.state.currentRound === 4 || this.state.phase === 'FINALE_PODIUM';
    const leaderboard = this.getSortedPlayers({ finaleOnly: this.state.phase === 'FINALE_PODIUM' });

    const eligibleCount = Object.values(this.state.players).filter(
      (p) => (this.state.currentRound === 4 ? p.qualifiedForFinale : true)
    ).length;

    const voteStats = activeQ ? this.getVoteStats(activeQ.id) : { counts: {}, total: 0 };

    const roundTotals = {
      1: this.getRoundQuestions(1).length,
      2: this.getRoundQuestions(2).length,
      3: this.getRoundQuestions(3).length,
      4: this.getRoundQuestions(4).length,
    };

    const roundCompleted = {
      1: this.getRoundQuestions(1).filter((q) => this.state.completedQuestionIds.includes(q.id)).length,
      2: this.getRoundQuestions(2).filter((q) => this.state.completedQuestionIds.includes(q.id)).length,
      3: this.getRoundQuestions(3).filter((q) => this.state.completedQuestionIds.includes(q.id)).length,
      4: this.getRoundQuestions(4).filter((q) => this.state.completedQuestionIds.includes(q.id)).length,
    };

    return {
      serverTime: Date.now(),
      phase: this.state.phase,
      currentRound: this.state.currentRound,
      isFinale,
      questionStartedAt: this.state.questionStartedAt,
      questionEndsAt: this.state.questionEndsAt,
      questionDurationSec: this.state.questionDurationSec,
      timerExpired: this.state.timerExpired,
      roundAutoRun: Boolean(this.state.roundAutoRun),
      roundAutoNextAt: this.state.roundAutoNextAt,
      roundAutoFinishPhase: this.state.roundAutoFinishPhase,
      eligibleCount,
      answeredCount: voteStats.total,
      voteCounts: isReveal ? voteStats.counts : null,
      roundTotals,
      roundCompleted,
      settings: {
        finalistCount: this.state.settings.finalistCount,
        finaleResetScores: this.state.settings.finaleResetScores,
        mirrorImagesToPlayers: this.state.settings.mirrorImagesToPlayers,
      },
      activeQuestion: activeQ
        ? {
            id: activeQ.id,
            round: activeQ.round,
            type: activeQ.type,
            prompt: activeQ.prompt,
            imageUrl: activeQ.type === 'binary' ? activeQ.imageUrl : null,
            options: this.state.activeOptions,
            correctSlot: isReveal ? this.state.activeCorrectSlot : null,
            explanation: isReveal ? activeQ.explanation : null,
          }
        : null,
      leaderboard,
      totalPlayers: Object.keys(this.state.players).length,
      connectedPlayers: Object.values(this.state.players).filter((p) => p.connected).length,
    };
  }

  getPlayerPayload(playerId) {
    const player = this.state.players[playerId] || null;
    if (!player) return null;
    const qId = this.state.activeQuestionId;
    const myAnswer = qId && this.state.answers[qId] ? this.state.answers[qId][playerId] || null : null;
    return {
      profile: player,
      myAnswer,
    };
  }

  getAdminState() {
    const publicState = this.getPublicState();
    const activeQ = this.questions.find((q) => q.id === this.state.activeQuestionId) || null;
    const voteStats = activeQ ? this.getVoteStats(activeQ.id) : { counts: {}, total: 0 };
    const qAnswers = activeQ ? this.state.answers[activeQ.id] || {} : {};

    return {
      ...publicState,
      settings: this.state.settings,
      questions: this.questions,
      completedQuestionIds: this.state.completedQuestionIds,
      adminLiveStats: {
        correctSlot: this.state.activeCorrectSlot,
        voteCounts: voteStats.counts,
        answeredPlayerIds: Object.keys(qAnswers),
      },
    };
  }
}

module.exports = {
  GameStore,
  UPLOADS_DIR,
};
