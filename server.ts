import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';

const require = createRequire(import.meta.url);
const { createSpecialEventManager } = require('./serverEvents.cjs');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomSettings {
  level: number;
  preset: string;
  operations: string[];
  minNumber: number;
  maxNumber: number;
  allowNegatives: boolean;
  durationSec: number;
}

interface RoomPlayer {
  id: string;
  clientId: string;
  userId?: string;
  deviceId?: string;
  name: string;
  isAuthenticated?: boolean;
  score: number;
  correctCount: number;
  wrongCount: number;
  streak: number;
  isHost: boolean;
  connected: boolean;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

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

interface TopicStatsRecord {
  correct: number;
  wrong: number;
  skipped: number;
  totalTimeMs: number;
}

interface MatchSummaryRecord {
  id: string;
  mode: 'solo' | 'multiplayer' | 'personal';
  playedAt: number;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  level: number;
  durationSec: number;
  operations: string[];
}

interface UserStatsRecord {
  totalCorrect: number;
  totalWrong: number;
  totalSkipped: number;
  totalTimeMs: number;
  matchesPlayed: number;
  soloMatches: number;
  multiplayerMatches: number;
  bestScore: number;
  bestStreak: number;
  topics: Record<string, TopicStatsRecord>;
  recentMatches: MatchSummaryRecord[];
  recordedMatchKeys: string[];
}

interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  isAdmin?: boolean;
  banned?: boolean;
  bannedAt?: number;
  banReason?: string;
  lastDeviceId?: string;
  knownDevices?: string[];
  createdAt: number;
  stats: UserStatsRecord;
}

interface BannedDeviceRecord {
  deviceId: string;
  bannedAt: number;
  reason?: string;
  bannedBy?: string;
  lastUsername?: string;
}

interface SessionRecord {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface AdminConfigRecord {
  adminUsernameLower: string;
  codeHash: string;
  claimedAt: number;
  claimedByUserId: string;
}

const SESSION_COOKIE_NAME = 'blitzmath_session';
const DEVICE_COOKIE_NAME = 'blitzmath_device';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const BANS_FILE = path.join(DATA_DIR, 'bans.json');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEVICE_TTL_MS = 365 * 24 * 60 * 60 * 1000;

let usersCache: StoredUser[] | null = null;
let sessionsCache: SessionRecord[] | null = null;
let adminConfigCache: AdminConfigRecord | null | undefined = undefined;
let bannedDevicesCache: BannedDeviceRecord[] | null = null;
let usersWriteQueue: Promise<void> = Promise.resolve();
let sessionsWriteQueue: Promise<void> = Promise.resolve();
let adminWriteQueue: Promise<void> = Promise.resolve();
let bansWriteQueue: Promise<void> = Promise.resolve();

function createEmptyStats(): UserStatsRecord {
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

function loadUsers(): StoredUser[] {
  if (usersCache !== null) return usersCache;
  try {
    if (!fs.existsSync(USERS_FILE)) {
      usersCache = [];
      return usersCache;
    }
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.users)) {
      usersCache = parsed.users as StoredUser[];
      return usersCache;
    }
  } catch (err) {
    console.error('Failed to read users store:', err);
  }
  usersCache = [];
  return usersCache;
}

function saveUsers(users: StoredUser[]): Promise<void> {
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

function loadSessions(): SessionRecord[] {
  if (sessionsCache !== null) return sessionsCache;
  try {
    if (!fs.existsSync(SESSIONS_FILE)) {
      sessionsCache = [];
      return sessionsCache;
    }
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.sessions)) {
      const now = Date.now();
      sessionsCache = (parsed.sessions as SessionRecord[]).filter(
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

function saveSessions(sessions: SessionRecord[]): Promise<void> {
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

function loadBannedDevices(): BannedDeviceRecord[] {
  if (bannedDevicesCache !== null) return bannedDevicesCache;
  try {
    if (!fs.existsSync(BANS_FILE)) {
      bannedDevicesCache = [];
      return bannedDevicesCache;
    }
    const raw = fs.readFileSync(BANS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.devices)) {
      bannedDevicesCache = (parsed.devices as BannedDeviceRecord[]).filter(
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

function saveBannedDevices(devices: BannedDeviceRecord[]): Promise<void> {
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

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function createSessionForUser(user: StoredUser): Promise<string> {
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

async function revokeSessionToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  const current = loadSessions();
  const filtered = current.filter((s) => s.tokenHash !== tokenHash);
  if (filtered.length !== current.length) {
    await saveSessions(filtered);
  }
}

async function revokeAllSessionsForUser(userId: string): Promise<number> {
  const current = loadSessions();
  const filtered = current.filter((s) => s.userId !== userId);
  const removed = current.length - filtered.length;
  if (removed > 0) {
    await saveSessions(filtered);
  }
  return removed;
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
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

function loadAdminConfig(): AdminConfigRecord | null {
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

function saveAdminConfig(config: AdminConfigRecord): Promise<void> {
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

function cleanEnvValue(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  let val = raw.trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function getEnvAdminCode(): string {
  return cleanEnvValue(process.env.ADMIN_ACCESS_CODE);
}

function isEnvAdminConfigured(): boolean {
  return getEnvAdminCode().length > 0;
}

function isAdminSetupRequired(): boolean {
  const stored = loadAdminConfig();
  return !(isEnvAdminConfigured() || Boolean(stored?.codeHash));
}

async function verifyAdminCode(submittedCode: string): Promise<boolean> {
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

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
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

function findUserById(userId: string): StoredUser | undefined {
  return loadUsers().find((u) => u.id === userId);
}

function findUserByToken(token: string | undefined): StoredUser | undefined {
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

function extractBearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader || typeof authHeader !== 'string') return undefined;
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim();
}

function extractRequestToken(req: express.Request): string | undefined {
  const bearer = extractBearerToken(req.headers.authorization);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME];
}

function sanitizeDeviceId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 80) return undefined;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return undefined;
  return trimmed;
}

function extractRequestDeviceIds(req: express.Request): {
  cookieDeviceId?: string;
  headerDeviceId?: string;
  allDeviceIds: string[];
  primaryDeviceId?: string;
} {
  const cookies = parseCookies(req.headers.cookie);
  const cookieDeviceId = sanitizeDeviceId(cookies[DEVICE_COOKIE_NAME]);
  const headerDeviceId = sanitizeDeviceId(req.headers['x-device-id']);
  const bodyDeviceId = sanitizeDeviceId((req.body as Record<string, unknown> | undefined)?.deviceId);
  const set = new Set<string>();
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

function findBannedDevice(deviceIds: string[]): BannedDeviceRecord | undefined {
  if (deviceIds.length === 0) return undefined;
  const bans = loadBannedDevices();
  return bans.find((b) => deviceIds.includes(b.deviceId));
}

function ensureDeviceCookie(req: express.Request, res: express.Response, preferredId?: string): string {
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

function recordDeviceOnUser(user: StoredUser, deviceIds: string[]): boolean {
  if (deviceIds.length === 0) return false;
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

function getCookieOptions(req: express.Request) {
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
      sameSite: 'none' as const,
      partitioned: true,
      path: '/',
      maxAge: SESSION_TTL_MS,
    };
  }
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

function isTrustedCookieMutation(req: express.Request): boolean {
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

function serializePublicUser(user: StoredUser) {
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

function serializeAdminUser(user: StoredUser) {
  return {
    ...serializePublicUser(user),
    lastDeviceId: user.lastDeviceId,
    knownDevices: Array.isArray(user.knownDevices) ? user.knownDevices : [],
  };
}

function validateUsername(raw: unknown): { ok: true; username: string } | { ok: false; message: string } {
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

function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Password is required.' };
  }
  if (raw.length < 6 || raw.length > 128) {
    return { ok: false, message: 'Password must be between 6 and 128 characters.' };
  }
  return { ok: true, password: raw };
}

interface AdminOpponentEffectRecord {
  targetClientId: string;
  lagMs: number;
  frozen: boolean;
  stopped: boolean;
  forcedPreset: string | null;
  customQuestion?: { expression: string; answer: number; unit?: string } | null;
  seq: number;
}

const VALID_HARD_PRESETS = new Set([
  'transcendent_percent',
  'insane_algebra',
  'mega_multiply',
  'transcendent_powers',
  'custom',
]);

interface RoomRecord {
  roomId: string;
  roundId: number;
  status: 'waiting' | 'playing' | 'gameover';
  players: RoomPlayer[];
  settings: RoomSettings;
  endsAt: number | null;
  endedAt: number | null;
  endTimeout: ReturnType<typeof setTimeout> | null;
  adminEffects: Map<string, AdminOpponentEffectRecord>;
  effectSeq: number;
}

const DEFAULT_SETTINGS: RoomSettings = {
  level: 4,
  preset: 'medium',
  operations: ['add', 'subtract', 'multiply', 'divide'],
  minNumber: 4,
  maxNumber: 60,
  allowNegatives: false,
  durationSec: 60,
};

const DISCONNECT_GRACE_MS = 45_000;
const rooms = new Map<string, RoomRecord>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function clearPlayerDisconnectTimer(player: RoomPlayer) {
  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
  }
}

function serializeRoom(room: RoomRecord) {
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

function findPlayerInRoom(
  room: RoomRecord,
  clientId: string | undefined,
  socketId: string
): RoomPlayer | undefined {
  if (clientId) {
    const byClient = room.players.find((p) => p.clientId === clientId);
    if (byClient) return byClient;
  }
  return room.players.find((p) => p.id === socketId);
}

function finishRoomMatch(room: RoomRecord, io: Server) {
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

function removePlayerImmediately(
  io: Server,
  socketId: string,
  clientId?: string,
  excludeRoomId?: string
) {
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
          const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
          nextHost.isHost = true;
        }
        io.to(roomId).emit('room:state', serializeRoom(room));
      }
    }
  }
}

let onRoomCleaned: (roomId: string) => void = () => {};

function handleSocketDisconnect(socketId: string, io: Server) {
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

      // Keep disconnected players on active/completed scoreboards unless everyone left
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
          const nextHost = currentRoom.players.find((p) => p.connected) ?? currentRoom.players[0];
          if (nextHost) nextHost.isHost = true;
        }
        io.to(roomId).emit('room:state', serializeRoom(currentRoom));
      }
    }, DISCONNECT_GRACE_MS);

    io.to(roomId).emit('room:state', serializeRoom(room));
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 10000,
  });

  app.use(express.json({ limit: '64kb' }));

  async function resolveAuthAdminElevation(
    submittedRaw: unknown,
    actingUserId: string,
    actingUsernameLower: string
  ): Promise<{ ok: true; isAdmin: boolean } | { ok: false; status: number; message: string }> {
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

  function applyAdminStatsPatch(
    target: StoredUser,
    bodyStats: Record<string, unknown>
  ): { ok: true; updatedAny: boolean } | { ok: false; message: string } {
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
    ] as const;

    let updatedAny = false;
    for (const field of editableFields) {
      if (bodyStats[field] === undefined) continue;
      const rawNum = Number(bodyStats[field]);
      if (!Number.isFinite(rawNum)) {
        return { ok: false, message: `Invalid value for ${field}.` };
      }
      const maxCap = field === 'totalTimeMs' ? 100_000_000_000 : 1_000_000_000;
      target.stats[field] = Math.max(0, Math.min(maxCap, Math.round(rawNum)));
      updatedAny = true;
    }

    if (bodyStats.topics && typeof bodyStats.topics === 'object') {
      const nextTopics: Record<string, TopicStatsRecord> = { ...target.stats.topics };
      for (const [op, rawTopic] of Object.entries(bodyStats.topics as Record<string, unknown>)) {
        if (!VALID_OPERATIONS.has(op) || !rawTopic || typeof rawTopic !== 'object') continue;
        const rec = rawTopic as Record<string, unknown>;
        const clampInt = (val: unknown, max = 1_000_000_000) => {
          const num = Number(val);
          return Number.isFinite(num) ? Math.max(0, Math.min(max, Math.round(num))) : 0;
        };
        nextTopics[op] = {
          correct: clampInt(rec.correct),
          wrong: clampInt(rec.wrong),
          skipped: clampInt(rec.skipped),
          totalTimeMs: clampInt(rec.totalTimeMs, 100_000_000_000),
        };
        updatedAny = true;
      }
      target.stats.topics = nextTopics;
    }

    if (Array.isArray(bodyStats.recentMatches)) {
      const sanitizedMatches: MatchSummaryRecord[] = [];
      for (const item of bodyStats.recentMatches.slice(0, 20)) {
        if (!item || typeof item !== 'object') continue;
        const m = item as Record<string, unknown>;
        const mode = m.mode === 'multiplayer' || m.mode === 'personal' ? m.mode : 'solo';
        const clampMatchInt = (val: unknown, min = 0, max = 1_000_000_000) => {
          const num = Number(val);
          return Number.isFinite(num) ? Math.max(min, Math.min(max, Math.round(num))) : min;
        };
        const ops = Array.isArray(m.operations)
          ? m.operations.filter((op): op is string => typeof op === 'string' && VALID_OPERATIONS.has(op))
          : ['add'];
        sanitizedMatches.push({
          id:
            typeof m.id === 'string' && m.id.trim()
              ? m.id.trim().slice(0, 80)
              : `admin-${Date.now()}-${sanitizedMatches.length}`,
          mode,
          playedAt: clampMatchInt(m.playedAt ?? Date.now(), 0, 9_999_999_999_999),
          score: clampMatchInt(m.score, -1_000_000_000, 1_000_000_000),
          correct: clampMatchInt(m.correct),
          wrong: clampMatchInt(m.wrong),
          skipped: clampMatchInt(m.skipped),
          level: clampMatchInt(m.level ?? 4, 1, 20),
          durationSec: clampMatchInt(m.durationSec ?? 60, 15, 300),
          operations: ops.length > 0 ? ops : ['add'],
        });
      }
      target.stats.recentMatches = sanitizedMatches;
      updatedAny = true;
    }

    return { ok: true, updatedAny };
  }

  function formatDeviceBanMessage(ban: BannedDeviceRecord): string {
    return ban.reason
      ? `This device has been banned by an admin (${ban.reason}).`
      : 'This device has been banned by an admin.';
  }

  function formatAccountBanMessage(user: StoredUser): string {
    return user.banReason
      ? `This account has been banned by an admin (${user.banReason}).`
      : 'This account has been banned by an admin.';
  }

  function buildDeviceErrorPayload(ban: BannedDeviceRecord, deviceId?: string) {
    return {
      message: formatDeviceBanMessage(ban),
      deviceBanned: true,
      deviceId: deviceId || ban.deviceId,
      reason: ban.reason || null,
      bannedAt: ban.bannedAt,
    };
  }

  function buildAccountBanErrorPayload(user: StoredUser, extra?: Record<string, unknown>) {
    return {
      message: formatAccountBanMessage(user),
      accountBanned: true,
      reason: user.banReason || null,
      bannedAt: user.bannedAt || null,
      ...extra,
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
      reason: deviceBan?.reason ?? null,
      bannedAt: deviceBan?.bannedAt ?? null,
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

      const userCheck = validateUsername(req.body?.username);
      if (!userCheck.ok) {
        return res.status(400).json({ message: userCheck.message });
      }
      const passCheck = validatePassword(req.body?.password);
      if (!passCheck.ok) {
        return res.status(400).json({ message: passCheck.message });
      }

      const users = loadUsers();
      const lower = userCheck.username.toLowerCase();
      if (users.some((u) => u.usernameLower === lower)) {
        return res.status(409).json({ message: 'That username is already taken.' });
      }

      const newUserId = crypto.randomUUID();
      const adminCheck = await resolveAuthAdminElevation(req.body?.adminCode, newUserId, lower);
      if (!adminCheck.ok) {
        return res.status(adminCheck.status).json({ message: adminCheck.message });
      }

      const passwordHash = await hashPassword(passCheck.password);
      const orderedDevices = Array.from(
        new Set([primaryDeviceId, ensuredDeviceId, ...allDeviceIds].filter((d): d is string => Boolean(d)))
      );
      const newUser: StoredUser = {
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

      const usernameRaw = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const passwordRaw = typeof req.body?.password === 'string' ? req.body.password : '';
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
        req.body?.adminCode,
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
        new Set([primaryDeviceId, ensuredDeviceId, ...allDeviceIds].filter((d): d is string => Boolean(d)))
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
      new Set([primaryDeviceId, ensuredDeviceId, ...allDeviceIds].filter((d): d is string => Boolean(d)))
    );
    if (recordDeviceOnUser(user, orderedDevices)) {
      await saveUsers(loadUsers());
    }

    const cookieActive = Boolean(cookieToken && findUserByToken(cookieToken)?.id === user.id);
    if (cookieActive) {
      res.cookie(SESSION_COOKIE_NAME, cookieToken!, getCookieOptions(req));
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

  function verifyHttpDeviceAndUser(req: express.Request, res: express.Response): {
    ok: true;
    user: StoredUser;
    deviceIds: string[];
  } | {
    ok: false;
  } {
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
      const codeRaw = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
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
      const codeRaw = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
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

      const userCheck = validateUsername(req.body?.username);
      if (!userCheck.ok) {
        return res.status(400).json({ message: userCheck.message });
      }
      const passCheck = validatePassword(req.body?.password);
      if (!passCheck.ok) {
        return res.status(400).json({ message: passCheck.message });
      }

      const users = loadUsers();
      const lower = userCheck.username.toLowerCase();
      if (users.some((u) => u.usernameLower === lower)) {
        return res.status(409).json({ message: 'That username is already taken.' });
      }

      const passwordHash = await hashPassword(passCheck.password);
      const created: StoredUser = {
        id: crypto.randomUUID(),
        username: userCheck.username,
        usernameLower: lower,
        passwordHash,
        isAdmin: Boolean(req.body?.isAdmin),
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

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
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

      const statsTarget =
        body.stats && typeof body.stats === 'object' ? (body.stats as Record<string, unknown>) : body;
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

      const shouldBan = req.body?.banned !== false;
      const cleanReason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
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

      const cleanDeviceId = sanitizeDeviceId(req.body?.deviceId);
      if (!cleanDeviceId) {
        return res.status(400).json({
          message: 'Enter a valid device ID (8–80 letters, numbers, _ or -).',
        });
      }

      const shouldBan = req.body?.banned !== false;
      if (shouldBan && check.deviceIds.includes(cleanDeviceId)) {
        return res.status(400).json({
          message: 'You cannot ban the device you are currently using.',
        });
      }

      const cleanReason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 160)
          : undefined;
      const lastUsername =
        typeof req.body?.lastUsername === 'string' && req.body.lastUsername.trim()
          ? req.body.lastUsername.trim().slice(0, 24)
          : undefined;

      const currentBans = loadBannedDevices();
      if (shouldBan) {
        const record: BannedDeviceRecord = {
          deviceId: cleanDeviceId,
          bannedAt: Date.now(),
          reason: cleanReason,
          bannedBy: caller.username,
          lastUsername:
            lastUsername ||
            currentBans.find((b) => b.deviceId === cleanDeviceId)?.lastUsername ||
            loadUsers().find((u) => u.lastDeviceId === cleanDeviceId || u.knownDevices?.includes(cleanDeviceId))
              ?.username,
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
        typeof req.body?.matchKey === 'string' ? req.body.matchKey.trim().slice(0, 80) : '';
      if (!matchKey) {
        return res.status(400).json({ message: 'Missing match identifier.' });
      }

      if (user.stats.recordedMatchKeys.includes(matchKey)) {
        return res.json({ user: serializePublicUser(user) });
      }

      const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 500) : [];
      if (rawItems.length === 0) {
        return res.json({ user: serializePublicUser(user) });
      }

      const mode =
        req.body?.mode === 'multiplayer' || req.body?.mode === 'personal' ? req.body.mode : 'solo';
      const score = Number.isFinite(Number(req.body?.score)) ? Math.round(Number(req.body.score)) : 0;
      const maxStreak = Number.isFinite(Number(req.body?.maxStreak))
        ? Math.max(0, Math.round(Number(req.body.maxStreak)))
        : 0;
      const level = Number.isFinite(Number(req.body?.level))
        ? Math.max(1, Math.min(20, Math.round(Number(req.body.level))))
        : 4;
      const durationSec = Number.isFinite(Number(req.body?.durationSec))
        ? Math.max(15, Math.min(300, Math.round(Number(req.body.durationSec))))
        : 60;

      let matchCorrect = 0;
      let matchWrong = 0;
      let matchSkipped = 0;
      let matchTimeMs = 0;
      const touchedOps = new Set<string>();

      for (const item of rawItems) {
        const op = typeof item?.operation === 'string' ? item.operation : '';
        const status = item?.status;
        if (!VALID_OPERATIONS.has(op)) continue;
        if (status !== 'correct' && status !== 'wrong' && status !== 'skipped') continue;

        const timeMs = Number.isFinite(Number(item?.timeMs))
          ? Math.max(100, Math.min(300_000, Math.round(Number(item.timeMs))))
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

  const socketDeviceMeta = new Map<
    string,
    { deviceIds: string[]; primaryDeviceId?: string; userId?: string }
  >();

  function resolveSocketDevices(
    socket: { handshake: { auth?: Record<string, unknown>; headers: Record<string, string | string[] | undefined> }; id: string },
    payloadDeviceId?: unknown
  ): { deviceIds: string[]; primaryDeviceId?: string } {
    const prev = socketDeviceMeta.get(socket.id);
    const fromPayload = sanitizeDeviceId(payloadDeviceId);
    const fromAuth = sanitizeDeviceId(socket.handshake?.auth?.deviceId);
    const rawHeader = socket.handshake?.headers?.['x-device-id'];
    const fromHeader = sanitizeDeviceId(Array.isArray(rawHeader) ? rawHeader[0] : rawHeader);
    const cookieHeader = socket.handshake?.headers?.cookie;
    const cookies = parseCookies(Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader);
    const fromCookie = sanitizeDeviceId(cookies[DEVICE_COOKIE_NAME]);

    const set = new Set<string>(prev?.deviceIds || []);
    if (fromPayload) set.add(fromPayload);
    if (fromAuth) set.add(fromAuth);
    if (fromHeader) set.add(fromHeader);
    if (fromCookie) set.add(fromCookie);

    const deviceIds = Array.from(set);
    const primaryDeviceId = fromPayload || fromAuth || fromHeader || fromCookie || prev?.primaryDeviceId;
    socketDeviceMeta.set(socket.id, {
      deviceIds,
      primaryDeviceId,
      userId: prev?.userId,
    });
    return { deviceIds, primaryDeviceId };
  }

  function resolveRawSocketUser(
    socket: { handshake: { headers: { cookie?: string } } },
    payloadToken?: string
  ) {
    if (payloadToken) {
      const byPayload = findUserByToken(payloadToken);
      if (byPayload) return byPayload;
    }
    const cookies = parseCookies(socket.handshake?.headers?.cookie);
    return findUserByToken(cookies[SESSION_COOKIE_NAME]);
  }

  function resolveSocketUser(
    socket: { handshake: { headers: { cookie?: string } } },
    payloadToken?: string
  ) {
    const user = resolveRawSocketUser(socket, payloadToken);
    if (!user || user.banned) return undefined;
    return user;
  }

  function checkSocketAccess(
    socket: {
      id: string;
      handshake: { auth?: Record<string, unknown>; headers: Record<string, string | string[] | undefined> & { cookie?: string } };
      emit: (ev: string, data: unknown) => void;
    },
    payload?: { authToken?: string; deviceId?: string }
  ):
    | {
        ok: true;
        user: StoredUser | undefined;
        deviceIds: string[];
        primaryDeviceId?: string;
      }
    | {
        ok: false;
        kind: 'device' | 'account';
        message: string;
      } {
    const { deviceIds, primaryDeviceId } = resolveSocketDevices(socket, payload?.deviceId);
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

    const rawUser = resolveRawSocketUser(socket, payload?.authToken);
    if (rawUser?.banned) {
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
        deviceIds: prev?.deviceIds || deviceIds,
        primaryDeviceId: prev?.primaryDeviceId || primaryDeviceId,
        userId: rawUser.id,
      });
    }

    return { ok: true, user: rawUser, deviceIds, primaryDeviceId };
  }

  function purgeBannedAccountFromRooms(targetUserId: string, message: string, reason?: string) {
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
          const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
          if (nextHost) nextHost.isHost = true;
        }
        io.to(roomId).emit('room:state', serializeRoom(room));
      }
    }
  }

  function purgeBannedDeviceFromRooms(targetDeviceId: string, message: string, reason?: string) {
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
          const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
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
    checkSocketAllowed: (sock: unknown, payload: unknown) => {
      const res = checkSocketAccess(
        sock as Parameters<typeof checkSocketAccess>[0],
        (payload || {}) as { authToken?: string; deviceId?: string }
      );
      if (!res.ok) {
        return { ok: false, message: res.message };
      }
      return { ok: true };
    },
  });
  onRoomCleaned = (roomId: string) => specialEvents.clearRoomEvent(roomId);

  io.on('connection', (socket) => {
    checkSocketAccess(socket);
    specialEvents.registerSocketHandlers(socket);
    socket.on(
      'room:create',
      async (
        payload: {
          playerName?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
          settings?: RoomSettings;
        } = {}
      ) => {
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
        removePlayerImmediately(io, socket.id, safeClientId);

        const roomId = generateRoomCode();
        const settings: RoomSettings = payload.settings
          ? { ...DEFAULT_SETTINGS, ...payload.settings }
          : { ...DEFAULT_SETTINGS };

        const room: RoomRecord = {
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
      }
    );

    socket.on(
      'room:join',
      (
        payload: {
          roomId?: string;
          playerName?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
        } = {}
      ) => {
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
        removePlayerImmediately(io, socket.id, safeClientId, cleanId);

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
      }
    );

    socket.on(
      'room:rejoin',
      (
        payload: {
          roomId?: string;
          clientId?: string;
          playerName?: string;
          authToken?: string;
          deviceId?: string;
          roundId?: number;
          score?: number;
          correctCount?: number;
          wrongCount?: number;
          streak?: number;
        } = {}
      ) => {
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
            const clientAttempts = (payload.correctCount ?? 0) + (payload.wrongCount ?? 0);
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
          finishRoomMatch(room, io);
          return;
        }

        socket.join(cleanId);
        io.to(cleanId).emit('room:state', serializeRoom(room));
        specialEvents.setSocketRoom(socket, safeClientId || socket.id, safeName, cleanId);
        if (room.status === 'playing' && safeClientId && room.adminEffects.has(safeClientId)) {
          socket.emit('room:admin-effect', room.adminEffects.get(safeClientId));
        }
      }
    );

    socket.on(
      'room:update-settings',
      (
        payload: {
          roomId?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
          settings?: Partial<RoomSettings>;
        } = {}
      ) => {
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
      }
    );

    socket.on(
      'room:start',
      (payload: { roomId?: string; clientId?: string; authToken?: string; deviceId?: string } = {}) => {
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
          finishRoomMatch(activeRoom, io);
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
      }
    );

    socket.on(
      'room:score',
      (
        payload: {
          roomId?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
          roundId?: number;
          score?: number;
          correctCount?: number;
          wrongCount?: number;
          streak?: number;
        } = {}
      ) => {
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
      }
    );

    socket.on(
      'room:finish',
      (
        payload: {
          roomId?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
          roundId?: number;
          force?: boolean;
        } = {}
      ) => {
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
          finishRoomMatch(room, io);
        } else {
          socket.emit('room:state', serializeRoom(room));
        }
      }
    );

    socket.on(
      'room:sync',
      (payload: { roomId?: string; clientId?: string; authToken?: string; deviceId?: string } = {}) => {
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
          finishRoomMatch(room, io);
          return;
        }

        socket.emit('room:state', serializeRoom(room));
      }
    );

    socket.on(
      'room:admin-effect',
      (
        payload: {
          roomId?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
          targetClientId?: string;
          lagMs?: number;
          frozen?: boolean;
          stopped?: boolean;
          forcedPreset?: string | null;
          customQuestion?: { expression?: string; answer?: number; unit?: string } | null;
        } = {}
      ) => {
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
          ? Math.max(0, Math.min(10_000, Math.round(Number(payload.lagMs))))
          : 0;
        const frozen = Boolean(payload.frozen);
        const stopped = Boolean(payload.stopped);
        const forcedPreset =
          typeof payload.forcedPreset === 'string' && VALID_HARD_PRESETS.has(payload.forcedPreset)
            ? payload.forcedPreset
            : null;

        let customQuestion: { expression: string; answer: number; unit?: string } | null = null;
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
          const effect: AdminOpponentEffectRecord = {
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
      }
    );

    socket.on(
      'room:admin-player-action',
      async (
        payload: {
          roomId?: string;
          clientId?: string;
          authToken?: string;
          deviceId?: string;
          targetClientId?: string;
          action?: 'update-score' | 'kick' | 'ban-account' | 'ban-device';
          reason?: string;
          score?: number;
          correctCount?: number;
          wrongCount?: number;
          streak?: number;
        } = {}
      ) => {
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
              const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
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
          const targetDeviceId =
            target.deviceId ||
            socketDeviceMeta.get(target.id)?.primaryDeviceId ||
            (target.userId ? findUserById(target.userId)?.lastDeviceId : undefined);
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
          const record: BannedDeviceRecord = {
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
            target.score = Math.max(-1_000_000, Math.min(1_000_000, Math.round(Number(payload.score))));
          }
          if (Number.isFinite(Number(payload.correctCount))) {
            target.correctCount = Math.max(0, Math.min(1_000_000, Math.round(Number(payload.correctCount))));
          }
          if (Number.isFinite(Number(payload.wrongCount))) {
            target.wrongCount = Math.max(0, Math.min(1_000_000, Math.round(Number(payload.wrongCount))));
          }
          if (Number.isFinite(Number(payload.streak))) {
            target.streak = Math.max(0, Math.min(1_000_000, Math.round(Number(payload.streak))));
          }
          io.to(target.id).emit('room:admin-score-sync', {
            score: target.score,
            correctCount: target.correctCount,
            wrongCount: target.wrongCount,
            streak: target.streak,
          });
          io.to(cleanId).emit('room:state', serializeRoom(room));
        }
      }
    );

    socket.on(
      'room:return-lobby',
      (payload: { roomId?: string; clientId?: string; authToken?: string; deviceId?: string } = {}) => {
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
      }
    );

    socket.on('room:leave', (payload: { roomId?: string; clientId?: string } = {}) => {
      for (const roomId of socket.rooms) {
        if (roomId !== socket.id) {
          socket.leave(roomId);
        }
      }
      removePlayerImmediately(io, socket.id, payload?.clientId);
      specialEvents.setSocketRoom(socket, payload?.clientId || '', '', null);
    });

    socket.on('disconnect', () => {
      socketDeviceMeta.delete(socket.id);
      handleSocketDisconnect(socket.id, io);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BlitzMath Bee server running on port ${PORT}`);
  });
}

startServer();
