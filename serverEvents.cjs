const crypto = require('crypto');

const LARGE_POOL = [25, 50, 75, 100];
const SMALL_POOL = [
  1, 1, 2, 2, 3, 3, 4, 4, 5, 5,
  6, 6, 7, 7, 8, 8, 9, 9, 10, 10,
];

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function clampInt(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

// Strict safe recursive-descent Countdown expression evaluator (no eval/Function)
function evaluateCountdownExpression(rawExpr, tileValues) {
  if (typeof rawExpr !== 'string') {
    return { ok: false, message: 'Enter an arithmetic expression.' };
  }
  const normalized = rawExpr
    .replace(/[×xX]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .trim();

  if (!normalized || normalized.length > 160) {
    return { ok: false, message: 'Expression is empty or too long.' };
  }

  const tokens = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      let numStr = ch;
      i++;
      while (i < normalized.length && normalized[i] >= '0' && normalized[i] <= '9') {
        numStr += normalized[i];
        i++;
      }
      const val = Number(numStr);
      if (!Number.isSafeInteger(val) || val <= 0) {
        return { ok: false, message: 'Only positive whole numbers from the tiles are allowed.' };
      }
      tokens.push({ type: 'number', value: val });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '(' || ch === ')') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    return { ok: false, message: `Unsupported character "${ch}".` };
  }

  if (tokens.length === 0) {
    return { ok: false, message: 'Enter an arithmetic expression.' };
  }

  const available = new Map();
  for (const v of tileValues) {
    available.set(v, (available.get(v) || 0) + 1);
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();
    if (!left.ok) return left;
    while (true) {
      const next = peek();
      if (!next || next.type !== 'op' || (next.value !== '+' && next.value !== '-')) {
        break;
      }
      consume();
      const right = parseTerm();
      if (!right.ok) return right;
      if (next.value === '+') {
        const sum = left.value + right.value;
        if (!Number.isSafeInteger(sum) || sum <= 0) {
          return { ok: false, message: 'Intermediate result is too large.' };
        }
        left = { ok: true, value: sum };
      } else {
        const diff = left.value - right.value;
        if (diff <= 0) {
          return { ok: false, message: 'Countdown subtraction must remain positive.' };
        }
        left = { ok: true, value: diff };
      }
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    if (!left.ok) return left;
    while (true) {
      const next = peek();
      if (!next || next.type !== 'op' || (next.value !== '*' && next.value !== '/')) {
        break;
      }
      consume();
      const right = parseFactor();
      if (!right.ok) return right;
      if (next.value === '*') {
        const prod = left.value * right.value;
        if (!Number.isSafeInteger(prod) || prod <= 0) {
          return { ok: false, message: 'Intermediate product is too large.' };
        }
        left = { ok: true, value: prod };
      } else {
        if (right.value <= 0 || left.value % right.value !== 0) {
          return { ok: false, message: 'Countdown division must be exact.' };
        }
        left = { ok: true, value: left.value / right.value };
      }
    }
    return left;
  }

  function parseFactor() {
    const tok = peek();
    if (!tok) {
      return { ok: false, message: 'Incomplete expression.' };
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const inner = parseExpression();
      if (!inner.ok) return inner;
      const close = peek();
      if (!close || close.type !== 'op' || close.value !== ')') {
        return { ok: false, message: 'Missing closing parenthesis.' };
      }
      consume();
      return inner;
    }
    if (tok.type === 'number') {
      consume();
      const rem = available.get(tok.value) || 0;
      if (rem <= 0) {
        return { ok: false, message: `Number ${tok.value} is not available.` };
      }
      available.set(tok.value, rem - 1);
      return { ok: true, value: tok.value };
    }
    return { ok: false, message: `Unexpected "${tok.value}".` };
  }

  const res = parseExpression();
  if (!res.ok) return res;
  if (pos < tokens.length) {
    return { ok: false, message: 'Unexpected symbol at end of expression.' };
  }
  return { ok: true, value: res.value, expression: normalized };
}

function getCountdownPoints(diff) {
  if (diff === 0) return 10;
  if (diff <= 5) return 7;
  if (diff <= 10) return 5;
  return 0;
}

// Fast bounded solver: collects reachable 3-digit targets with solution steps from 6 tiles
function generateCountdownPuzzle(largeCount) {
  const safeLarge = clampInt(largeCount, 0, 4, 2);
  const pickedLarge = shuffleArray(LARGE_POOL).slice(0, safeLarge);
  const pickedSmall = shuffleArray(SMALL_POOL).slice(0, 6 - safeLarge);
  const tileValues = [...pickedLarge, ...pickedSmall];
  const tiles = tileValues.map((value, idx) => ({
    id: `tile-${idx}-${value}`,
    value,
    kind: idx < safeLarge ? 'large' : 'small',
  }));

  const solutionsByTarget = new Map();
  let nodeVisits = 0;
  const MAX_VISITS = 22000;

  function search(nodes) {
    if (nodeVisits >= MAX_VISITS) return;
    nodeVisits++;

    const len = nodes.length;
    if (len < 2) return;

    for (let i = 0; i < len; i++) {
      for (let j = i + 1; j < len; j++) {
        if (nodeVisits >= MAX_VISITS) return;
        const a = nodes[i];
        const b = nodes[j];
        const rest = [];
        for (let k = 0; k < len; k++) {
          if (k !== i && k !== j) rest.push(nodes[k]);
        }

        const candidates = [];
        candidates.push({
          val: a.val + b.val,
          expr: `(${a.expr} + ${b.expr})`,
          steps: [...a.steps, ...b.steps, `${a.val} + ${b.val} = ${a.val + b.val}`],
        });
        candidates.push({
          val: a.val * b.val,
          expr: `(${a.expr} × ${b.expr})`,
          steps: [...a.steps, ...b.steps, `${a.val} × ${b.val} = ${a.val * b.val}`],
        });
        if (a.val > b.val) {
          candidates.push({
            val: a.val - b.val,
            expr: `(${a.expr} − ${b.expr})`,
            steps: [...a.steps, ...b.steps, `${a.val} − ${b.val} = ${a.val - b.val}`],
          });
        } else if (b.val > a.val) {
          candidates.push({
            val: b.val - a.val,
            expr: `(${b.expr} − ${a.expr})`,
            steps: [...b.steps, ...a.steps, `${b.val} − ${a.val} = ${b.val - a.val}`],
          });
        }
        if (b.val > 1 && a.val % b.val === 0) {
          candidates.push({
            val: a.val / b.val,
            expr: `(${a.expr} ÷ ${b.expr})`,
            steps: [...a.steps, ...b.steps, `${a.val} ÷ ${b.val} = ${a.val / b.val}`],
          });
        } else if (a.val > 1 && b.val % a.val === 0) {
          candidates.push({
            val: b.val / a.val,
            expr: `(${b.expr} ÷ ${a.expr})`,
            steps: [...b.steps, ...a.steps, `${b.val} ÷ ${a.val} = ${b.val / a.val}`],
          });
        }

        for (const cand of candidates) {
          if (cand.val >= 101 && cand.val <= 999) {
            const existing = solutionsByTarget.get(cand.val);
            if (!existing || cand.steps.length < existing.steps.length) {
              solutionsByTarget.set(cand.val, cand);
            }
          }
          if (rest.length > 0 && cand.val > 0 && cand.val <= 50000) {
            search([...rest, cand]);
          }
        }
      }
    }
  }

  search(
    tileValues.map((v) => ({
      val: v,
      expr: String(v),
      steps: [],
    }))
  );

  const nonTrivial = [];
  const anyTargets = [];
  for (const [val, sol] of solutionsByTarget.entries()) {
    anyTargets.push({ val, sol });
    if (sol.steps.length >= 2) {
      nonTrivial.push({ val, sol });
    }
  }
  const pool = nonTrivial.length > 0 ? nonTrivial : anyTargets;
  if (pool.length > 0) {
    const picked = pool[Math.floor(Math.random() * pool.length)];
    return {
      target: picked.val,
      largeCount: safeLarge,
      tiles,
      solutionExpression: picked.sol.expr,
      solutionSteps: picked.sol.steps,
      solutionValue: picked.sol.val,
    };
  }

  const fallbackTarget = 101 + Math.floor(Math.random() * 899);
  return {
    target: fallbackTarget,
    largeCount: safeLarge,
    tiles,
    solutionExpression: String(tileValues[0]),
    solutionSteps: [],
    solutionValue: tileValues[0],
  };
}

function generateSafeCrackerPuzzle(codeLength) {
  const safeLen = clampInt(codeLength, 4, 5, 4);
  const digits = shuffleArray(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']).slice(0, safeLen);
  const secretCode = digits.join('');
  const nums = digits.map((d) => Number(d));
  const digitSum = nums.reduce((acc, n) => acc + n, 0);
  const firstPlusLast = nums[0] + nums[safeLen - 1];
  const revealIdx = Math.floor(Math.random() * safeLen);

  // Build 3 unique mental-math clue locks
  const a1 = 12 + Math.floor(Math.random() * 14);
  const b1 = 4 + Math.floor(Math.random() * 6);
  const c1 = 3 + Math.floor(Math.random() * 15);
  const lock1Answer = a1 * b1 + c1;

  const xVal = 4 + Math.floor(Math.random() * 9);
  const coeff = 3 + Math.floor(Math.random() * 5);
  const offset = 5 + Math.floor(Math.random() * 14);
  const rhs = coeff * xVal + offset;

  const sqBase = 6 + Math.floor(Math.random() * 8);
  const subVal = 4 + Math.floor(Math.random() * 15);
  const lock3Answer = sqBase * sqBase - subVal;

  const clueLocks = [
    {
      id: 'clue-sum',
      label: 'Lock 1 · Digit Sum',
      prompt: `Solve to unlock: ${a1} × ${b1} + ${c1}`,
      answer: lock1Answer,
      clueText: `All ${safeLen} digits are unique and their sum is ${digitSum}.`,
    },
    {
      id: 'clue-edges',
      label: 'Lock 2 · Edge Pair',
      prompt: `Solve for x: ${coeff}x + ${offset} = ${rhs}`,
      answer: xVal,
      clueText: `First digit + Last digit = ${firstPlusLast} (First digit is ${nums[0] % 2 === 0 ? 'even' : 'odd'}).`,
    },
    {
      id: 'clue-digit',
      label: 'Lock 3 · Exact Position',
      prompt: `Solve to unlock: ${sqBase}² − ${subVal}`,
      answer: lock3Answer,
      clueText: `Digit #${revealIdx + 1} is ${nums[revealIdx]}.`,
    },
  ];

  return {
    codeLength: safeLen,
    secretCode,
    clueLocks,
  };
}

function evaluateSafeGuess(guess, secretCode) {
  const len = secretCode.length;
  const feedback = new Array(len).fill('absent');
  const remainingCounts = {};

  let exactCount = 0;
  for (let i = 0; i < len; i++) {
    if (guess[i] === secretCode[i]) {
      feedback[i] = 'exact';
      exactCount++;
    } else {
      const ch = secretCode[i];
      remainingCounts[ch] = (remainingCounts[ch] || 0) + 1;
    }
  }

  let presentCount = 0;
  for (let i = 0; i < len; i++) {
    if (feedback[i] === 'exact') continue;
    const ch = guess[i];
    if (remainingCounts[ch] > 0) {
      feedback[i] = 'present';
      remainingCounts[ch]--;
      presentCount++;
    }
  }

  return {
    guess,
    feedback,
    exactCount,
    presentCount,
    cracked: exactCount === len,
    submittedAt: Date.now(),
  };
}

function createSpecialEventManager({
  io,
  rooms,
  resolveSocketUser,
  findPlayerInRoom,
  checkSocketAllowed = () => ({ ok: true }),
}) {
  let globalEvent = null;
  const roomEvents = new Map();
  const socketRegistry = new Map(); // socketId -> { clientId, username, roomId }

  function getOrCreateParticipant(event, clientId, username) {
    const cleanKey = clientId || `anon-${Date.now()}`;
    let p = event.participants.get(cleanKey);
    if (!p) {
      p = {
        clientId: cleanKey,
        username: (username || 'Player').slice(0, 24),
        cracked: false,
        attemptsCount: 0,
        crackedAtMs: null,
        bestExactCount: 0,
        bestValue: null,
        bestDiff: null,
        bestExpression: null,
        pointsAwarded: 0,
        updatedAt: Date.now(),
        safeAttempts: [],
        unlockedClueIds: new Set(),
      };
      event.participants.set(cleanKey, p);
    } else if (username && username.trim()) {
      p.username = username.trim().slice(0, 24);
    }
    return p;
  }

  function buildLeaderboard(event) {
    const list = Array.from(event.participants.values()).map((p) => ({
      clientId: p.clientId,
      username: p.username,
      cracked: p.cracked,
      attemptsCount: p.attemptsCount,
      crackedAtMs: p.crackedAtMs,
      bestExactCount: p.bestExactCount,
      bestValue: p.bestValue,
      bestDiff: p.bestDiff,
      bestExpression: p.bestExpression,
      pointsAwarded: p.pointsAwarded,
      updatedAt: p.updatedAt,
    }));

    if (event.type === 'safe_crack') {
      list.sort((a, b) => {
        if (a.cracked !== b.cracked) return a.cracked ? -1 : 1;
        if (a.cracked && b.cracked) {
          return (a.crackedAtMs ?? 9999999) - (b.crackedAtMs ?? 9999999);
        }
        if (b.bestExactCount !== a.bestExactCount) return b.bestExactCount - a.bestExactCount;
        return b.pointsAwarded - a.pointsAwarded;
      });
    } else {
      list.sort((a, b) => {
        if (b.pointsAwarded !== a.pointsAwarded) return b.pointsAwarded - a.pointsAwarded;
        const aDiff = a.bestDiff ?? 999999;
        const bDiff = b.bestDiff ?? 999999;
        if (aDiff !== bDiff) return aDiff - bDiff;
        return a.updatedAt - b.updatedAt;
      });
    }
    return list;
  }

  function serializeEventForClient(event, clientId) {
    if (!event) return null;
    const participant = clientId ? event.participants.get(clientId) : null;
    const isEnded = event.status === 'ended';

    const base = {
      eventId: event.eventId,
      type: event.type,
      scope: event.scope,
      roomId: event.roomId,
      title: event.title,
      status: event.status,
      startedBy: event.startedBy,
      startedAt: event.startedAt,
      endsAt: event.endsAt,
      durationSec: event.durationSec,
      leaderboard: buildLeaderboard(event),
    };

    if (event.type === 'safe_crack') {
      const unlockedSet = participant ? participant.unlockedClueIds : new Set();
      const showSecret = isEnded || Boolean(participant && participant.cracked);
      base.safeConfig = {
        codeLength: event.safe.codeLength,
        myAttempts: participant ? participant.safeAttempts : [],
        clueLocks: event.safe.clueLocks.map((lock) => ({
          id: lock.id,
          label: lock.label,
          prompt: lock.prompt,
          unlocked: unlockedSet.has(lock.id) || isEnded,
          clueText: unlockedSet.has(lock.id) || isEnded ? lock.clueText : null,
        })),
        revealedCode: showSecret ? event.safe.secretCode : null,
      };
    } else {
      base.countdownConfig = {
        target: event.countdown.target,
        largeCount: event.countdown.largeCount,
        tiles: event.countdown.tiles,
        myBestValue: participant ? participant.bestValue : null,
        myBestDiff: participant ? participant.bestDiff : null,
        myBestExpression: participant ? participant.bestExpression : null,
        myPoints: participant ? participant.pointsAwarded : 0,
        revealedSolutionExpression: isEnded ? event.countdown.solutionExpression : null,
        revealedSolutionSteps: isEnded ? event.countdown.solutionSteps : null,
        revealedSolutionValue: isEnded ? event.countdown.solutionValue : null,
      };
    }

    return base;
  }

  function emitSyncToSocket(socket) {
    const meta = socketRegistry.get(socket.id);
    const clientId = meta ? meta.clientId : '';
    const roomId = meta ? meta.roomId : null;
    const rEvent = roomId ? roomEvents.get(roomId) || null : null;
    socket.emit('event:state-sync', {
      globalEvent: serializeEventForClient(globalEvent, clientId),
      roomEvent: serializeEventForClient(rEvent, clientId),
    });
  }

  function broadcastEventScope(scope, roomId) {
    if (scope === 'global') {
      for (const [sockId] of socketRegistry.entries()) {
        const sock = io.sockets.sockets.get(sockId);
        if (sock) {
          emitSyncToSocket(sock);
        }
      }
      return;
    }
    if (scope === 'room' && roomId) {
      for (const [sockId, meta] of socketRegistry.entries()) {
        if (meta.roomId === roomId) {
          const sock = io.sockets.sockets.get(sockId);
          if (sock) {
            emitSyncToSocket(sock);
          }
        }
      }
    }
  }

  function endEventRecord(event) {
    if (!event || event.status === 'ended') return;
    if (event.endTimer) {
      clearTimeout(event.endTimer);
      event.endTimer = null;
    }
    event.status = 'ended';
    event.endsAt = Date.now();
    broadcastEventScope(event.scope, event.roomId);
  }

  function findTargetEvent(eventId) {
    if (!eventId) return null;
    if (globalEvent && globalEvent.eventId === eventId) return globalEvent;
    for (const rEvent of roomEvents.values()) {
      if (rEvent.eventId === eventId) return rEvent;
    }
    return null;
  }

  function getSocketMetaFor(socket, payload) {
    const prev = socketRegistry.get(socket.id) || { clientId: '', username: 'Player', roomId: null };
    const verifiedUser = resolveSocketUser(socket, payload?.authToken);
    const clientId =
      typeof payload?.clientId === 'string' && payload.clientId.trim()
        ? payload.clientId.trim().slice(0, 80)
        : prev.clientId || socket.id;
    const username = verifiedUser
      ? verifiedUser.username
      : typeof payload?.username === 'string' && payload.username.trim()
        ? payload.username.trim().slice(0, 24)
        : prev.username;
    const roomId =
      typeof payload?.roomId === 'string' && payload.roomId.trim()
        ? payload.roomId.trim().toUpperCase()
        : prev.roomId;

    const next = { clientId, username, roomId };
    socketRegistry.set(socket.id, next);
    return { meta: next, verifiedUser };
  }

  function setSocketRoom(socket, clientId, username, roomId) {
    const prev = socketRegistry.get(socket.id) || { clientId: '', username: 'Player', roomId: null };
    socketRegistry.set(socket.id, {
      clientId: clientId || prev.clientId || socket.id,
      username: username || prev.username,
      roomId: roomId ? roomId.toUpperCase() : null,
    });
    emitSyncToSocket(socket);
  }

  function clearRoomEvent(roomId) {
    if (!roomId) return;
    const cleanId = roomId.toUpperCase();
    const existing = roomEvents.get(cleanId);
    if (existing && existing.endTimer) {
      clearTimeout(existing.endTimer);
    }
    roomEvents.delete(cleanId);
  }

  function registerSocketHandlers(socket) {
    socket.on('event:subscribe', (payload = {}) => {
      const guard = checkSocketAllowed(socket, payload);
      if (!guard.ok) {
        socket.emit('event:state-sync', { globalEvent: null, roomEvent: null });
        return;
      }
      getSocketMetaFor(socket, payload);
      emitSyncToSocket(socket);
    });

    socket.on('event:start', (payload = {}) => {
      const guard = checkSocketAllowed(socket, payload);
      if (!guard.ok) {
        socket.emit('event:error', { message: guard.message || 'Access restricted.' });
        return;
      }
      const { meta, verifiedUser } = getSocketMetaFor(socket, payload);
      const scope = payload.scope === 'room' ? 'room' : 'global';
      const type = payload.type === 'countdown_numbers' ? 'countdown_numbers' : 'safe_crack';
      const durationSec = clampInt(payload.durationSec, 30, 300, type === 'safe_crack' ? 120 : 90);

      let room = null;
      if (scope === 'global') {
        if (!verifiedUser || !verifiedUser.isAdmin) {
          socket.emit('event:error', { message: 'Admin access required to start a global event.' });
          return;
        }
      } else {
        const cleanRoomId = (payload.roomId || meta.roomId || '').trim().toUpperCase();
        room = rooms.get(cleanRoomId);
        if (!room) {
          socket.emit('event:error', { message: 'Join an online room before launching a room event.' });
          return;
        }
        const actor = findPlayerInRoom(room, meta.clientId, socket.id);
        const isAllowed = Boolean(verifiedUser && verifiedUser.isAdmin) || Boolean(actor && actor.isHost);
        if (!isAllowed) {
          socket.emit('event:error', { message: 'Only the room host or an admin can launch a room event.' });
          return;
        }
        meta.roomId = cleanRoomId;
        socketRegistry.set(socket.id, meta);
      }

      if (scope === 'global' && globalEvent && globalEvent.endTimer) {
        clearTimeout(globalEvent.endTimer);
      }
      if (scope === 'room' && room) {
        const prevRoomEvent = roomEvents.get(room.roomId);
        if (prevRoomEvent && prevRoomEvent.endTimer) {
          clearTimeout(prevRoomEvent.endTimer);
        }
      }

      const startedAt = Date.now();
      const endsAt = startedAt + durationSec * 1000;
      const customTitle = typeof payload.title === 'string' ? payload.title.trim().slice(0, 60) : '';
      const defaultTitle =
        type === 'safe_crack'
          ? scope === 'global'
            ? 'Global Safe Cracker'
            : 'Room Safe Cracker'
          : scope === 'global'
            ? 'Global Countdown Numbers'
            : 'Room Countdown Numbers';

      const eventRecord = {
        eventId: `evt-${crypto.randomUUID().slice(0, 8)}`,
        type,
        scope,
        roomId: room ? room.roomId : null,
        title: customTitle || defaultTitle,
        status: 'active',
        startedBy: verifiedUser ? verifiedUser.username : meta.username,
        startedAt,
        endsAt,
        durationSec,
        participants: new Map(),
        endTimer: null,
        safe: type === 'safe_crack' ? generateSafeCrackerPuzzle(payload.codeLength) : null,
        countdown: type === 'countdown_numbers' ? generateCountdownPuzzle(payload.largeCount) : null,
      };

      eventRecord.endTimer = setTimeout(() => {
        endEventRecord(eventRecord);
      }, durationSec * 1000 + 50);

      if (scope === 'global') {
        globalEvent = eventRecord;
        broadcastEventScope('global', null);
      } else if (room) {
        roomEvents.set(room.roomId, eventRecord);
        broadcastEventScope('room', room.roomId);
      }
    });

    socket.on('event:end', (payload = {}) => {
      const { meta, verifiedUser } = getSocketMetaFor(socket, payload);
      const target = findTargetEvent(payload.eventId);
      if (!target) return;

      if (target.scope === 'global') {
        if (!verifiedUser || !verifiedUser.isAdmin) {
          socket.emit('event:error', { message: 'Admin access required to end a global event.' });
          return;
        }
      } else {
        const room = target.roomId ? rooms.get(target.roomId) : null;
        const actor = room ? findPlayerInRoom(room, meta.clientId, socket.id) : null;
        const isAllowed = Boolean(verifiedUser && verifiedUser.isAdmin) || Boolean(actor && actor.isHost);
        if (!isAllowed) {
          socket.emit('event:error', { message: 'Only the room host or an admin can end this event.' });
          return;
        }
      }

      endEventRecord(target);
    });

    socket.on('event:dismiss', (payload = {}) => {
      const { meta, verifiedUser } = getSocketMetaFor(socket, payload);
      const target = findTargetEvent(payload.eventId);
      if (!target) return;

      if (target.scope === 'global') {
        if (!verifiedUser || !verifiedUser.isAdmin) {
          socket.emit('event:error', { message: 'Admin access required to clear a global event.' });
          return;
        }
        if (globalEvent && globalEvent.endTimer) clearTimeout(globalEvent.endTimer);
        globalEvent = null;
        broadcastEventScope('global', null);
      } else if (target.roomId) {
        const room = rooms.get(target.roomId);
        const actor = room ? findPlayerInRoom(room, meta.clientId, socket.id) : null;
        const isAllowed = Boolean(verifiedUser && verifiedUser.isAdmin) || Boolean(actor && actor.isHost);
        if (!isAllowed) {
          socket.emit('event:error', { message: 'Only the room host or an admin can clear this event.' });
          return;
        }
        clearRoomEvent(target.roomId);
        broadcastEventScope('room', target.roomId);
      }
    });

    socket.on('event:safe-guess', (payload = {}) => {
      const guard = checkSocketAllowed(socket, payload);
      if (!guard.ok) {
        socket.emit('event:error', { message: guard.message || 'Access restricted.' });
        return;
      }
      const { meta } = getSocketMetaFor(socket, payload);
      const event = findTargetEvent(payload.eventId);
      if (!event || event.type !== 'safe_crack') return;
      if (event.status !== 'active' || Date.now() > event.endsAt) {
        endEventRecord(event);
        socket.emit('event:error', { message: 'This Safe Cracker event has already ended.' });
        return;
      }

      const rawGuess = typeof payload.guess === 'string' ? payload.guess.trim() : '';
      const expectedLen = event.safe.codeLength;
      if (!new RegExp(`^\\d{${expectedLen}}$`).test(rawGuess)) {
        socket.emit('event:error', { message: `Enter a ${expectedLen}-digit combination.` });
        return;
      }

      const participant = getOrCreateParticipant(event, meta.clientId, meta.username);
      if (participant.cracked) {
        emitSyncToSocket(socket);
        return;
      }
      if (participant.safeAttempts.length >= 40) {
        socket.emit('event:error', { message: 'Maximum guess limit reached for this event.' });
        return;
      }

      const result = evaluateSafeGuess(rawGuess, event.safe.secretCode);
      participant.safeAttempts.push(result);
      participant.attemptsCount = participant.safeAttempts.length;
      participant.updatedAt = Date.now();
      if (result.exactCount > participant.bestExactCount) {
        participant.bestExactCount = result.exactCount;
      }
      if (result.cracked) {
        participant.cracked = true;
        participant.crackedAtMs = Math.max(250, Date.now() - event.startedAt);
        const speedBonus = Math.max(0, Math.round(((event.endsAt - Date.now()) / (event.durationSec * 1000)) * 50));
        participant.pointsAwarded = 100 + speedBonus;
      } else {
        participant.pointsAwarded = Math.max(participant.pointsAwarded, participant.bestExactCount * 10);
      }

      broadcastEventScope(event.scope, event.roomId);
    });

    socket.on('event:safe-unlock-clue', (payload = {}) => {
      const guard = checkSocketAllowed(socket, payload);
      if (!guard.ok) {
        socket.emit('event:error', { message: guard.message || 'Access restricted.' });
        return;
      }
      const { meta } = getSocketMetaFor(socket, payload);
      const event = findTargetEvent(payload.eventId);
      if (!event || event.type !== 'safe_crack') return;
      if (event.status !== 'active') return;

      const lockId = typeof payload.lockId === 'string' ? payload.lockId : '';
      const lock = event.safe.clueLocks.find((l) => l.id === lockId);
      if (!lock) return;

      const submittedAnswer = Number(payload.answer);
      if (!Number.isFinite(submittedAnswer) || Math.round(submittedAnswer) !== lock.answer) {
        socket.emit('event:clue-result', {
          eventId: event.eventId,
          lockId,
          ok: false,
          message: 'Incorrect puzzle answer — try again to unlock this clue.',
        });
        return;
      }

      const participant = getOrCreateParticipant(event, meta.clientId, meta.username);
      participant.unlockedClueIds.add(lockId);
      participant.updatedAt = Date.now();
      socket.emit('event:clue-result', {
        eventId: event.eventId,
        lockId,
        ok: true,
        message: 'Clue unlocked!',
      });
      emitSyncToSocket(socket);
    });

    socket.on('event:countdown-submit', (payload = {}) => {
      const guard = checkSocketAllowed(socket, payload);
      if (!guard.ok) {
        socket.emit('event:error', { message: guard.message || 'Access restricted.' });
        return;
      }
      const { meta } = getSocketMetaFor(socket, payload);
      const event = findTargetEvent(payload.eventId);
      if (!event || event.type !== 'countdown_numbers') return;
      if (event.status !== 'active' || Date.now() > event.endsAt) {
        endEventRecord(event);
        socket.emit('event:error', { message: 'This Countdown round has already ended.' });
        return;
      }

      const tileValues = event.countdown.tiles.map((t) => t.value);
      const evalRes = evaluateCountdownExpression(payload.expression, tileValues);
      if (!evalRes.ok) {
        socket.emit('event:error', { message: evalRes.message || 'Invalid expression.' });
        return;
      }

      const diff = Math.abs(evalRes.value - event.countdown.target);
      const pts = getCountdownPoints(diff);
      const participant = getOrCreateParticipant(event, meta.clientId, meta.username);

      const isImprovement =
        participant.bestDiff === null ||
        pts > participant.pointsAwarded ||
        (pts === participant.pointsAwarded && diff < participant.bestDiff);

      participant.attemptsCount += 1;
      participant.updatedAt = Date.now();
      if (isImprovement) {
        participant.bestValue = evalRes.value;
        participant.bestDiff = diff;
        participant.bestExpression = evalRes.expression;
        participant.pointsAwarded = pts;
        if (diff === 0) {
          participant.cracked = true;
          participant.crackedAtMs = Math.max(250, Date.now() - event.startedAt);
        }
      }

      socket.emit('event:countdown-result', {
        eventId: event.eventId,
        value: evalRes.value,
        diff,
        points: pts,
        improved: isImprovement,
      });
      broadcastEventScope(event.scope, event.roomId);
    });

    socket.on('disconnect', () => {
      socketRegistry.delete(socket.id);
    });
  }

  return {
    registerSocketHandlers,
    setSocketRoom,
    clearRoomEvent,
    broadcastEventScope,
  };
}

module.exports = {
  createSpecialEventManager,
  evaluateCountdownExpression,
  getCountdownPoints,
};
