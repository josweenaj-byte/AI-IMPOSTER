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
const ADMIN_PIN = process.env.ADMIN_PIN || 'admin123';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 10000,
});

const store = new GameStore();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, phase: store.state.phase, players: Object.keys(store.state.players).length });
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

// Network + QR info for Big Screen lobby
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
    const joinUrl = isValidPublicOrigin
      ? rawOrigin
      : isLocalhost
      ? `http://${lanIp}:${PORT}`
      : `${protocol}://${hostHeader}`;
    const qrDataUrl = await QRCode.toDataURL(joinUrl, {
      margin: 2,
      width: 320,
      color: { dark: '#050811', light: '#FFFFFF' },
    });
    res.json({ joinUrl, lanIp, port: PORT, qrDataUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin auth middleware
function requireAdmin(req, res, next) {
  const pin = req.headers['x-admin-pin'] || req.query.pin;
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Invalid Admin PIN' });
  }
  next();
}

app.post('/api/admin/verify', (req, res) => {
  const { pin } = req.body || {};
  if (pin === ADMIN_PIN) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: 'Incorrect Admin PIN' });
});

// Upload image(s) for questions
app.post('/api/admin/upload', requireAdmin, upload.array('images', 8), (req, res) => {
  const files = (req.files || []).map((f) => ({
    url: `/uploads/${f.filename}`,
    size: f.size,
  }));
  res.json({ files });
});

// Admin REST endpoints for Question Bank management
app.post('/api/admin/questions', requireAdmin, (req, res) => {
  try {
    const q = store.addQuestion(req.body);
    broadcastAll();
    res.json({ question: q });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
  const ok = store.deleteQuestion(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Question not found' });
  broadcastAll();
  res.json({ ok: true });
});

app.post('/api/admin/questions/shuffle/:round', requireAdmin, (req, res) => {
  try {
    store.shuffleRoundOrder(req.params.round);
    broadcastAll();
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/questions/clear-demo', requireAdmin, (req, res) => {
  store.clearDemoQuestions();
  broadcastAll();
  res.json({ ok: true });
});

app.post('/api/admin/questions/restore-demo', requireAdmin, (req, res) => {
  store.restoreDemoQuestions();
  broadcastAll();
  res.json({ ok: true });
});

// Broadcast helpers
function broadcastAll() {
  const pubState = store.getPublicState();
  io.to('public').emit('game:state', pubState);
  io.to('admin').emit('admin:state', store.getAdminState());

  // Push personal updates to each connected player socket
  for (const player of Object.values(store.state.players)) {
    if (player.connected) {
      const payload = store.getPlayerPayload(player.id);
      io.to(`player:${player.id}`).emit('player:me', payload);
    }
  }
}

// Timer watcher for active questions
setInterval(() => {
  if (store.state.phase === 'QUESTION' && !store.state.timerExpired && store.state.questionEndsAt) {
    if (Date.now() >= store.state.questionEndsAt) {
      store.markTimerExpired();
      if (store.state.settings.autoRevealOnTimeout) {
        store.revealActiveQuestion();
      }
      broadcastAll();
    }
  }
}, 400);

// Socket.IO connection handling
io.on('connection', (socket) => {
  socket.join('public');
  socket.emit('game:state', store.getPublicState());

  socket.on('player:reconnect', ({ playerId }, cb) => {
    try {
      const profile = store.reconnectPlayerById(playerId);
      if (!profile) {
        if (cb) cb({ ok: false, error: 'Profile not found' });
        return;
      }
      socket.data.playerId = profile.id;
      socket.join(`player:${profile.id}`);
      broadcastAll();
      if (cb) cb({ ok: true, ...store.getPlayerPayload(profile.id) });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  });

  socket.on('player:join', ({ playerId, name, avatar }, cb) => {
    try {
      const profile = store.registerOrReconnectPlayer({ playerId, name, avatar });
      socket.data.playerId = profile.id;
      socket.join(`player:${profile.id}`);
      broadcastAll();
      if (cb) cb({ ok: true, ...store.getPlayerPayload(profile.id) });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  });

  socket.on('player:answer', ({ choice }, cb) => {
    try {
      const playerId = socket.data.playerId;
      if (!playerId) throw new Error('Join with a profile first');
      const record = store.submitAnswer(playerId, choice);
      broadcastAll();
      if (cb) cb({ ok: true, myAnswer: record });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  });

  // Admin Socket Actions
  socket.on('admin:auth', ({ pin }, cb) => {
    if (pin !== ADMIN_PIN) {
      if (cb) cb({ ok: false, error: 'Invalid Admin PIN' });
      return;
    }
    socket.data.isAdmin = true;
    socket.join('admin');
    socket.emit('admin:state', store.getAdminState());
    if (cb) cb({ ok: true });
  });

  const adminGuard = (handler) => (payload = {}, cb) => {
    if (!socket.data.isAdmin) {
      if (cb) cb({ ok: false, error: 'Unauthorized' });
      return;
    }
    try {
      handler(payload);
      broadcastAll();
      if (cb) cb({ ok: true });
    } catch (err) {
      if (cb) cb({ ok: false, error: err.message });
    }
  };

  socket.on('admin:start_question', adminGuard(({ questionId }) => store.startQuestion(questionId)));
  socket.on('admin:next_question', adminGuard(({ round }) => store.startNextQuestion(round)));
  socket.on('admin:reveal', adminGuard(() => store.revealActiveQuestion()));
  socket.on('admin:show_leaderboard', adminGuard(() => store.showLeaderboard()));
  socket.on('admin:qualify_finalists', adminGuard(({ count }) => store.qualifyTopFinalists(count)));
  socket.on('admin:toggle_qualify', adminGuard(({ playerId }) => store.togglePlayerQualification(playerId)));
  socket.on('admin:show_podium', adminGuard(() => store.showFinalePodium()));
  socket.on('admin:return_lobby', adminGuard(() => store.returnToLobby()));
  socket.on('admin:reset_game', adminGuard(({ keepPlayers }) => store.resetGame({ keepPlayers })));
  socket.on('admin:kick_player', adminGuard(({ playerId }) => store.removePlayer(playerId)));
  socket.on('admin:update_settings', adminGuard(({ settings }) => store.updateSettings(settings)));
  socket.on('admin:force_expire_timer', adminGuard(() => store.markTimerExpired()));

  socket.on('disconnect', () => {
    if (socket.data.playerId) {
      store.setPlayerDisconnected(socket.data.playerId);
      broadcastAll();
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
  console.log(`   Participant URL : http://${lanIp}:${PORT}`);
  console.log(`   Big Screen URL  : http://${lanIp}:${PORT}/screen`);
  console.log(`   Admin Panel URL : http://localhost:${PORT}/admin`);
  console.log(`   Admin PIN       : ${ADMIN_PIN}`);
  console.log('==================================================\n');
});
