require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { createSpecialEventManager } = require('./serverEvents.cjs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  transports: ['websocket', 'polling'],
  pingInterval: 10000,
  pingTimeout: 10000,
});

const DEFAULT_SETTINGS = {
  level: 4,
  preset: 'medium',
  operations: ['add', 'subtract', 'multiply', 'divide'],
  minNumber: 4,
  maxNumber: 60,
  allowNegatives: false,
  durationSec: 60,
};

const DISCONNECT_GRACE_MS = 45000;
const rooms = new Map();

const VALID_OPERATIONS = new Set([
  'add',
  'subtract',
  'multiply',
  'divide',
  'square',
  'mixed',
  'percent',
  'algebra',
  'word',
]);

const SESSION_COOKIE_NAME = 'blitzmath_session';
const DEVICE_COOKIE_NAME = 'blitzmath_device';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const BANS_FILE = path.join(DATA_DIR, 'bans.json');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEVICE_TTL_MS = 365 * 24 * 60 * 60 * 1000;

let usersCache = null;
let sessionsCache = null;
let adminConfigCache = undefined;
let bannedDevicesCache = null;
let usersWriteQueue = Promise.resolve();
let sessionsWriteQueue = Promise.resolve();
let adminWriteQueue = Promise.resolve();
let bansWriteQueue = Promise.resolve();

function createEmptyStats() {
  return {
    totalCorrect: 0,
    totalWrong: 0,
    totalSkipped: 0,
    totalTimeMs: 0,
    matchesPlayed: 0,
    soloMatches: 0,
    multiplayerMatches: 0,
    bestScore: 0,
    bestStreak: 0,
    topics: {},
    recentMatches: [],
    recordedMatchKeys: [],
  };
}

function loadUsers() {
  if (usersCache !== null) return usersCache;
  try {
    if (!fs.existsSync(USERS_FILE)) {
      usersCache = [];
      return usersCache;
    }
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed && parsed.users)) {
      usersCache = parsed.users;
      return usersCache;
    }
  } catch (err) {
    console.error('Failed to read users store:', err);
  }
  usersCache = [];
  return usersCache;
}

function saveUsers(users) {
  usersCache = users;
  const payload = JSON.stringify({ users });
  usersWriteQueue = usersWriteQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${USERS_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpFile, payload, 'utf8');
    await fs.promises.rename(tmpFile, USERS_FILE);
  });
  return usersWriteQueue;
}

function loadSessions() {
  if (sessionsCache !== null) return sessionsCache;
  try {
    if (!fs.existsSync(SESSIONS_FILE)) {
      sessionsCache = [];
      return sessionsCache;
    }
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed && parsed.sessions)) {
      const now = Date.now();
      sessionsCache = parsed.sessions.filter(
        (s) => s && typeof s.tokenHash === 'string' && typeof s.userId === 'string' && s.expiresAt > now
      );
      return sessionsCache;
    }
  } catch (err) {
    console.error('Failed to read sessions store:', err);
  }
  sessionsCache = [];
  return sessionsCache;
}

function saveSessions(sessions) {
  sessionsCache = sessions;
  const payload = JSON.stringify({ sessions });
  sessionsWriteQueue = sessionsWriteQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${SESSIONS_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpFile, payload, 'utf8');
    await fs.promises.rename(tmpFile, SESSIONS_FILE);
  });
  return sessionsWriteQueue;
}

function loadBannedDevices() {
  if (bannedDevicesCache !== null) return bannedDevicesCache;
  try {
    if (!fs.existsSync(BANS_FILE)) {
      bannedDevicesCache = [];
      return bannedDevicesCache;
    }
    const raw = fs.readFileSync(BANS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed && parsed.devices)) {
      bannedDevicesCache = parsed.devices.filter(
        (d) => d && typeof d.deviceId === 'string' && d.deviceId.trim().length > 0
      );
      return bannedDevicesCache;
    }
  } catch (err) {
    console.error('Failed to read device bans store:', err);
  }
  bannedDevicesCache = [];
  return bannedDevicesCache;
}

function saveBannedDevices(devices) {
  bannedDevicesCache = devices;
  const payload = JSON.stringify({ devices });
  bansWriteQueue = bansWriteQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${BANS_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpFile, payload, 'utf8');
    await fs.promises.rename(tmpFile, BANS_FILE);
  });
  return bansWriteQueue;
}

function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function createSessionForUser(user) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const active = loadSessions().filter((s) => s.expiresAt > now);
  const otherUsers = active.filter((s) => s.userId !== user.id);
  const thisUser = active.filter((s) => s.userId === user.id).slice(-9);
  const nextSessions = [
    ...otherUsers,
    ...thisUser,
    {
      tokenHash,
      userId: user.id,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    },
  ];
  await saveSessions(nextSessions);
  return rawToken;
}

async function revokeSessionToken(rawToken) {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  const current = loadSessions();
  const filtered = current.filter((s) => s.tokenHash !== tokenHash);
  if (filtered.length !== current.length) {
    await saveSessions(filtered);
  }
}

async function revokeAllSessionsForUser(userId) {
  const current = loadSessions();
  const filtered = current.filter((s) => s.userId !== userId);
  const removed = current.length - filtered.length;
  if (removed > 0) {
    await saveSessions(filtered);
  }
  return removed;
}

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return resolve(false);
      try {
        const storedBuf = Buffer.from(keyHex, 'hex');
        if (storedBuf.length !== derivedKey.length) return resolve(false);
        resolve(crypto.timingSafeEqual(storedBuf, derivedKey));
      } catch {
        resolve(false);
      }
    });
  });
}

function loadAdminConfig() {
  if (adminConfigCache !== undefined) return adminConfigCache;
  try {
    if (!fs.existsSync(ADMIN_FILE)) {
      adminConfigCache = null;
      return adminConfigCache;
    }
    const raw = fs.readFileSync(ADMIN_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.codeHash === 'string' && parsed.codeHash.includes(':')) {
      adminConfigCache = {
        adminUsernameLower:
          typeof parsed.adminUsernameLower === 'string'
            ? parsed.adminUsernameLower.trim().toLowerCase()
            : '',
        codeHash: parsed.codeHash,
        claimedAt: typeof parsed.claimedAt === 'number' ? parsed.claimedAt : Date.now(),
        claimedByUserId: typeof parsed.claimedByUserId === 'string' ? parsed.claimedByUserId : '',
      };
      return adminConfigCache;
    }
  } catch (err) {
    console.error('Failed to read admin config:', err);
  }
  adminConfigCache = null;
  return adminConfigCache;
}

function saveAdminConfig(config) {
  adminConfigCache = config;
  const payload = JSON.stringify(config);
  adminWriteQueue = adminWriteQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${ADMIN_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpFile, payload, 'utf8');
    await fs.promises.rename(tmpFile, ADMIN_FILE);
  });
  return adminWriteQueue;
}

function cleanEnvValue(raw) {
  if (typeof raw !== 'string') return '';
  let val = raw.trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function getEnvAdminCode() {
  return cleanEnvValue(process.env.ADMIN_ACCESS_CODE);
}

function isEnvAdminConfigured() {
  return getEnvAdminCode().length > 0;
}

function isAdminSetupRequired() {
  const stored = loadAdminConfig();
  return !(isEnvAdminConfigured() || Boolean(stored && stored.codeHash));
}

async function verifyAdminCode(submittedCode) {
  const envCode = getEnvAdminCode();
  if (envCode.length > 0) {
    const expectedDigest = crypto.createHash('sha256').update(envCode).digest();
    const submittedDigest = crypto.createHash('sha256').update(submittedCode).digest();
    return crypto.timingSafeEqual(expectedDigest, submittedDigest);
  }
  const stored = loadAdminConfig();
  if (!stored) return false;
  return verifyPassword(submittedCode, stored.codeHash);
}

const VALID_HARD_PRESETS = new Set([
  'transcendent_percent',
  'insane_algebra',
  'mega_multiply',
  'transcendent_powers',
  'custom',
]);

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function findUserById(userId) {
  return loadUsers().find((u) => u.id === userId);
}

function findUserByToken(token) {
  if (!token || typeof token !== 'string' || token.length < 32) return undefined;
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const sessions = loadSessions();
  const session = sessions.find((s) => s.tokenHash === tokenHash && s.expiresAt > now);
  if (!session) return undefined;
  if (session.expiresAt - now < SESSION_TTL_MS - 24 * 60 * 60 * 1000) {
    session.expiresAt = now + SESSION_TTL_MS;
    saveSessions(sessions).catch(() => {});
  }
  return findUserById(session.userId);
}

function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return undefined;
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim();
}

function extractRequestToken(req) {
  const bearer = extractBearerToken(req.headers.authorization);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME];
}

function sanitizeDeviceId(raw) {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 80) return undefined;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return undefined;
  return trimmed;
}

function extractRequestDeviceIds(req) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieDeviceId = sanitizeDeviceId(cookies[DEVICE_COOKIE_NAME]);
  const headerDeviceId = sanitizeDeviceId(req.headers['x-device-id']);
  const bodyDeviceId = sanitizeDeviceId(req.body && req.body.deviceId);
  const set = new Set();
  if (cookieDeviceId) set.add(cookieDeviceId);
  if (headerDeviceId) set.add(headerDeviceId);
  if (bodyDeviceId) set.add(bodyDeviceId);
  const allDeviceIds = Array.from(set);
  return {
    cookieDeviceId,
    headerDeviceId,
    allDeviceIds,
    primaryDeviceId: headerDeviceId || cookieDeviceId || bodyDeviceId,
  };
}

function findBannedDevice(deviceIds) {
  if (!deviceIds || deviceIds.length === 0) return undefined;
  const bans = loadBannedDevices();
  return bans.find((b) => deviceIds.includes(b.deviceId));
}

function ensureDeviceCookie(req, res, preferredId) {
  const cookies = parseCookies(req.headers.cookie);
  const existingCookie = sanitizeDeviceId(cookies[DEVICE_COOKIE_NAME]);
  const resolved = existingCookie || sanitizeDeviceId(preferredId) || crypto.randomUUID();
  if (!existingCookie) {
    res.cookie(DEVICE_COOKIE_NAME, resolved, {
      ...getCookieOptions(req),
      maxAge: DEVICE_TTL_MS,
    });
  }
  return resolved;
}

function recordDeviceOnUser(user, deviceIds) {
  if (!deviceIds || deviceIds.length === 0) return false;
  let changed = false;
  const currentKnown = Array.isArray(user.knownDevices) ? [...user.knownDevices] : [];
  for (const id of deviceIds) {
    if (!currentKnown.includes(id)) {
      currentKnown.unshift(id);
      changed = true;
    }
  }
  const latest = deviceIds[0];
  if (latest && user.lastDeviceId !== latest) {
    user.lastDeviceId = latest;
    changed = true;
  }
  if (changed) {
    user.knownDevices = currentKnown.slice(0, 15);
  }
  return changed;
}

function getCookieOptions(req) {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originIsHttps =
    typeof req.headers.origin === 'string' && req.headers.origin.startsWith('https://');
  const isHttps = req.secure || fwdProto === 'https' || originIsHttps;
  if (isHttps) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      path: '/',
      maxAge: SESSION_TTL_MS,
    };
  }
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

function isTrustedCookieMutation(req) {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const allowedHosts = [req.headers['x-forwarded-host'], req.headers.host]
    .flatMap((val) => (typeof val === 'string' ? val.split(',') : []))
    .map((val) => val.trim())
    .filter(Boolean);
  if (origin && allowedHosts.length > 0) {
    try {
      const originHost = new URL(origin).host;
      return allowedHosts.includes(originHost);
    } catch {
      return false;
    }
  }
  return false;
}

function serializePublicUser(user) {
  const { recordedMatchKeys: _keys, ...publicStats } = user.stats;
  return {
    id: user.id,
    username: user.username,
    isAdmin: Boolean(user.isAdmin),
    banned: Boolean(user.banned),
    bannedAt: user.bannedAt,
    banReason: user.banReason,
    createdAt: user.createdAt,
    stats: publicStats,
  };
}

function serializeAdminUser(user) {
  return {
    ...serializePublicUser(user),
    lastDeviceId: user.lastDeviceId,
    knownDevices: Array.isArray(user.knownDevices) ? user.knownDevices : [],
  };
}

function validateUsername(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Username must be text.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 20) {
    return { ok: false, message: 'Username must be between 3 and 20 characters.' };
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return { ok: false, message: 'Username can only use letters, numbers, _, -, or .' };
  }
  return { ok: true, username: trimmed };
}

function validatePassword(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Password is required.' };
  }
  if (raw.length < 6 || raw.length > 128) {
    return { ok: false, message: 'Password must be between 6 and 128 characters.' };
  }
  return { ok: true, password: raw };
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function clearPlayerDisconnectTimer(player) {
  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }
}

function serializeRoom(room) {
  return {
    roomId: room.roomId,
    roundId: room.roundId,
    status: room.status,
    players: room.players.map(({ disconnectTimer: _dt, userId: _uid, deviceId: _did, ...rest }) => rest),
    settings: room.settings,
    remainingMs:
      room.status === 'playing' && room.endsAt !== null
        ? Math.max(0, room.endsAt - Date.now())
        : null,
  };
}

function findPlayerInRoom(room, clientId, socketId) {
  if (clientId) {
    const byClient = room.players.find((p) => p.clientId === clientId);
    if (byClient) return byClient;
  }
  return room.players.find((p) => p.id === socketId);
}

function finishRoomMatch(room) {
  if (room.status !== 'playing') return;
  if (room.endTimeout) {
    clearTimeout(room.endTimeout);
    room.endTimeout = null;
  }
  room.status = 'gameover';
  room.endsAt = null;
  room.endedAt = Date.now();
  io.to(room.roomId).emit('room:state', serializeRoom(room));
}

function removePlayerImmediately(socketId, clientId, excludeRoomId) {
  for (const [roomId, room] of rooms.entries()) {
    if (excludeRoomId && roomId === excludeRoomId) continue;
    const idx = room.players.findIndex(
      (p) => (clientId && p.clientId === clientId) || p.id === socketId
    );
    if (idx !== -1) {
      clearPlayerDisconnectTimer(room.players[idx]);
      room.players.splice(idx, 1);
      if (room.players.length === 0) {
        if (room.endTimeout) clearTimeout(room.endTimeout);
        rooms.delete(roomId);
        onRoomCleaned(roomId);
      } else {
        if (!room.players.some((p) => p.isHost)) {
          const nextHost = room.players.find((p) => p.connected) || room.players[0];
          nextHost.isHost = true;
        }
        io.to(roomId).emit('room:state', serializeRoom(room));
      }
    }
  }
}

let onRoomCleaned = () => {};

function handleSocketDisconnect(socketId) {
  for (const [roomId, room] of rooms.entries()) {
    const player = room.players.find((p) => p.id === socketId);
    if (!player) continue;

    player.connected = false;
    clearPlayerDisconnectTimer(player);

    const targetClientId = player.clientId;
    player.disconnectTimer = setTimeout(() => {
      const currentRoom = rooms.get(roomId);
      if (!currentRoom) return;
      const currentPlayerIdx = currentRoom.players.findIndex(
        (p) => p.clientId === targetClientId
      );
      if (currentPlayerIdx === -1) return;
      const currentPlayer = currentRoom.players[currentPlayerIdx];
      if (currentPlayer.connected) return;

      const anyConnected = currentRoom.players.some((p) => p.connected);
      if (!anyConnected) {
        if (currentRoom.endTimeout) clearTimeout(currentRoom.endTimeout);
        currentRoom.players.forEach(clearPlayerDisconnectTimer);
        rooms.delete(roomId);
        onRoomCleaned(roomId);
        return;
      }

      if (currentRoom.status === 'waiting') {
        clearPlayerDisconnectTimer(currentPlayer);
        currentRoom.players.splice(currentPlayerIdx, 1);
        if (!currentRoom.players.some((p) => p.isHost)) {
          const nextHost = currentRoom.players.find((p) => p.connected) || currentRoom.players[0];
          if (nextHost) nextHost.isHost = true;
        }
        io.to(roomId).emit('room:state', serializeRoom(currentRoom));
      }
    }, DISCONNECT_GRACE_MS);

    io.to(roomId).emit('room:state', serializeRoom(room));
  }
}

app.use(express.json({ limit: '64kb' }));

async function resolveAuthAdminElevation(submittedRaw, actingUserId, actingUsernameLower) {
  const codeRaw = typeof submittedRaw === 'string' ? submittedRaw.trim() : '';
  if (!codeRaw) {
    return { ok: true, isAdmin: false };
  }
  if (codeRaw.length > 128) {
    return { ok: false, status: 400, message: 'Admin passcode is too long.' };
  }
  if (isAdminSetupRequired()) {
    if (codeRaw.length < 4) {
      return { ok: false, status: 400, message: 'Admin passcode must be at least 4 characters.' };
    }
    const codeHash = await hashPassword(codeRaw);
    await saveAdminConfig({
      adminUsernameLower: actingUsernameLower,
      codeHash,
      claimedAt: Date.now(),
      claimedByUserId: actingUserId,
    });
    return { ok: true, isAdmin: true };
  }
  const valid = await verifyAdminCode(codeRaw);
  if (!valid) {
    return { ok: false, status: 401, message: 'Invalid admin passcode.' };
  }
  return { ok: true, isAdmin: true };
}

function applyAdminStatsPatch(target, bodyStats) {
  if (bodyStats.resetAll === true) {
    target.stats = createEmptyStats();
    return { ok: true, updatedAny: true };
  }

  const editableFields = [
    'totalCorrect',
    'totalWrong',
    'totalSkipped',
    'totalTimeMs',
    'matchesPlayed',
    'soloMatches',
    'multiplayerMatches',
    'bestScore',
    'bestStreak',
  ];

  let updatedAny = false;
  for (const field of editableFields) {
    if (bodyStats[field] === undefined) continue;
    const rawNum = Number(bodyStats[field]);
    if (!Number.isFinite(rawNum)) {
      return { ok: false, message: `Invalid value for ${field}.` };
    }
    const maxCap = field === 'totalTimeMs' ? 100000000000 : 1000000000;
    target.stats[field] = Math.max(0, Math.min(maxCap, Math.round(rawNum)));
    updatedAny = true;
  }

  if (bodyStats.topics && typeof bodyStats.topics === 'object') {
    const nextTopics = { ...target.stats.topics };
    for (const [op, rawTopic] of Object.entries(bodyStats.topics)) {
      if (!VALID_OPERATIONS.has(op) || !rawTopic || typeof rawTopic !== 'object') continue;
      const clampInt = (val, max = 1000000000) => {
        const num = Number(val);
        return Number.isFinite(num) ? Math.max(0, Math.min(max, Math.round(num))) : 0;
      };
      nextTopics[op] = {
        correct: clampInt(rawTopic.correct),
        wrong: clampInt(rawTopic.wrong),
        skipped: clampInt(rawTopic.skipped),
        totalTimeMs: clampInt(rawTopic.totalTimeMs, 100000000000),
      };
      updatedAny = true;
    }
    target.stats.topics = nextTopics;
  }

  if (Array.isArray(bodyStats.recentMatches)) {
    const sanitizedMatches = [];
    for (const item of bodyStats.recentMatches.slice(0, 20)) {
      if (!item || typeof item !== 'object') continue;
      const mode =
        item.mode === 'multiplayer' || item.mode === 'personal' ? item.mode : 'solo';
      const clampMatchInt = (val, min = 0, max = 1000000000) => {
        const num = Number(val);
        return Number.isFinite(num) ? Math.max(min, Math.min(max, Math.round(num))) : min;
      };
      const ops = Array.isArray(item.operations)
        ? item.operations.filter((op) => typeof op === 'string' && VALID_OPERATIONS.has(op))
        : ['add'];
      sanitizedMatches.push({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 80)
            : `admin-${Date.now()}-${sanitizedMatches.length}`,
        mode,
        playedAt: clampMatchInt(item.playedAt != null ? item.playedAt : Date.now(), 0, 9999999999999),
        score: clampMatchInt(item.score, -1000000000, 1000000000),
        correct: clampMatchInt(item.correct),
        wrong: clampMatchInt(item.wrong),
        skipped: clampMatchInt(item.skipped),
        level: clampMatchInt(item.level != null ? item.level : 4, 1, 20),
        durationSec: clampMatchInt(item.durationSec != null ? item.durationSec : 60, 15, 300),
        operations: ops.length > 0 ? ops : ['add'],
      });
    }
    target.stats.recentMatches = sanitizedMatches;
    updatedAny = true;
  }

  return { ok: true, updatedAny };
}

function formatDeviceBanMessage(ban) {
  return ban.reason
    ? `This device has been banned by an admin (${ban.reason}).`
    : 'This device has been banned by an admin.';
}

function formatAccountBanMessage(user) {
  return user.banReason
    ? `This account has been banned by an admin (${user.banReason}).`
    : 'This account has been banned by an admin.';
}

function buildDeviceErrorPayload(ban, deviceId) {
  return {
    message: formatDeviceBanMessage(ban),
    deviceBanned: true,
    deviceId: deviceId || ban.deviceId,
    reason: ban.reason || null,
    bannedAt: ban.bannedAt,
  };
}

function buildAccountBanErrorPayload(user, extra) {
  return {
    message: formatAccountBanMessage(user),
    accountBanned: true,
    reason: user.banReason || null,
    bannedAt: user.bannedAt || null,
    ...(extra || {}),
  };
}

app.get('/api/device/status', (req, res) => {
  const { allDeviceIds, primaryDeviceId } = extractRequestDeviceIds(req);
  const ensuredDeviceId = ensureDeviceCookie(req, res, primaryDeviceId);
  const checkIds = Array.from(new Set([ensuredDeviceId, ...allDeviceIds]));
  const deviceBan = findBannedDevice(checkIds);
  return res.json({
    deviceId: ensuredDeviceId,
    banned: Boolean(deviceBan),
    reason: deviceBan ? deviceBan.reason || null : null,
    bannedAt: deviceBan ? deviceBan.bannedAt || null : null,
  });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { allDeviceIds, primaryDeviceId } = extractRequestDeviceIds(req);
    const ensuredDeviceId = ensureDeviceCookie(req, res, primaryDeviceId);
    const checkDeviceIds = Array.from(new Set([ensuredDeviceId, ...allDeviceIds]));
    const deviceBan = findBannedDevice(checkDeviceIds);
    if (deviceBan) {
      return res.status(403).json(buildDeviceErrorPayload(deviceBan, ensuredDeviceId));
    }

    const userCheck = validateUsername(req.body && req.body.username);
    if (!userCheck.ok) {
      return res.status(400).json({ message: userCheck.message });
    }
    const passCheck = validatePassword(req.body && req.body.password);
    if (!passCheck.ok) {
      return res.status(400).json({ message: passCheck.message });
    }

    const users = loadUsers();
    const lower = userCheck.username.toLowerCase();
    if (users.some((u) => u.usernameLower === lower)) {
      return res.status(409).json({ message: 'That username is already taken.' });
    }

    const newUserId = crypto.randomUUID();
    const adminCheck = await resolveAuthAdminElevation(req.body && req.body.adminCode, newUserId, lower);
    if (!adminCheck.ok) {
      return res.status(adminCheck.status).json({ message: adminCheck.message });
    }

    const passwordHash = await hashPassword(passCheck.password);
    const orderedDevices = Array.from(
      new Set([primaryDeviceId, ensuredDeviceId, ...allDeviceIds].filter(Boolean))
    );
    const newUser = {
      id: newUserId,
      username: userCheck.username,
      usernameLower: lower,
      passwordHash,
      isAdmin: adminCheck.isAdmin,
      banned: false,
      lastDeviceId: orderedDevices[0],
      knownDevices: orderedDevices.slice(0, 15),
      createdAt: Date.now(),
      stats: createEmptyStats(),
    };

    await saveUsers([...users, newUser]);
    const token = await createSessionForUser(newUser);
    res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
    return res.status(201).json({
      token,
      deviceId: ensuredDeviceId,
      user: serializePublicUser(newUser),
      adminSetupRequired: isAdminSetupRequired(),
      envCodeConfigured: isEnvAdminConfigured(),
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ message: 'Unable to create account right now.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { allDeviceIds, primaryDeviceId } = extractRequestDeviceIds(req);
    const ensuredDeviceId = ensureDeviceCookie(req, res, primaryDeviceId);
    const checkDeviceIds = Array.from(new Set([ensuredDeviceId, ...allDeviceIds]));
    const deviceBan = findBannedDevice(checkDeviceIds);
    if (deviceBan) {
      return res.status(403).json(buildDeviceErrorPayload(deviceBan, ensuredDeviceId));
    }

    const usernameRaw = req.body && typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const passwordRaw = req.body && typeof req.body.password === 'string' ? req.body.password : '';
    if (!usernameRaw || !passwordRaw) {
      return res.status(400).json({ message: 'Enter both username and password.' });
    }

    const users = loadUsers();
    const user = users.find((u) => u.usernameLower === usernameRaw.toLowerCase());
    if (!user) {
      await hashPassword(passwordRaw);
      return res.status(401).json({ message: 'Invalid username or password.' });
    }

    const valid = await verifyPassword(passwordRaw, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid username or password.' });
    }

    if (user.banned) {
      return res.status(403).json(buildAccountBanErrorPayload(user));
    }

    const adminCheck = await resolveAuthAdminElevation(
      req.body && req.body.adminCode,
      user.id,
      user.usernameLower
    );
    if (!adminCheck.ok) {
      return res.status(adminCheck.status).json({ message: adminCheck.message });
    }

    let usersDirty = false;
    if (adminCheck.isAdmin && !user.isAdmin) {
      user.isAdmin = true;
      usersDirty = true;
    }
    const orderedDevices = Array.from(
      new Set([primaryDeviceId, ensuredDeviceId, ...allDeviceIds].filter(Boolean))
    );
    if (recordDeviceOnUser(user, orderedDevices)) {
      usersDirty = true;
    }
    if (usersDirty) {
      await saveUsers(users);
    }

    const token = await createSessionForUser(user);
    res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req));
    return res.json({
      token,
      deviceId: ensuredDeviceId,
      user: serializePublicUser(user),
      adminSetupRequired: isAdminSetupRequired(),
      envCodeConfigured: isEnvAdminConfigured(),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Unable to log in right now.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  if (!isTrustedCookieMutation(req)) {
    return res.status(403).json({ message: 'Forbidden.' });
  }
  const token = extractRequestToken(req);
  await revokeSessionToken(token);
  const { maxAge: _maxAge, ...clearOpts } = getCookieOptions(req);
  res.clearCookie(SESSION_COOKIE_NAME, clearOpts);
  return res.json({ ok: true });
});

app.get('/api/account/me', async (req, res) => {
  const { allDeviceIds, primaryDeviceId } = extractRequestDeviceIds(req);
  const ensuredDeviceId = ensureDeviceCookie(req, res, primaryDeviceId);
  const checkDeviceIds = Array.from(new Set([ensuredDeviceId, ...allDeviceIds]));
  const deviceBan = findBannedDevice(checkDeviceIds);
  if (deviceBan) {
    return res.status(403).json({
      ...buildDeviceErrorPayload(deviceBan, ensuredDeviceId),
      adminSetupRequired: isAdminSetupRequired(),
      envCodeConfigured: isEnvAdminConfigured(),
    });
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  const token = extractBearerToken(req.headers.authorization) || cookieToken;
  const user = findUserByToken(token);
  if (!user) {
    return res.status(401).json({
      message: 'Not logged in.',
      deviceId: ensuredDeviceId,
      adminSetupRequired: isAdminSetupRequired(),
      envCodeConfigured: isEnvAdminConfigured(),
    });
  }
  if (user.banned) {
    await revokeSessionToken(token);
    const { maxAge: _maxAge, ...clearOpts } = getCookieOptions(req);
    res.clearCookie(SESSION_COOKIE_NAME, clearOpts);
    return res.status(403).json(
      buildAccountBanErrorPayload(user, {
        deviceId: ensuredDeviceId,
        adminSetupRequired: isAdminSetupRequired(),
        envCodeConfigured: isEnvAdminConfigured(),
      })
    );
  }

  const orderedDevices = Array.from(
    new Set([primaryDeviceId, ensuredDeviceId, ...allDeviceIds].filter(Boolean))
  );
  if (recordDeviceOnUser(user, orderedDevices)) {
    await saveUsers(loadUsers());
  }

  const cookieActive = Boolean(cookieToken && findUserByToken(cookieToken)?.id === user.id);
  if (cookieActive) {
    res.cookie(SESSION_COOKIE_NAME, cookieToken, getCookieOptions(req));
  }
  return res.json({
    user: serializePublicUser(user),
    deviceId: ensuredDeviceId,
    cookieActive,
    adminSetupRequired: isAdminSetupRequired(),
    envCodeConfigured: isEnvAdminConfigured(),
  });
});

app.get('/api/admin/status', (_req, res) => {
  return res.json({
    adminSetupRequired: isAdminSetupRequired(),
    envConfigured: isEnvAdminConfigured(),
  });
});

function verifyHttpDeviceAndUser(req, res) {
  const { allDeviceIds, primaryDeviceId } = extractRequestDeviceIds(req);
  const deviceBan = findBannedDevice(allDeviceIds);
  if (deviceBan) {
    res.status(403).json(buildDeviceErrorPayload(deviceBan, primaryDeviceId));
    return { ok: false };
  }
  const token = extractRequestToken(req);
  const user = findUserByToken(token);
  if (!user) {
    res.status(401).json({ message: 'Log in required.' });
    return { ok: false };
  }
  if (user.banned) {
    res.status(403).json(buildAccountBanErrorPayload(user));
    return { ok: false };
  }
  return { ok: true, user, deviceIds: allDeviceIds };
}

app.post('/api/admin/claim-code', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const { user } = check;
    if (!isAdminSetupRequired()) {
      return res.status(409).json({ message: 'Admin passcode is already configured.' });
    }
    const codeRaw = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (codeRaw.length < 4 || codeRaw.length > 128) {
      return res.status(400).json({ message: 'Admin passcode must be between 4 and 128 characters.' });
    }

    const codeHash = await hashPassword(codeRaw);
    await saveAdminConfig({
      adminUsernameLower: user.usernameLower,
      codeHash,
      claimedAt: Date.now(),
      claimedByUserId: user.id,
    });

    user.isAdmin = true;
    await saveUsers(loadUsers());
    return res.json({
      user: serializePublicUser(user),
      adminSetupRequired: false,
    });
  } catch (err) {
    console.error('Admin claim-code error:', err);
    return res.status(500).json({ message: 'Unable to configure admin passcode.' });
  }
});

app.post('/api/admin/unlock', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const { user } = check;
    if (isAdminSetupRequired()) {
      return res.status(409).json({
        message: 'Admin passcode is not configured yet.',
        adminSetupRequired: true,
      });
    }
    const codeRaw = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (!codeRaw || codeRaw.length > 128) {
      return res.status(400).json({ message: 'Enter the admin passcode.' });
    }

    const valid = await verifyAdminCode(codeRaw);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid admin passcode.' });
    }

    user.isAdmin = true;
    await saveUsers(loadUsers());
    return res.json({
      user: serializePublicUser(user),
      adminSetupRequired: false,
    });
  } catch (err) {
    console.error('Admin unlock error:', err);
    return res.status(500).json({ message: 'Unable to verify admin passcode.' });
  }
});

app.post('/api/admin/deactivate', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const { user } = check;
    user.isAdmin = false;
    await saveUsers(loadUsers());
    return res.json({ user: serializePublicUser(user) });
  } catch (err) {
    console.error('Admin deactivate error:', err);
    return res.status(500).json({ message: 'Unable to update admin state.' });
  }
});

app.post('/api/admin/update-stats', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const { user } = check;
    if (!user.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const bodyStats = req.body && typeof req.body === 'object' ? req.body : {};
    const targetUserId =
      typeof bodyStats.targetUserId === 'string' && bodyStats.targetUserId.trim()
        ? bodyStats.targetUserId.trim()
        : user.id;
    const target = findUserById(targetUserId);
    if (!target) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    const result = applyAdminStatsPatch(target, bodyStats);
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    if (!result.updatedAny) {
      return res.status(400).json({ message: 'Provide at least one stat field to update.' });
    }

    await saveUsers(loadUsers());
    return res.json({ user: serializePublicUser(target) });
  } catch (err) {
    console.error('Admin update-stats error:', err);
    return res.status(500).json({ message: 'Unable to update stats.' });
  }
});

app.get('/api/admin/users', (req, res) => {
  const check = verifyHttpDeviceAndUser(req, res);
  if (!check.ok) return;
  if (!check.user.isAdmin) {
    return res.status(403).json({ message: 'Admin access required.' });
  }
  const users = loadUsers();
  return res.json({
    users: users.map((u) => serializeAdminUser(u)),
    bannedDevices: loadBannedDevices(),
  });
});

app.post('/api/admin/users', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    if (!check.user.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const userCheck = validateUsername(req.body && req.body.username);
    if (!userCheck.ok) {
      return res.status(400).json({ message: userCheck.message });
    }
    const passCheck = validatePassword(req.body && req.body.password);
    if (!passCheck.ok) {
      return res.status(400).json({ message: passCheck.message });
    }

    const users = loadUsers();
    const lower = userCheck.username.toLowerCase();
    if (users.some((u) => u.usernameLower === lower)) {
      return res.status(409).json({ message: 'That username is already taken.' });
    }

    const passwordHash = await hashPassword(passCheck.password);
    const created = {
      id: crypto.randomUUID(),
      username: userCheck.username,
      usernameLower: lower,
      passwordHash,
      isAdmin: Boolean(req.body && req.body.isAdmin),
      banned: false,
      createdAt: Date.now(),
      stats: createEmptyStats(),
    };
    const nextUsers = [...users, created];
    await saveUsers(nextUsers);
    return res.status(201).json({
      user: serializeAdminUser(created),
      users: nextUsers.map((u) => serializeAdminUser(u)),
      bannedDevices: loadBannedDevices(),
    });
  } catch (err) {
    console.error('Admin create user error:', err);
    return res.status(500).json({ message: 'Unable to create account.' });
  }
});

app.post('/api/admin/users/:userId/update', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    if (!check.user.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const targetId = String(req.params.userId || '').trim();
    const users = loadUsers();
    const target = users.find((u) => u.id === targetId);
    if (!target) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    let updatedAny = false;

    if (typeof body.username === 'string' && body.username.trim() !== target.username) {
      const userCheck = validateUsername(body.username);
      if (!userCheck.ok) {
        return res.status(400).json({ message: userCheck.message });
      }
      const nextLower = userCheck.username.toLowerCase();
      if (users.some((u) => u.id !== target.id && u.usernameLower === nextLower)) {
        return res.status(409).json({ message: 'That username is already taken.' });
      }
      target.username = userCheck.username;
      target.usernameLower = nextLower;
      updatedAny = true;
    }

    if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
      const passCheck = validatePassword(body.newPassword);
      if (!passCheck.ok) {
        return res.status(400).json({ message: passCheck.message });
      }
      target.passwordHash = await hashPassword(passCheck.password);
      updatedAny = true;
    }

    if (typeof body.isAdmin === 'boolean' && Boolean(target.isAdmin) !== body.isAdmin) {
      target.isAdmin = body.isAdmin;
      updatedAny = true;
    }

    const statsTarget = body.stats && typeof body.stats === 'object' ? body.stats : body;
    const statsResult = applyAdminStatsPatch(target, statsTarget);
    if (!statsResult.ok) {
      return res.status(400).json({ message: statsResult.message });
    }
    if (statsResult.updatedAny) {
      updatedAny = true;
    }

    if (!updatedAny) {
      return res.status(400).json({ message: 'No changes provided.' });
    }

    await saveUsers(users);
    return res.json({
      user: serializeAdminUser(target),
      users: users.map((u) => serializeAdminUser(u)),
      bannedDevices: loadBannedDevices(),
    });
  } catch (err) {
    console.error('Admin update user error:', err);
    return res.status(500).json({ message: 'Unable to update account.' });
  }
});

app.post('/api/admin/users/:userId/revoke-sessions', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const caller = check.user;
    if (!caller.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const targetId = String(req.params.userId || '').trim();
    const users = loadUsers();
    const target = users.find((u) => u.id === targetId);
    if (!target) {
      return res.status(404).json({ message: 'Account not found.' });
    }
    if (target.id === caller.id) {
      return res.status(400).json({ message: 'Use Log Out to end your own active session.' });
    }

    const revokedCount = await revokeAllSessionsForUser(target.id);
    if (target.isAdmin) {
      target.isAdmin = false;
      await saveUsers(users);
    }
    return res.json({
      ok: true,
      revokedCount,
      users: users.map((u) => serializeAdminUser(u)),
    });
  } catch (err) {
    console.error('Admin revoke sessions error:', err);
    return res.status(500).json({ message: 'Unable to sign out account.' });
  }
});

app.post('/api/admin/users/:userId/ban-account', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const caller = check.user;
    if (!caller.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const targetId = String(req.params.userId || '').trim();
    const users = loadUsers();
    const target = users.find((u) => u.id === targetId);
    if (!target) {
      return res.status(404).json({ message: 'Account not found.' });
    }
    if (target.id === caller.id) {
      return res.status(400).json({ message: 'You cannot ban your own currently logged-in account.' });
    }

    const shouldBan = req.body ? req.body.banned !== false : true;
    const cleanReason =
      req.body && typeof req.body.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 160)
        : undefined;

    if (shouldBan) {
      target.banned = true;
      target.bannedAt = Date.now();
      target.banReason = cleanReason;
      await saveUsers(users);
      await revokeAllSessionsForUser(target.id);
      purgeBannedAccountFromRooms(target.id, formatAccountBanMessage(target), cleanReason);
    } else {
      target.banned = false;
      target.bannedAt = undefined;
      target.banReason = undefined;
      await saveUsers(users);
    }

    return res.json({
      user: serializeAdminUser(target),
      users: users.map((u) => serializeAdminUser(u)),
      bannedDevices: loadBannedDevices(),
    });
  } catch (err) {
    console.error('Admin ban account error:', err);
    return res.status(500).json({ message: 'Unable to update account ban state.' });
  }
});

app.post('/api/admin/bans/device', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const caller = check.user;
    if (!caller.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const cleanDeviceId = sanitizeDeviceId(req.body && req.body.deviceId);
    if (!cleanDeviceId) {
      return res.status(400).json({
        message: 'Enter a valid device ID (8–80 letters, numbers, _ or -).',
      });
    }

    const shouldBan = req.body ? req.body.banned !== false : true;
    if (shouldBan && check.deviceIds.includes(cleanDeviceId)) {
      return res.status(400).json({
        message: 'You cannot ban the device you are currently using.',
      });
    }

    const cleanReason =
      req.body && typeof req.body.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 160)
        : undefined;
    const lastUsername =
      req.body && typeof req.body.lastUsername === 'string' && req.body.lastUsername.trim()
        ? req.body.lastUsername.trim().slice(0, 24)
        : undefined;

    const currentBans = loadBannedDevices();
    if (shouldBan) {
      const existingBan = currentBans.find((b) => b.deviceId === cleanDeviceId);
      const matchedUser = loadUsers().find(
        (u) => u.lastDeviceId === cleanDeviceId || (Array.isArray(u.knownDevices) && u.knownDevices.includes(cleanDeviceId))
      );
      const record = {
        deviceId: cleanDeviceId,
        bannedAt: Date.now(),
        reason: cleanReason,
        bannedBy: caller.username,
        lastUsername: lastUsername || (existingBan && existingBan.lastUsername) || (matchedUser && matchedUser.username),
      };
      const nextBans = [record, ...currentBans.filter((b) => b.deviceId !== cleanDeviceId)];
      await saveBannedDevices(nextBans);
      purgeBannedDeviceFromRooms(cleanDeviceId, formatDeviceBanMessage(record), cleanReason);
    } else {
      const nextBans = currentBans.filter((b) => b.deviceId !== cleanDeviceId);
      await saveBannedDevices(nextBans);
    }

    return res.json({
      bannedDevices: loadBannedDevices(),
      users: loadUsers().map((u) => serializeAdminUser(u)),
    });
  } catch (err) {
    console.error('Admin device ban error:', err);
    return res.status(500).json({ message: 'Unable to update device ban state.' });
  }
});

app.delete('/api/admin/users/:userId', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const caller = check.user;
    if (!caller.isAdmin) {
      return res.status(403).json({ message: 'Admin access required.' });
    }

    const targetId = String(req.params.userId || '').trim();
    if (targetId === caller.id) {
      return res.status(400).json({ message: 'Cannot delete your currently logged-in account.' });
    }
    const users = loadUsers();
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    const nextUsers = users.filter((u) => u.id !== targetId);
    await saveUsers(nextUsers);
    await revokeAllSessionsForUser(targetId);
    purgeBannedAccountFromRooms(targetId, 'Your account was removed by an admin.');
    return res.json({
      deletedId: targetId,
      users: nextUsers.map((u) => serializeAdminUser(u)),
      bannedDevices: loadBannedDevices(),
    });
  } catch (err) {
    console.error('Admin delete user error:', err);
    return res.status(500).json({ message: 'Unable to delete account.' });
  }
});

app.post('/api/account/record-match', async (req, res) => {
  try {
    if (!isTrustedCookieMutation(req)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const check = verifyHttpDeviceAndUser(req, res);
    if (!check.ok) return;
    const { user } = check;

    const matchKey =
      req.body && typeof req.body.matchKey === 'string' ? req.body.matchKey.trim().slice(0, 80) : '';
    if (!matchKey) {
      return res.status(400).json({ message: 'Missing match identifier.' });
    }

    if (user.stats.recordedMatchKeys.includes(matchKey)) {
      return res.json({ user: serializePublicUser(user) });
    }

    const rawItems = req.body && Array.isArray(req.body.items) ? req.body.items.slice(0, 500) : [];
    if (rawItems.length === 0) {
      return res.json({ user: serializePublicUser(user) });
    }

    const mode =
      req.body && (req.body.mode === 'multiplayer' || req.body.mode === 'personal')
        ? req.body.mode
        : 'solo';
    const score = Number.isFinite(Number(req.body && req.body.score)) ? Math.round(Number(req.body.score)) : 0;
    const maxStreak = Number.isFinite(Number(req.body && req.body.maxStreak))
      ? Math.max(0, Math.round(Number(req.body.maxStreak)))
      : 0;
    const level = Number.isFinite(Number(req.body && req.body.level))
      ? Math.max(1, Math.min(20, Math.round(Number(req.body.level))))
      : 4;
    const durationSec = Number.isFinite(Number(req.body && req.body.durationSec))
      ? Math.max(15, Math.min(300, Math.round(Number(req.body.durationSec))))
      : 60;

    let matchCorrect = 0;
    let matchWrong = 0;
    let matchSkipped = 0;
    let matchTimeMs = 0;
    const touchedOps = new Set();

    for (const item of rawItems) {
      const op = item && typeof item.operation === 'string' ? item.operation : '';
      const status = item && item.status;
      if (!VALID_OPERATIONS.has(op)) continue;
      if (status !== 'correct' && status !== 'wrong' && status !== 'skipped') continue;

      const timeMs = Number.isFinite(Number(item.timeMs))
        ? Math.max(100, Math.min(300000, Math.round(Number(item.timeMs))))
        : 1000;

      touchedOps.add(op);
      if (!user.stats.topics[op]) {
        user.stats.topics[op] = { correct: 0, wrong: 0, skipped: 0, totalTimeMs: 0 };
      }

      if (status === 'correct') {
        user.stats.topics[op].correct += 1;
        matchCorrect += 1;
      } else if (status === 'wrong') {
        user.stats.topics[op].wrong += 1;
        matchWrong += 1;
      } else {
        user.stats.topics[op].skipped += 1;
        matchSkipped += 1;
      }
      user.stats.topics[op].totalTimeMs += timeMs;
      matchTimeMs += timeMs;
    }

    user.stats.totalCorrect += matchCorrect;
    user.stats.totalWrong += matchWrong;
    user.stats.totalSkipped += matchSkipped;
    user.stats.totalTimeMs += matchTimeMs;
    user.stats.matchesPlayed += 1;
    if (mode === 'multiplayer') {
      user.stats.multiplayerMatches += 1;
    } else {
      user.stats.soloMatches += 1;
    }
    if (user.stats.matchesPlayed === 1 || score > user.stats.bestScore) {
      user.stats.bestScore = score;
    }
    if (maxStreak > user.stats.bestStreak) {
      user.stats.bestStreak = maxStreak;
    }

    user.stats.recentMatches = [
      {
        id: matchKey,
        mode,
        playedAt: Date.now(),
        score,
        correct: matchCorrect,
        wrong: matchWrong,
        skipped: matchSkipped,
        level,
        durationSec,
        operations: Array.from(touchedOps),
      },
      ...user.stats.recentMatches,
    ].slice(0, 20);

    user.stats.recordedMatchKeys = [matchKey, ...user.stats.recordedMatchKeys].slice(0, 100);

    await saveUsers(loadUsers());
    return res.json({ user: serializePublicUser(user) });
  } catch (err) {
    console.error('Record match error:', err);
    return res.status(500).json({ message: 'Unable to record match stats.' });
  }
});

app.use(express.static(path.join(__dirname, 'dist')));

const socketDeviceMeta = new Map();

function resolveSocketDevices(socket, payloadDeviceId) {
  const prev = socketDeviceMeta.get(socket.id);
  const fromPayload = sanitizeDeviceId(payloadDeviceId);
  const fromAuth = sanitizeDeviceId(socket.handshake && socket.handshake.auth && socket.handshake.auth.deviceId);
  const rawHeader = socket.handshake && socket.handshake.headers && socket.handshake.headers['x-device-id'];
  const fromHeader = sanitizeDeviceId(Array.isArray(rawHeader) ? rawHeader[0] : rawHeader);
  const cookieHeader = socket.handshake && socket.handshake.headers && socket.handshake.headers.cookie;
  const cookies = parseCookies(Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader);
  const fromCookie = sanitizeDeviceId(cookies[DEVICE_COOKIE_NAME]);

  const set = new Set((prev && prev.deviceIds) || []);
  if (fromPayload) set.add(fromPayload);
  if (fromAuth) set.add(fromAuth);
  if (fromHeader) set.add(fromHeader);
  if (fromCookie) set.add(fromCookie);

  const deviceIds = Array.from(set);
  const primaryDeviceId = fromPayload || fromAuth || fromHeader || fromCookie || (prev && prev.primaryDeviceId);
  socketDeviceMeta.set(socket.id, {
    deviceIds,
    primaryDeviceId,
    userId: prev && prev.userId,
  });
  return { deviceIds, primaryDeviceId };
}

function resolveRawSocketUser(socket, payloadToken) {
  if (payloadToken) {
    const byPayload = findUserByToken(payloadToken);
    if (byPayload) return byPayload;
  }
  const cookieHeader = socket.handshake && socket.handshake.headers && socket.handshake.headers.cookie;
  const cookies = parseCookies(cookieHeader);
  return findUserByToken(cookies[SESSION_COOKIE_NAME]);
}

function resolveSocketUser(socket, payloadToken) {
  const user = resolveRawSocketUser(socket, payloadToken);
  if (!user || user.banned) return undefined;
  return user;
}

function checkSocketAccess(socket, payload) {
  const { deviceIds, primaryDeviceId } = resolveSocketDevices(socket, payload && payload.deviceId);
  const deviceBan = findBannedDevice(deviceIds);
  if (deviceBan) {
    const msg = formatDeviceBanMessage(deviceBan);
    socket.emit('device:banned', {
      message: msg,
      reason: deviceBan.reason || null,
      bannedAt: deviceBan.bannedAt,
      deviceId: primaryDeviceId || deviceBan.deviceId,
    });
    return { ok: false, kind: 'device', message: msg };
  }

  const rawUser = resolveRawSocketUser(socket, payload && payload.authToken);
  if (rawUser && rawUser.banned) {
    const msg = formatAccountBanMessage(rawUser);
    socket.emit('account:banned', {
      message: msg,
      reason: rawUser.banReason || null,
      bannedAt: rawUser.bannedAt || null,
    });
    return { ok: false, kind: 'account', message: msg };
  }

  if (rawUser) {
    const prev = socketDeviceMeta.get(socket.id);
    socketDeviceMeta.set(socket.id, {
      deviceIds: (prev && prev.deviceIds) || deviceIds,
      primaryDeviceId: (prev && prev.primaryDeviceId) || primaryDeviceId,
      userId: rawUser.id,
    });
  }

  return { ok: true, user: rawUser, deviceIds, primaryDeviceId };
}

function purgeBannedAccountFromRooms(targetUserId, message, reason) {
  for (const [sockId, meta] of socketDeviceMeta.entries()) {
    if (meta.userId === targetUserId) {
      const sock = io.sockets.sockets.get(sockId);
      if (sock) {
        sock.emit('account:banned', { message, reason: reason || null });
        for (const rId of sock.rooms) {
          if (rId !== sock.id) sock.leave(rId);
        }
        specialEvents.setSocketRoom(sock, '', '', null);
      }
    }
  }

  for (const [roomId, room] of rooms.entries()) {
    const matches = room.players.filter((p) => p.userId === targetUserId);
    if (matches.length === 0) continue;
    for (const p of matches) {
      clearPlayerDisconnectTimer(p);
      room.adminEffects.delete(p.clientId);
      const targetSock = io.sockets.sockets.get(p.id);
      if (targetSock) {
        targetSock.emit('account:banned', { message, reason: reason || null });
        targetSock.leave(roomId);
        specialEvents.setSocketRoom(targetSock, p.clientId, p.name, null);
      }
    }
    room.players = room.players.filter((p) => p.userId !== targetUserId);
    if (room.players.length === 0) {
      if (room.endTimeout) clearTimeout(room.endTimeout);
      rooms.delete(roomId);
      onRoomCleaned(roomId);
    } else {
      if (!room.players.some((p) => p.isHost)) {
        const nextHost = room.players.find((p) => p.connected) || room.players[0];
        if (nextHost) nextHost.isHost = true;
      }
      io.to(roomId).emit('room:state', serializeRoom(room));
    }
  }
}

function purgeBannedDeviceFromRooms(targetDeviceId, message, reason) {
  for (const [sockId, meta] of socketDeviceMeta.entries()) {
    if (meta.deviceIds.includes(targetDeviceId)) {
      const sock = io.sockets.sockets.get(sockId);
      if (sock) {
        sock.emit('device:banned', { message, reason: reason || null, deviceId: targetDeviceId });
        for (const rId of sock.rooms) {
          if (rId !== sock.id) sock.leave(rId);
        }
        specialEvents.setSocketRoom(sock, '', '', null);
      }
    }
  }

  for (const [roomId, room] of rooms.entries()) {
    const matches = room.players.filter((p) => {
      if (p.deviceId === targetDeviceId) return true;
      const meta = socketDeviceMeta.get(p.id);
      return Boolean(meta && meta.deviceIds.includes(targetDeviceId));
    });
    if (matches.length === 0) continue;
    for (const p of matches) {
      clearPlayerDisconnectTimer(p);
      room.adminEffects.delete(p.clientId);
      const targetSock = io.sockets.sockets.get(p.id);
      if (targetSock) {
        targetSock.emit('device:banned', { message, reason: reason || null, deviceId: targetDeviceId });
        targetSock.leave(roomId);
        specialEvents.setSocketRoom(targetSock, p.clientId, p.name, null);
      }
    }
    room.players = room.players.filter((p) => {
      if (p.deviceId === targetDeviceId) return false;
      const meta = socketDeviceMeta.get(p.id);
      return !(meta && meta.deviceIds.includes(targetDeviceId));
    });
    if (room.players.length === 0) {
      if (room.endTimeout) clearTimeout(room.endTimeout);
      rooms.delete(roomId);
      onRoomCleaned(roomId);
    } else {
      if (!room.players.some((p) => p.isHost)) {
        const nextHost = room.players.find((p) => p.connected) || room.players[0];
        if (nextHost) nextHost.isHost = true;
      }
      io.to(roomId).emit('room:state', serializeRoom(room));
    }
  }
}

const specialEvents = createSpecialEventManager({
  io,
  rooms,
  resolveSocketUser,
  findPlayerInRoom,
  checkSocketAllowed: (sock, payload) => {
    const res = checkSocketAccess(sock, payload || {});
    if (!res.ok) {
      return { ok: false, message: res.message };
    }
    return { ok: true };
  },
});
onRoomCleaned = (roomId) => specialEvents.clearRoomEvent(roomId);

io.on('connection', (socket) => {
  checkSocketAccess(socket);
  specialEvents.registerSocketHandlers(socket);
  socket.on('room:create', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) {
      socket.emit('room:error', { message: access.message });
      return;
    }
    const verifiedUser = access.user;
    if (!verifiedUser) {
      socket.emit('room:error', {
        message: 'Log in required to create online matches. Guests can practice solo.',
      });
      return;
    }
    if (recordDeviceOnUser(verifiedUser, access.deviceIds)) {
      saveUsers(loadUsers()).catch(() => {});
    }
    const safeName = verifiedUser.username;

    const safeClientId = (payload.clientId || '').trim() || socket.id;
    removePlayerImmediately(socket.id, safeClientId);

    const roomId = generateRoomCode();
    const settings = payload.settings
      ? { ...DEFAULT_SETTINGS, ...payload.settings }
      : { ...DEFAULT_SETTINGS };

    const room = {
      roomId,
      roundId: 0,
      status: 'waiting',
      players: [
        {
          id: socket.id,
          clientId: safeClientId,
          userId: verifiedUser.id,
          deviceId: access.primaryDeviceId,
          name: safeName,
          isAuthenticated: true,
          score: 0,
          correctCount: 0,
          wrongCount: 0,
          streak: 0,
          isHost: true,
          connected: true,
          disconnectTimer: null,
        },
      ],
      settings,
      endsAt: null,
      endedAt: null,
      endTimeout: null,
      adminEffects: new Map(),
      effectSeq: 0,
    };

    rooms.set(roomId, room);
    socket.join(roomId);
    socket.emit('room:state', serializeRoom(room));
    specialEvents.setSocketRoom(socket, safeClientId, safeName, roomId);
  });

  socket.on('room:join', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) {
      socket.emit('room:error', { message: access.message });
      return;
    }
    const verifiedUser = access.user;
    if (!verifiedUser) {
      socket.emit('room:error', {
        message: 'Log in required to join online matches. Guests can practice solo.',
      });
      return;
    }
    if (recordDeviceOnUser(verifiedUser, access.deviceIds)) {
      saveUsers(loadUsers()).catch(() => {});
    }
    const safeName = verifiedUser.username;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    if (!cleanId) {
      socket.emit('room:error', { message: 'Enter a valid room code.' });
      return;
    }

    const room = rooms.get(cleanId);
    if (!room) {
      socket.emit('room:error', { message: `Room "${cleanId}" was not found.` });
      return;
    }

    const safeClientId = (payload.clientId || '').trim() || socket.id;
    removePlayerImmediately(socket.id, safeClientId, cleanId);

    const existing = room.players.find((p) => p.clientId === safeClientId);
    if (existing) {
      clearPlayerDisconnectTimer(existing);
      existing.id = socket.id;
      existing.userId = verifiedUser.id;
      existing.deviceId = access.primaryDeviceId || existing.deviceId;
      existing.name = safeName;
      existing.isAuthenticated = true;
      existing.connected = true;
    } else {
      room.players.push({
        id: socket.id,
        clientId: safeClientId,
        userId: verifiedUser.id,
        deviceId: access.primaryDeviceId,
        name: safeName,
        isAuthenticated: true,
        score: 0,
        correctCount: 0,
        wrongCount: 0,
        streak: 0,
        isHost: room.players.length === 0,
        connected: true,
        disconnectTimer: null,
      });
    }

    socket.join(cleanId);
    io.to(cleanId).emit('room:state', serializeRoom(room));
    specialEvents.setSocketRoom(socket, safeClientId, safeName, cleanId);
  });

  socket.on('room:rejoin', (payload = {}) => {
    const cleanId = (payload.roomId || '').trim().toUpperCase();
    if (!cleanId) return;

    const access = checkSocketAccess(socket, payload);
    if (!access.ok) {
      socket.emit('room:error', { message: access.message });
      return;
    }
    const verifiedUser = access.user;
    if (!verifiedUser) {
      socket.emit('room:error', {
        message: 'Log in required for online matches.',
      });
      return;
    }
    if (recordDeviceOnUser(verifiedUser, access.deviceIds)) {
      saveUsers(loadUsers()).catch(() => {});
    }

    const room = rooms.get(cleanId);
    if (!room) {
      socket.emit('room:error', { message: `Room "${cleanId}" has ended.` });
      return;
    }

    const safeClientId = (payload.clientId || '').trim();
    const existing = findPlayerInRoom(room, safeClientId, socket.id);
    const safeName = verifiedUser.username;

    if (existing) {
      clearPlayerDisconnectTimer(existing);
      existing.id = socket.id;
      existing.userId = verifiedUser.id;
      existing.deviceId = access.primaryDeviceId || existing.deviceId;
      existing.connected = true;
      if (safeName) existing.name = safeName;
      if (verifiedUser) existing.isAuthenticated = true;

      if (
        room.status === 'playing' &&
        typeof payload.roundId === 'number' &&
        payload.roundId === room.roundId
      ) {
        const clientAttempts = (payload.correctCount || 0) + (payload.wrongCount || 0);
        const serverAttempts = existing.correctCount + existing.wrongCount;
        if (clientAttempts > serverAttempts) {
          if (typeof payload.score === 'number') existing.score = payload.score;
          if (typeof payload.correctCount === 'number') existing.correctCount = payload.correctCount;
          if (typeof payload.wrongCount === 'number') existing.wrongCount = payload.wrongCount;
          if (typeof payload.streak === 'number') existing.streak = payload.streak;
        }
      }
    } else if (safeName && safeClientId) {
      room.players.push({
        id: socket.id,
        clientId: safeClientId,
        userId: verifiedUser.id,
        deviceId: access.primaryDeviceId,
        name: safeName,
        isAuthenticated: Boolean(verifiedUser),
        score: 0,
        correctCount: 0,
        wrongCount: 0,
        streak: 0,
        isHost: room.players.length === 0,
        connected: true,
        disconnectTimer: null,
      });
    } else {
      return;
    }

    if (room.status === 'playing' && room.endsAt !== null && Date.now() >= room.endsAt) {
      socket.join(cleanId);
      finishRoomMatch(room);
      return;
    }

    socket.join(cleanId);
    io.to(cleanId).emit('room:state', serializeRoom(room));
    specialEvents.setSocketRoom(socket, safeClientId || socket.id, safeName, cleanId);
    if (room.status === 'playing' && safeClientId && room.adminEffects.has(safeClientId)) {
      socket.emit('room:admin-effect', room.adminEffects.get(safeClientId));
    }
  });

  socket.on('room:update-settings', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) return;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room || !payload.settings) return;

    const player = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!player) return;

    clearPlayerDisconnectTimer(player);
    player.id = socket.id;
    player.connected = true;
    socket.join(cleanId);

    room.settings = {
      ...room.settings,
      ...payload.settings,
      operations:
        Array.isArray(payload.settings.operations) && payload.settings.operations.length > 0
          ? payload.settings.operations
          : room.settings.operations,
    };
    io.to(cleanId).emit('room:state', serializeRoom(room));
  });

  socket.on('room:start', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) return;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const starter = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!starter) return;

    clearPlayerDisconnectTimer(starter);
    starter.id = socket.id;
    starter.connected = true;
    socket.join(cleanId);

    if (room.endTimeout) {
      clearTimeout(room.endTimeout);
      room.endTimeout = null;
    }

    room.adminEffects.clear();
    room.roundId += 1;
    room.players = room.players.map((p) => ({
      ...p,
      score: 0,
      correctCount: 0,
      wrongCount: 0,
      streak: 0,
    }));
    room.status = 'playing';
    room.endedAt = null;
    const durationMs = Math.max(15, Math.min(300, room.settings.durationSec || 60)) * 1000;
    room.endsAt = Date.now() + durationMs;

    const startedRoundId = room.roundId;
    room.endTimeout = setTimeout(() => {
      const activeRoom = rooms.get(cleanId);
      if (!activeRoom || activeRoom.status !== 'playing' || activeRoom.roundId !== startedRoundId) {
        return;
      }
      finishRoomMatch(activeRoom);
    }, durationMs + 50);

    io.to(cleanId).emit('room:state', serializeRoom(room));
    io.to(cleanId).emit('room:admin-effect', {
      targetClientId: 'ALL',
      lagMs: 0,
      frozen: false,
      stopped: false,
      forcedPreset: null,
      customQuestion: null,
      seq: ++room.effectSeq,
    });
  });

  socket.on('room:score', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) return;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const withinEndGrace =
      room.status === 'gameover' &&
      typeof payload.roundId === 'number' &&
      payload.roundId === room.roundId &&
      room.endedAt !== null &&
      Date.now() - room.endedAt < 1500;

    if (room.status !== 'playing' && !withinEndGrace) return;
    if (typeof payload.roundId === 'number' && payload.roundId !== room.roundId) return;

    const player = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!player) return;

    clearPlayerDisconnectTimer(player);
    player.id = socket.id;
    player.connected = true;
    socket.join(cleanId);

    if (typeof payload.score === 'number') player.score = payload.score;
    if (typeof payload.correctCount === 'number') player.correctCount = payload.correctCount;
    if (typeof payload.wrongCount === 'number') player.wrongCount = payload.wrongCount;
    if (typeof payload.streak === 'number') player.streak = payload.streak;

    io.to(cleanId).emit('room:state', serializeRoom(room));
  });

  socket.on('room:finish', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) return;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const player = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!player) return;

    clearPlayerDisconnectTimer(player);
    player.id = socket.id;
    player.connected = true;
    socket.join(cleanId);

    if (room.status !== 'playing') {
      socket.emit('room:state', serializeRoom(room));
      return;
    }

    if (typeof payload.roundId === 'number' && payload.roundId !== room.roundId) return;

    const timerExpired = room.endsAt !== null && Date.now() >= room.endsAt - 1000;
    if (payload.force === true || timerExpired) {
      finishRoomMatch(room);
    } else {
      socket.emit('room:state', serializeRoom(room));
    }
  });

  socket.on('room:sync', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) return;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const player = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!player) return;

    clearPlayerDisconnectTimer(player);
    player.id = socket.id;
    player.connected = true;
    socket.join(cleanId);

    if (room.status === 'playing' && room.endsAt !== null && Date.now() >= room.endsAt) {
      finishRoomMatch(room);
      return;
    }

    socket.emit('room:state', serializeRoom(room));
  });

  socket.on('room:admin-effect', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) {
      socket.emit('room:error', { message: access.message });
      return;
    }
    const verifiedUser = access.user;
    if (!verifiedUser || !verifiedUser.isAdmin) {
      socket.emit('room:error', { message: 'Admin access required.' });
      return;
    }

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const actor = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!actor) return;

    const targetId = typeof payload.targetClientId === 'string' ? payload.targetClientId.trim() : 'ALL';
    const lagMs = Number.isFinite(Number(payload.lagMs))
      ? Math.max(0, Math.min(10000, Math.round(Number(payload.lagMs))))
      : 0;
    const frozen = Boolean(payload.frozen);
    const stopped = Boolean(payload.stopped);
    const forcedPreset =
      typeof payload.forcedPreset === 'string' && VALID_HARD_PRESETS.has(payload.forcedPreset)
        ? payload.forcedPreset
        : null;

    let customQuestion = null;
    if (
      payload.customQuestion &&
      typeof payload.customQuestion.expression === 'string' &&
      payload.customQuestion.expression.trim().length > 0 &&
      Number.isFinite(Number(payload.customQuestion.answer))
    ) {
      customQuestion = {
        expression: payload.customQuestion.expression.trim().slice(0, 280),
        answer: Number(payload.customQuestion.answer),
        unit:
          typeof payload.customQuestion.unit === 'string' && payload.customQuestion.unit.trim()
            ? payload.customQuestion.unit.trim().slice(0, 40)
            : undefined,
      };
    }

    const targets = room.players.filter((p) => {
      if (p.clientId === actor.clientId || p.id === socket.id) return false;
      if (targetId === 'ALL') return true;
      return p.clientId === targetId;
    });

    for (const target of targets) {
      const effect = {
        targetClientId: target.clientId,
        lagMs,
        frozen,
        stopped,
        forcedPreset,
        customQuestion,
        seq: ++room.effectSeq,
      };
      room.adminEffects.set(target.clientId, effect);
      io.to(target.id).emit('room:admin-effect', effect);
    }
  });

  socket.on('room:admin-player-action', async (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) {
      socket.emit('room:error', { message: access.message });
      return;
    }
    const verifiedUser = access.user;
    if (!verifiedUser || !verifiedUser.isAdmin) {
      socket.emit('room:error', { message: 'Admin access required.' });
      return;
    }

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const targetId = typeof payload.targetClientId === 'string' ? payload.targetClientId.trim() : '';
    if (!targetId) return;

    const targetIdx = room.players.findIndex((p) => p.clientId === targetId);
    if (targetIdx === -1) return;
    const target = room.players[targetIdx];

    if (payload.action === 'kick') {
      clearPlayerDisconnectTimer(target);
      room.players.splice(targetIdx, 1);
      room.adminEffects.delete(target.clientId);
      io.to(target.id).emit('room:kicked', {
        message: 'You were removed from the room by an admin.',
      });
      const kickedSocket = io.sockets.sockets.get(target.id);
      if (kickedSocket) {
        specialEvents.setSocketRoom(kickedSocket, target.clientId, target.name, null);
      }
      if (room.players.length === 0) {
        if (room.endTimeout) clearTimeout(room.endTimeout);
        rooms.delete(cleanId);
        specialEvents.clearRoomEvent(cleanId);
      } else {
        if (!room.players.some((p) => p.isHost)) {
          const nextHost = room.players.find((p) => p.connected) || room.players[0];
          if (nextHost) nextHost.isHost = true;
        }
        io.to(cleanId).emit('room:state', serializeRoom(room));
      }
      return;
    }

    if (payload.action === 'ban-account') {
      const users = loadUsers();
      const targetAccount =
        (target.userId && users.find((u) => u.id === target.userId)) ||
        users.find((u) => u.usernameLower === target.name.trim().toLowerCase());
      if (!targetAccount) {
        socket.emit('room:error', { message: 'Could not locate an account for that player.' });
        return;
      }
      if (targetAccount.id === verifiedUser.id) {
        socket.emit('room:error', { message: 'You cannot ban your own account.' });
        return;
      }
      const cleanReason =
        typeof payload.reason === 'string' && payload.reason.trim()
          ? payload.reason.trim().slice(0, 160)
          : 'Banned during live match by admin';
      targetAccount.banned = true;
      targetAccount.bannedAt = Date.now();
      targetAccount.banReason = cleanReason;
      await saveUsers(users);
      await revokeAllSessionsForUser(targetAccount.id);
      purgeBannedAccountFromRooms(
        targetAccount.id,
        formatAccountBanMessage(targetAccount),
        cleanReason
      );
      return;
    }

    if (payload.action === 'ban-device') {
      const targetUser = target.userId ? findUserById(target.userId) : undefined;
      const metaForTarget = socketDeviceMeta.get(target.id);
      const targetDeviceId =
        target.deviceId ||
        (metaForTarget && metaForTarget.primaryDeviceId) ||
        (targetUser && targetUser.lastDeviceId);
      if (!targetDeviceId) {
        socket.emit('room:error', {
          message: 'No device ID is available for that player yet.',
        });
        return;
      }
      if (access.deviceIds.includes(targetDeviceId)) {
        socket.emit('room:error', {
          message: 'You cannot ban the device you are currently using.',
        });
        return;
      }
      const cleanReason =
        typeof payload.reason === 'string' && payload.reason.trim()
          ? payload.reason.trim().slice(0, 160)
          : 'Banned during live match by admin';
      const record = {
        deviceId: targetDeviceId,
        bannedAt: Date.now(),
        reason: cleanReason,
        bannedBy: verifiedUser.username,
        lastUsername: target.name,
      };
      const currentBans = loadBannedDevices();
      await saveBannedDevices([
        record,
        ...currentBans.filter((b) => b.deviceId !== targetDeviceId),
      ]);
      purgeBannedDeviceFromRooms(
        targetDeviceId,
        formatDeviceBanMessage(record),
        cleanReason
      );
      return;
    }

    if (payload.action === 'update-score') {
      if (Number.isFinite(Number(payload.score))) {
        target.score = Math.max(-1000000, Math.min(1000000, Math.round(Number(payload.score))));
      }
      if (Number.isFinite(Number(payload.correctCount))) {
        target.correctCount = Math.max(0, Math.min(1000000, Math.round(Number(payload.correctCount))));
      }
      if (Number.isFinite(Number(payload.wrongCount))) {
        target.wrongCount = Math.max(0, Math.min(1000000, Math.round(Number(payload.wrongCount))));
      }
      if (Number.isFinite(Number(payload.streak))) {
        target.streak = Math.max(0, Math.min(1000000, Math.round(Number(payload.streak))));
      }
      io.to(target.id).emit('room:admin-score-sync', {
        score: target.score,
        correctCount: target.correctCount,
        wrongCount: target.wrongCount,
        streak: target.streak,
      });
      io.to(cleanId).emit('room:state', serializeRoom(room));
    }
  });

  socket.on('room:return-lobby', (payload = {}) => {
    const access = checkSocketAccess(socket, payload);
    if (!access.ok) return;

    const cleanId = (payload.roomId || '').trim().toUpperCase();
    const room = rooms.get(cleanId);
    if (!room) return;

    const player = findPlayerInRoom(room, payload.clientId, socket.id);
    if (!player) return;

    clearPlayerDisconnectTimer(player);
    player.id = socket.id;
    player.connected = true;
    socket.join(cleanId);

    if (room.endTimeout) {
      clearTimeout(room.endTimeout);
      room.endTimeout = null;
    }
    room.adminEffects.clear();
    room.status = 'waiting';
    room.endsAt = null;
    room.endedAt = null;
    io.to(cleanId).emit('room:state', serializeRoom(room));
    io.to(cleanId).emit('room:admin-effect', {
      targetClientId: 'ALL',
      lagMs: 0,
      frozen: false,
      stopped: false,
      forcedPreset: null,
      customQuestion: null,
      seq: ++room.effectSeq,
    });
  });

  socket.on('room:leave', (payload = {}) => {
    for (const roomId of socket.rooms) {
      if (roomId !== socket.id) {
        socket.leave(roomId);
      }
    }
    removePlayerImmediately(socket.id, payload && payload.clientId);
    specialEvents.setSocketRoom(socket, (payload && payload.clientId) || '', '', null);
  });

  socket.on('disconnect', () => {
    socketDeviceMeta.delete(socket.id);
    handleSocketDisconnect(socket.id);
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`BlitzMath Bee server running on port ${PORT}`);
});
