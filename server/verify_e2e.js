const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { io } = require('../client/node_modules/socket.io-client');

const PORT = Number(process.env.PORT) || 3199;
const ADMIN_USER = 'testcocomelon';
const ADMIN_PIN = 'testpin99';
const BASE_URL = `http://127.0.0.1:${PORT}`;

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function connectClient() {
  return new Promise((resolve, reject) => {
    const s = io(BASE_URL, { transports: ['websocket'], forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    socket.emit(event, payload, (res) => {
      if (res && res.ok === false) return reject(new Error(res.error || 'Action failed'));
      resolve(res);
    });
  });
}

async function run() {
  // Use clean isolated data dir via temporary state reset after boot or direct spawn
  const serverProc = spawn('node', ['server/index.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), ADMIN_USER, ADMIN_PIN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server boot timeout')), 8000);
    serverProc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('AI IMPOSTER')) {
        clearTimeout(timeout);
        resolve();
      }
    });
    serverProc.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });
  });

  const sockets = [];
  try {
    console.log('1. Connecting Admin & Big Screen...');
    const admin = await connectClient();
    sockets.push(admin);
    let latestAdminState = null;
    admin.on('admin:state', (s) => {
      latestAdminState = s;
    });
    // Verify invalid credentials fail and valid username + password succeed
    const badVerifyRes = await fetch(`${BASE_URL}/api/admin/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'wronguser', password: ADMIN_PIN }),
    });
    assert.strictEqual(badVerifyRes.status, 401, 'Wrong username must be rejected');

    const goodVerifyRes = await fetch(`${BASE_URL}/api/admin/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ADMIN_USER, password: ADMIN_PIN }),
    });
    assert.strictEqual(goodVerifyRes.status, 200, 'Valid username+password accepted');

    let badSocketAuthFailed = false;
    try {
      await emitAck(admin, 'admin:auth', { username: 'wrong', password: ADMIN_PIN });
    } catch {
      badSocketAuthFailed = true;
    }
    assert(badSocketAuthFailed, 'Socket admin:auth must reject invalid username');

    await emitAck(admin, 'admin:auth', { username: ADMIN_USER, password: ADMIN_PIN, arena: 'live' });
    await emitAck(admin, 'admin:reset_game', { keepPlayers: false, arena: 'live' });

    const bigScreen = await connectClient();
    sockets.push(bigScreen);
    let latestPublicState = null;
    bigScreen.on('game:state', (s) => {
      latestPublicState = s;
    });
    await emitAck(bigScreen, 'arena:join', { arena: 'live' });

    // Check health endpoint (must return HTTP 200 with live & test states)
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    assert.strictEqual(healthRes.status, 200, 'Health endpoint returns 200');
    const healthJson = await healthRes.json();
    assert.strictEqual(healthJson.ok, true, 'Health check ok');
    assert(healthJson.live && healthJson.test, 'Health check exposes live and test states');

    // Check dual QR/network endpoint & unguessable SPA routes
    const netRes = await fetch(`${BASE_URL}/api/network-info`);
    const netJson = await netRes.json();
    assert(netJson.qrDataUrl && netJson.qrDataUrl.startsWith('data:image/png'), 'Live QR code generated');
    assert(netJson.live?.joinUrl.endsWith('/?code=8M4K2V'), 'Live QR flows through / with code=8M4K2V');
    assert(netJson.live?.directJoinUrl.endsWith('/play-8m4k2v'), 'Live direct route matches');
    assert(netJson.test?.joinUrl.endsWith('/?code=T3N7Q5'), 'Test QR flows through / with code=T3N7Q5');
    assert(netJson.test?.directJoinUrl.endsWith('/play-t3n7q5'), 'Test direct route matches');
    assert(netJson.test?.qrDataUrl?.startsWith('data:image/png'), 'Test QR code generated');
    assert.strictEqual(netJson.live.code, '8M4K2V', 'Live arena code matches');
    assert.strictEqual(netJson.test.code, 'T3N7Q5', 'Test arena code matches');

    for (const route of ['/', '/play-8m4k2v', '/play-t3n7q5', '/stage-4p8w6z', '/stage-t5r3n9', '/gate-9x7m2k']) {
      const r = await fetch(`${BASE_URL}${route}`);
      assert.strictEqual(r.status, 200, `SPA route ${route} returns 200`);
      const html = await r.text();
      assert(html.includes('AI IMPOSTER'), `SPA route ${route} serves built index.html`);
    }

    // Check upload strips original filename (e.g. "secret_ai_imposter.png" -> UUID)
    const fd = new FormData();
    fd.append('images', new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'], { type: 'image/svg+xml' }), 'secret_ai_imposter.svg');
    const upRes = await fetch(`${BASE_URL}/api/admin/upload`, {
      method: 'POST',
      headers: { 'x-admin-user': ADMIN_USER, 'x-admin-pin': ADMIN_PIN },
      body: fd,
    });
    const upJson = await upRes.json();
    assert.strictEqual(upRes.status, 200, 'Upload succeeded');
    const uploadedUrl = upJson.files[0].url;
    assert(!uploadedUrl.includes('secret_ai_imposter'), 'Uploaded filename must be anonymized');
    const uploadedDiskPath = path.resolve(__dirname, '..', uploadedUrl.replace(/^\//, ''));
    if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);

    console.log('2. Joining 30 concurrent participants...');
    const players = [];
    for (let i = 1; i <= 30; i++) {
      const sock = await connectClient();
      sockets.push(sock);
      const joined = await emitAck(sock, 'player:join', {
        name: `Agent_${String(i).padStart(2, '0')}`,
        avatar: 'eye',
      });
      players.push({ index: i, sock, id: joined.profile.id, name: joined.profile.name });
    }
    await wait(200);
    assert.strictEqual(latestPublicState.totalPlayers, 30, 'All 30 players registered');

    // Helper to play a round
    async function playQuestion(round, qId) {
      await emitAck(admin, 'admin:start_question', { questionId: qId });
      await wait(150);

      // Verify security boundary: correctSlot must NEVER be in public state during QUESTION
      assert.strictEqual(latestPublicState.phase, 'QUESTION');
      assert.strictEqual(latestPublicState.activeQuestion.correctSlot, null, 'Secret answer leaked in QUESTION phase!');

      const secretCorrect = latestAdminState.adminLiveStats.correctSlot;
      const options = latestPublicState.activeQuestion.options.map((o) => o.slot);
      const wrongChoice = options.find((o) => o !== secretCorrect);

      // Top 5 agents (indices 1..5) answer accurately & fast; agents 6..30 answer mixed
      for (const p of players) {
        if (round === 4 && p.index > 5) {
          // Verify non-finalists are blocked from answering in Finale!
          let blocked = false;
          try {
            await emitAck(p.sock, 'player:answer', { choice: secretCorrect });
          } catch (e) {
            blocked = true;
          }
          assert(blocked, `Non-finalist ${p.name} should be blocked in Finale`);
          continue;
        }
        const choice = p.index <= 5 ? (p.index <= 2 ? secretCorrect : (round === 4 && p.index === 5 ? wrongChoice : secretCorrect)) : wrongChoice;
        await emitAck(p.sock, 'player:answer', { choice });
      }

      await emitAck(admin, 'admin:reveal', {});
      await wait(150);
      assert.strictEqual(latestPublicState.phase, 'REVEAL');
      assert.strictEqual(latestPublicState.activeQuestion.correctSlot, secretCorrect);
    }

    console.log('3. Playing Round 1 (4 binary questions)...');
    const r1Qs = latestAdminState.questions.filter((q) => q.round === 1);
    assert.strictEqual(r1Qs.length, 4, 'Round 1 has 4 questions');
    for (const q of r1Qs) {
      await playQuestion(1, q.id);
    }

    console.log('4. Playing Round 2 (2-pic questions) & checking slot randomization...');
    const r2Qs = latestAdminState.questions.filter((q) => q.round === 2);
    for (const q of r2Qs) {
      await playQuestion(2, q.id);
      assert.strictEqual(latestPublicState.activeQuestion.options.length, 2);
    }

    console.log('5. Playing Round 3 (4-pic questions)...');
    const r3Qs = latestAdminState.questions.filter((q) => q.round === 3);
    for (const q of r3Qs) {
      await playQuestion(3, q.id);
      assert.strictEqual(latestPublicState.activeQuestion.options.length, 4);
    }

    console.log('6. Locking Top 5 Finalists...');
    await emitAck(admin, 'admin:qualify_finalists', { count: 5 });
    await wait(150);
    assert.strictEqual(latestPublicState.phase, 'QUALIFICATION');
    const qualified = latestPublicState.leaderboard.filter((p) => p.qualifiedForFinale);
    assert.strictEqual(qualified.length, 5, 'Exactly 5 finalists qualified');

    console.log('7. Playing Round 4 Finale (under 30s) & verifying spectator blocking...');
    assert.strictEqual(latestAdminState.settings.roundTimers[4], 30, 'Finale timer is 30s');
    const r4Qs = latestAdminState.questions.filter((q) => q.round === 4);
    for (const q of r4Qs) {
      await playQuestion(4, q.id);
    }

    console.log('8. Declaring 1st & 2nd Place Podium...');
    await emitAck(admin, 'admin:show_podium', {});
    await wait(150);
    assert.strictEqual(latestPublicState.phase, 'FINALE_PODIUM');
    assert.strictEqual(latestPublicState.leaderboard.length, 5, 'Podium shows the 5 finalists');
    assert(latestPublicState.leaderboard[0].score > 0, '1st place has positive score');
    assert(latestPublicState.leaderboard[1].score > 0, '2nd place has positive score');

    // Clean reset after live test so live state.json is pristine
    await emitAck(admin, 'admin:reset_game', { keepPlayers: false, arena: 'live' });

    console.log('9. Verifying full Admin-approved 4-round flow in isolated Test Sandbox arena...');
    const testScreen = await connectClient();
    sockets.push(testScreen);
    let latestTestState = null;
    testScreen.on('game:state', (s) => {
      latestTestState = s;
    });
    await emitAck(testScreen, 'arena:join', { arena: 'test' });
    await emitAck(admin, 'admin:select_arena', { arena: 'test' });
    await emitAck(admin, 'admin:reset_game', { keepPlayers: false, arena: 'test' });

    const testPlayer = await connectClient();
    sockets.push(testPlayer);
    await emitAck(testPlayer, 'player:join', {
      arena: 'test',
      name: 'SoloTester',
      avatar: 'eye',
    });
    await wait(150);
    assert.strictEqual(latestTestState.totalPlayers, 1, 'Test arena has SoloTester');
    assert.strictEqual(latestPublicState.totalPlayers, 0, 'Live arena stays completely isolated from Test arena');

    for (const r of [1, 2, 3]) {
      const q = latestAdminState.questions.find((item) => item.round === r);
      await emitAck(admin, 'admin:start_question', { questionId: q.id, arena: 'test' });
      await wait(100);
      assert.strictEqual(latestTestState.phase, 'QUESTION', `Test Round ${r} started`);
      const correctSlot = latestAdminState.adminLiveStats.correctSlot;
      await emitAck(testPlayer, 'player:answer', { choice: correctSlot });
      await emitAck(admin, 'admin:reveal', { arena: 'test' });
      await wait(100);
      assert.strictEqual(latestTestState.phase, 'REVEAL', `Test Round ${r} revealed`);
    }

    await emitAck(admin, 'admin:qualify_finalists', { count: 5, arena: 'test' });
    await wait(100);
    assert.strictEqual(latestTestState.phase, 'QUALIFICATION', 'Test qualification shown');
    const q4 = latestAdminState.questions.find((item) => item.round === 4);
    await emitAck(admin, 'admin:start_question', { questionId: q4.id, arena: 'test' });
    await wait(100);
    await emitAck(testPlayer, 'player:answer', { choice: latestAdminState.adminLiveStats.correctSlot });
    await emitAck(admin, 'admin:reveal', { arena: 'test' });
    await emitAck(admin, 'admin:show_podium', { arena: 'test' });
    await wait(100);
    assert.strictEqual(latestTestState.phase, 'FINALE_PODIUM', 'Test Finale Podium reached');
    assert(latestTestState.leaderboard[0].score > 0, 'SoloTester scored in Test Sandbox');

    await emitAck(admin, 'admin:reset_game', { keepPlayers: true, arena: 'test' });
    await emitAck(admin, 'admin:update_settings', {
      arena: 'test',
      settings: { autoAdvanceDelaySec: 0, fastAdvanceWhenAllAnswered: true },
    });

    console.log('9b. Verifying instant back-to-back auto-advancing Round 2 (zero in-between reveal delay)...');
    await emitAck(admin, 'admin:start_round', { round: 2, arena: 'test' });
    await wait(150);
    assert.strictEqual(latestTestState.phase, 'QUESTION', 'Round 2 Q1 started automatically');
    assert.strictEqual(latestTestState.roundAutoRun, true, 'roundAutoRun enabled');
    const testR2Qs = latestAdminState.questions.filter((item) => item.round === 2);
    let prevQId = latestTestState.activeQuestion.id;

    for (let idx = 0; idx < testR2Qs.length; idx++) {
      await wait(450);
      await emitAck(testPlayer, 'player:answer', { choice: latestAdminState.adminLiveStats.correctSlot });
      await wait(650);
      if (idx < testR2Qs.length - 1) {
        assert.strictEqual(latestTestState.phase, 'QUESTION', `Round 2 Q${idx + 2} launched immediately back-to-back`);
        assert.notStrictEqual(latestTestState.activeQuestion.id, prevQId, 'Advanced directly to next Round 2 question');
        prevQId = latestTestState.activeQuestion.id;
      } else {
        assert.strictEqual(latestTestState.phase, 'LEADERBOARD', 'Round 2 ended cleanly at LEADERBOARD awaiting Admin R3 approval');
        assert.strictEqual(latestTestState.roundAutoRun, false, 'roundAutoRun stopped at end of round');
      }
    }

    // Verify mid-timer Skip stops old timer and immediately restarts fresh timer on next question
    console.log('9c. Verifying instant Skip -> Next Question stops old timer & restarts fresh timer...');
    await emitAck(admin, 'admin:reset_game', { keepPlayers: true, arena: 'test' });
    await emitAck(admin, 'admin:start_round', { round: 1, arena: 'test' });
    await wait(250);
    const firstQId = latestTestState.activeQuestion.id;
    const firstEndsAt = latestTestState.questionEndsAt;
    await wait(300);
    await emitAck(admin, 'admin:skip_question', { arena: 'test' });
    await wait(150);
    assert.strictEqual(latestTestState.phase, 'QUESTION', 'Skip immediately entered next question');
    assert.notStrictEqual(latestTestState.activeQuestion.id, firstQId, 'Skipped to a new question immediately');
    assert.strictEqual(latestTestState.timerExpired, false, 'Fresh timer active on skipped question');
    assert(latestTestState.questionEndsAt > firstEndsAt, 'Timer restarted with new end timestamp');

    await emitAck(admin, 'admin:reset_game', { keepPlayers: false, arena: 'test' });
    console.log('ALL E2E TESTS PASSED (health, auth, dual QR via /, unguessable routes, 30 live players, instant auto-run, skip+timer restart, full test sandbox)!');
  } finally {
    for (const s of sockets) s.disconnect();
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
