const express = require('express');
const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');
const multer = require('multer');
const QRCode = require('qrcode');
const { Server } = require('socket.io');
const { GameStore, UPLOADS_DIR } = require('./store');
const { DEMO_ASSETS } = require('./seed');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_USER = process.env.ADMIN_USER || 'cocomelon';
const ADMIN_PIN = process.env.ADMIN_PIN || '27beachhack';

const ARENA_CONFIG = {
  live: {
    joinPath: '/play-8m4k2v',
    screenPath: '/stage-4p8w6z',
    code: '8M4K2V',
  },
  test: {
    joinPath: '/play-t3n7q5',
    screenPath: '/stage-t5r3n9',
    code: 'T3N7Q5',
  },
};
const ADMIN_ROUTE = '/gate-9x7m2k';

function normalizeArena(value) {
  return value === 'test' ? 'test' : 'live';
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 10000,
});

const stores = {
  live: new GameStore('live'),
  test: new GameStore('test'),
};

function getStore(arena) {
  return stores[normalizeArena(arena)];
}

app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'x-admin-user', 'x-admin-pin', 'x-arena'],
  })
);
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    live: {
      phase: stores.live.state.phase,
      players: Object.keys(stores.live.state.players).length,
    },
    test: {
      phase: stores.test.state.phase,
      players: Object.keys(stores.test.state.players).length,
    },
  });
});

// Anonymized upload storage: strips original filename to eliminate any pattern/clue
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext) ? ext : '.png';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1h' }));

// Serve neutral demo SVG assets
app.get('/api/demo-asset/:assetId.svg', (req, res) => {
  const svg = DEMO_ASSETS.get(req.params.assetId);
  if (!svg) return res.status(404).send('Not found');
  res.setHeader('Content-Type', 'image/svg+xml');
  res.send(svg);
});

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, address: net.address });
      }
    }
  }
  const preferred = candidates.find(
    (c) => c.address.startsWith('192.168.') || c.address.startsWith('10.') || c.address.startsWith('172.')
  );
  return (preferred || candidates[0] || { address: 'localhost' }).address;
}

// Network + QR info for Big Screen lobby and Admin panel
app.get('/api/network-info', async (req, res) => {
  try {
    const lanIp = getLanIp();
    const hostHeader = req.headers.host || `${lanIp}:${PORT}`;
    const isLocalhost = hostHeader.startsWith('localhost') || hostHeader.startsWith('127.0.0.1');
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin.trim() : '';
    const isValidPublicOrigin =
      /^https?:\/\/[^/\s]+$/i.test(rawOrigin) &&
      !rawOrigin.includes('localhost') &&
      !rawOrigin.includes('127.0.0.1');
    const baseOrigin = isValidPublicOrigin
      ? rawOrigin.replace(/\/+$/, '')
      : isLocalhost
      ? `http://${lanIp}:${PORT}`
      : `${protocol}://${hostHeader}`;

    const liveJoinUrl = `${baseOrigin}/?code=${ARENA_CONFIG.live.code}`;
    const testJoinUrl = `${baseOrigin}/?code=${ARENA_CONFIG.test.code}`;
    const liveDirectUrl = `${baseOrigin}${ARENA_CONFIG.live.joinPath}`;
    const testDirectUrl = `${baseOrigin}${ARENA_CONFIG.test.joinPath}`;

    const [liveQrDataUrl, testQrDataUrl] = await Promise.all([
      QRCode.toDataURL(liveJoinUrl, {
        margin: 2,
        width: 320,
        color: { dark: '#050811', light: '#FFFFFF' },
      }),
      QRCode.toDataURL(testJoinUrl, {
        margin: 2,
        width: 320,
        color: { dark: '#050811', light: '#FFFFFF' },
      }),
    ]);

    const liveInfo = {
      arena: 'live',
      joinUrl: liveJoinUrl,
      directJoinUrl: liveDirectUrl,
      code: ARENA_CONFIG.live.code,
      qrDataUrl: liveQrDataUrl,
    };
    const testInfo = {
      arena: 'test',
      joinUrl: testJoinUrl,
      directJoinUrl: testDirectUrl,
      code: ARENA_CONFIG.test.code,
      qrDataUrl: testQrDataUrl,
    };

    const requestedArena = normalizeArena(req.query.arena);
    const activeInfo = requestedArena === 'test' ? testInfo : liveInfo;

    res.json({
      joinUrl: activeInfo.joinUrl,
      code: activeInfo.code,
      qrDataUrl: activeInfo.qrDataUrl,
      live: liveInfo,
      test: testInfo,
      lanIp,
      port: PORT,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin auth middleware
function requireAdmin(req, res, next) {
  const user = req.headers['x-admin-user'] || req.query.user;
  const pin = req.headers['x-admin-pin'] || req.query.pin;
  if (user !== ADMIN_USER || pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Invalid admin credentials' });
  }
  next();
}

app.post('/api/admin/verify', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PIN) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: 'Invalid username or password' });
});

// Upload image(s) for questions
app.post('/api/admin/upload', requireAdmin, upload.array('images', 8), (req, res) => {
  const files = (req.files || []).map((f) => ({
    url: `/uploads/${f.filename}`,
    size: f.size,
  }));
  res.json({ files });
});

// Admin REST endpoints for Question Bank management (scoped by arena)
app.post('/api/admin/questions', requireAdmin, (req, res) => {
  try {
    const arena = normalizeArena(req.headers['x-arena'] || req.query.arena || req.body?.arena);
    const arenaStore = getStore(arena);
    const q = arenaStore.addQuestion(req.body);
    broadcastAll(arena);
    res.json({ question: q });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
  const arena = normalizeArena(req.headers['x-arena'] || req.query.arena);
  const arenaStore = getStore(arena);
  const ok = arenaStore.deleteQuestion(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Question not found' });
  broadcastAll(arena);
  res.json({ ok: true });
});

app.post('/api/admin/questions/shuffle/:round', requireAdmin, (req, res) => {
  try {
    const arena = normalizeArena(req.headers['x-arena'] || req.query.arena);
    const arenaStore = getStore(arena);
    arenaStore.shuffleRoundOrder(req.params.round);
    broadcastAll(arena);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/questions/clear-demo', requireAdmin, (req, res) => {
  const arena = normalizeArena(req.headers['x-arena'] || req.query.arena);
  const arenaStore = getStore(arena);
  arenaStore.clearDemoQuestions();
  broadcastAll(arena);
  res.json({ ok: true });
});

app.post('/api/admin/questions/restore-demo', requireAdmin, (req, res) => {
  const arena = normalizeArena(req.headers['x-arena'] || req.query.arena);
  const arenaStore = getStore(arena);
  arenaStore.restoreDemoQuestions();
  broadcastAll(arena);
  res.json({ ok: true });
});

app.post('/api/admin/sync-questions-to-test', requireAdmin, (req, res) => {
  try {
    stores.test.replaceQuestions(stores.live.state.questions);
    broadcastAll('test');
    res.json({ ok: true, count: stores.test.state.questions.length });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Broadcast helpers (scoped per arena)
function broadcastAll(arena = 'live') {
  const normalized = normalizeArena(arena);
  const arenaStore = getStore(normalized);
  const pubState = arenaStore.getPublicState();
  io.to(`public:${normalized}`).emit('game:state', pubState);
  io.to(`admin:${normalized}`).emit('admin:state', arenaStore.getAdminState());

  // Push personal updates to each connected player socket in this arena
  for (const player of Object.values(arenaStore.state.players)) {
    if (player.connected) {
      const payload = arenaStore.getPlayerPayload(player.id);
      io.to(`player:${normalized}:${player.id}`).emit('player:me', payload);
    }
  }
}

function advanceAutoRoundStep(arenaStore) {
  const { roundAutoFinishPhase, currentRound } = arenaStore.state;
  if (roundAutoFinishPhase === 'FINALE_PODIUM') {
    arenaStore.showFinalePodium();
  } else if (roundAutoFinishPhase === 'LEADERBOARD') {
    arenaStore.showLeaderboard();
  } else {
    try {
      arenaStore.startNextQuestion(currentRound, { keepAutoRun: true });
    } catch {
      arenaStore.showLeaderboard();
    }
  }
}

// Timer watcher for active questions & auto-advancing rounds across both arenas
setInterval(() => {
  const now = Date.now();
  for (const arena of ['live', 'test']) {
    const arenaStore = getStore(arena);
    const { phase, timerExpired, questionEndsAt, roundAutoRun, roundAutoNextAt, settings } =
      arenaStore.state;

    if (phase === 'QUESTION' && !timerExpired && questionEndsAt) {
      const timeIsUp = now >= questionEndsAt;
      const allAnsweredFast =
        Boolean(roundAutoRun) &&
        Boolean(settings.fastAdvanceWhenAllAnswered) &&
        arenaStore.areAllConnectedEligibleAnswered() &&
        now - (arenaStore.state.questionStartedAt || now) >= 300;

      if (timeIsUp || allAnsweredFast) {
        arenaStore.markTimerExpired();
        if (settings.autoRevealOnTimeout || roundAutoRun) {
          arenaStore.revealActiveQuestion();
          if (arenaStore.state.roundAutoRun && (!arenaStore.state.roundAutoNextAt || now >= arenaStore.state.roundAutoNextAt)) {
            advanceAutoRoundStep(arenaStore);
          }
        }
        broadcastAll(arena);
      }
    } else if (phase === 'REVEAL' && roundAutoRun && roundAutoNextAt && now >= roundAutoNextAt) {
      advanceAutoRoundStep(arenaStore);
      broadcastAll(arena);
    }
  }
}, 200);

function joinSocketArena(socket, nextArena) {
  const target = normalizeArena(nextArena);
  const prev = socket.data.arena;
  if (prev && prev !== target) {
    socket.leave(`public:${prev}`);
    socket.leave(`admin:${prev}`);
    if (socket.data.playerId) {
      socket.leave(`player:${prev}:${socket.data.playerId}`);
      getStore(prev).setPlayerDisconnected(socket.data.playerId);
      socket.data.playerId = null;
      broadcastAll(prev);
    }
  }
  socket.data.arena = target;
  socket.join(`public:${target}`);
  socket.emit('game:state', getStore(target).getPublicState());
  if (socket.data.isAdmin) {
    socket.join(`admin:${target}`);
    socket.emit('admin:state', getStore(target).getAdminState());
  }
}

// Socket.IO connection handling
io.on('connection', (socket) => {
  joinSocketArena(socket, 'live');

  socket.on('arena:join', ({ arena } = {}, cb) => {
    const target = normalizeArena(arena);
    joinSocketArena(socket, target);
    if (cb) cb({ ok: true, arena: target });
  });

  socket.on('player:reconnect', ({ playerId, arena } = {}, cb) => {
    try {
      const target = arena ? normalizeArena(arena) : normalizeArena(socket.data.arena);
      if (target !== socket.data.arena) {
        joinSocketArena(socket, target);
      }
      const arenaStore = getStore(target);
      const profile = arenaStore.reconnectPlayerById(playerId);
      if (!profile) {
        if (cb) cb({ ok: false, error: 'Profile not found' });
        return;
      }
      socket.data.playerId = profile.id;
      socket.join(`player:${target}:${profile.id}`);
      broadcastAll(target);
      if (cb) cb({ ok: true, ...arenaStore.getPlayerPayload(profile.id) });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  });

  socket.on('player:join', ({ playerId, name, avatar, arena } = {}, cb) => {
    try {
      const target = arena ? normalizeArena(arena) : normalizeArena(socket.data.arena);
      if (target !== socket.data.arena) {
        joinSocketArena(socket, target);
      }
      const arenaStore = getStore(target);
      const profile = arenaStore.registerOrReconnectPlayer({ playerId, name, avatar });
      socket.data.playerId = profile.id;
      socket.join(`player:${target}:${profile.id}`);
      broadcastAll(target);
      if (cb) cb({ ok: true, ...arenaStore.getPlayerPayload(profile.id) });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  });

  socket.on('player:answer', ({ choice } = {}, cb) => {
    try {
      const target = normalizeArena(socket.data.arena);
      const arenaStore = getStore(target);
      const playerId = socket.data.playerId;
      if (!playerId) throw new Error('Join with a profile first');
      const record = arenaStore.submitAnswer(playerId, choice);
      broadcastAll(target);
      if (cb) cb({ ok: true, myAnswer: record });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  });

  // Admin Socket Actions
  socket.on('admin:auth', ({ username, password, arena } = {}, cb) => {
    if (username !== ADMIN_USER || password !== ADMIN_PIN) {
      if (cb) cb({ ok: false, error: 'Invalid username or password' });
      return;
    }
    socket.data.isAdmin = true;
    const target = arena ? normalizeArena(arena) : normalizeArena(socket.data.arena);
    joinSocketArena(socket, target);
    if (cb) cb({ ok: true, arena: target });
  });

  socket.on('admin:select_arena', ({ arena } = {}, cb) => {
    if (!socket.data.isAdmin) {
      if (cb) cb({ ok: false, error: 'Unauthorized' });
      return;
    }
    const target = normalizeArena(arena);
    joinSocketArena(socket, target);
    if (cb) cb({ ok: true, arena: target });
  });

  const adminGuard = (handler) => (payload = {}, cb) => {
    if (!socket.data.isAdmin) {
      if (cb) cb({ ok: false, error: 'Unauthorized' });
      return;
    }
    try {
      const target = payload?.arena ? normalizeArena(payload.arena) : normalizeArena(socket.data.arena);
      const arenaStore = getStore(target);
      handler(arenaStore, payload);
      broadcastAll(target);
      if (cb) cb({ ok: true });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  };

  socket.on('admin:start_round', adminGuard((s, { round }) => s.startRound(round)));
  socket.on('admin:skip_question', adminGuard((s) => s.skipToNextQuestion()));
  socket.on('admin:stop_auto_round', adminGuard((s) => s.stopAutoRun()));
  socket.on('admin:start_question', adminGuard((s, { questionId }) => s.startQuestion(questionId)));
  socket.on('admin:next_question', adminGuard((s, { round }) => s.startNextQuestion(round)));
  socket.on('admin:reveal', adminGuard((s) => s.revealActiveQuestion()));
  socket.on('admin:show_leaderboard', adminGuard((s) => s.showLeaderboard()));
  socket.on('admin:qualify_finalists', adminGuard((s, { count }) => s.qualifyTopFinalists(count)));
  socket.on('admin:toggle_qualify', adminGuard((s, { playerId }) => s.togglePlayerQualification(playerId)));
  socket.on('admin:show_podium', adminGuard((s) => s.showFinalePodium()));
  socket.on('admin:return_lobby', adminGuard((s) => s.returnToLobby()));
  socket.on('admin:reset_game', adminGuard((s, { keepPlayers }) => s.resetGame({ keepPlayers })));
  socket.on('admin:kick_player', adminGuard((s, { playerId }) => s.removePlayer(playerId)));
  socket.on('admin:update_settings', adminGuard((s, { settings }) => s.updateSettings(settings)));
  socket.on('admin:force_expire_timer', adminGuard((s) => s.markTimerExpired()));

  socket.on('disconnect', () => {
    if (socket.data.playerId) {
      const target = normalizeArena(socket.data.arena);
      getStore(target).setPlayerDisconnected(socket.data.playerId);
      broadcastAll(target);
    }
  });
});

// Serve built React frontend in production
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/socket.io/')) {
      return next();
    }
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanIp();
  console.log('\n==================================================');
  console.log('   AI IMPOSTER — LIVE MULTIPLAYER ARENA SERVER');
  console.log('==================================================');
  console.log(`   Live Join URL   : http://${lanIp}:${PORT}${ARENA_CONFIG.live.joinPath} (Code: ${ARENA_CONFIG.live.code})`);
  console.log(`   Test Join URL   : http://${lanIp}:${PORT}${ARENA_CONFIG.test.joinPath} (Code: ${ARENA_CONFIG.test.code})`);
  console.log(`   Live Screen URL : http://${lanIp}:${PORT}${ARENA_CONFIG.live.screenPath}`);
  console.log(`   Test Screen URL : http://${lanIp}:${PORT}${ARENA_CONFIG.test.screenPath}`);
  console.log(`   Admin Panel URL : http://localhost:${PORT}${ADMIN_ROUTE}`);
  console.log(`   Admin User      : ${ADMIN_USER}`);
  console.log('==================================================\n');
});
