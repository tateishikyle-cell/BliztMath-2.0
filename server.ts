import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';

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
  createdAt: number;
  stats: UserStatsRecord;
}

interface TokenPayload {
  sub: string;
  username: string;
  iat: number;
  exp: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const TOKEN_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let usersCache: StoredUser[] | null = null;
let writeQueue: Promise<void> = Promise.resolve();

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
  const payload = JSON.stringify({ users }, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${USERS_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpFile, payload, 'utf8');
    await fs.promises.rename(tmpFile, USERS_FILE);
  });
  return writeQueue;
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

function signAuthToken(user: StoredUser): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: user.id,
    username: user.username,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAuthToken(token: string | undefined): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  try {
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function findUserById(userId: string): StoredUser | undefined {
  return loadUsers().find((u) => u.id === userId);
}

function findUserByToken(token: string | undefined): StoredUser | undefined {
  const payload = verifyAuthToken(token);
  if (!payload) return undefined;
  return findUserById(payload.sub);
}

function extractBearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader || typeof authHeader !== 'string') return undefined;
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim();
}

function serializePublicUser(user: StoredUser) {
  const { recordedMatchKeys: _keys, ...publicStats } = user.stats;
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
    stats: publicStats,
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

interface RoomRecord {
  roomId: string;
  roundId: number;
  status: 'waiting' | 'playing' | 'gameover';
  players: RoomPlayer[];
  settings: RoomSettings;
  endsAt: number | null;
  endedAt: number | null;
  endTimeout: ReturnType<typeof setTimeout> | null;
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
    players: room.players.map(({ disconnectTimer: _dt, ...rest }) => rest),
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
    cors: { origin: '*' },
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 10000,
  });

  app.use(express.json({ limit: '64kb' }));

  app.post('/api/auth/register', async (req, res) => {
    try {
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
      const newUser: StoredUser = {
        id: crypto.randomUUID(),
        username: userCheck.username,
        usernameLower: lower,
        passwordHash,
        createdAt: Date.now(),
        stats: createEmptyStats(),
      };

      await saveUsers([...users, newUser]);
      const token = signAuthToken(newUser);
      return res.status(201).json({ token, user: serializePublicUser(newUser) });
    } catch (err) {
      console.error('Register error:', err);
      return res.status(500).json({ message: 'Unable to create account right now.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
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

      const token = signAuthToken(user);
      return res.json({ token, user: serializePublicUser(user) });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ message: 'Unable to sign in right now.' });
    }
  });

  app.get('/api/account/me', (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    const user = findUserByToken(token);
    if (!user) {
      return res.status(401).json({ message: 'Session expired or not signed in.' });
    }
    return res.json({ user: serializePublicUser(user) });
  });

  app.post('/api/account/record-match', async (req, res) => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      const user = findUserByToken(token);
      if (!user) {
        return res.status(401).json({ message: 'Sign in required to save stats.' });
      }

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

  io.on('connection', (socket) => {
    socket.on(
      'room:create',
      (
        payload: {
          playerName?: string;
          clientId?: string;
          authToken?: string;
          settings?: RoomSettings;
        } = {}
      ) => {
        const verifiedUser = findUserByToken(payload.authToken);
        if (!verifiedUser) {
          socket.emit('room:error', {
            message: 'Log in required to create online matches. Guests can practice solo.',
          });
          return;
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
        };

        rooms.set(roomId, room);
        socket.join(roomId);
        socket.emit('room:state', serializeRoom(room));
      }
    );

    socket.on(
      'room:join',
      (payload: { roomId?: string; playerName?: string; clientId?: string; authToken?: string } = {}) => {
        const verifiedUser = findUserByToken(payload.authToken);
        if (!verifiedUser) {
          socket.emit('room:error', {
            message: 'Log in required to join online matches. Guests can practice solo.',
          });
          return;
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
          existing.name = safeName;
          existing.isAuthenticated = true;
          existing.connected = true;
        } else {
          room.players.push({
            id: socket.id,
            clientId: safeClientId,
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
          roundId?: number;
          score?: number;
          correctCount?: number;
          wrongCount?: number;
          streak?: number;
        } = {}
      ) => {
        const cleanId = (payload.roomId || '').trim().toUpperCase();
        if (!cleanId) return;

        const verifiedUser = findUserByToken(payload.authToken);
        if (!verifiedUser) {
          socket.emit('room:error', {
            message: 'Log in required for online matches.',
          });
          return;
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
      }
    );

    socket.on(
      'room:update-settings',
      (payload: { roomId?: string; clientId?: string; settings?: Partial<RoomSettings> } = {}) => {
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

    socket.on('room:start', (payload: { roomId?: string; clientId?: string } = {}) => {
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
    });

    socket.on(
      'room:score',
      (
        payload: {
          roomId?: string;
          clientId?: string;
          roundId?: number;
          score?: number;
          correctCount?: number;
          wrongCount?: number;
          streak?: number;
        } = {}
      ) => {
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
      (payload: { roomId?: string; clientId?: string; roundId?: number; force?: boolean } = {}) => {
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

    socket.on('room:sync', (payload: { roomId?: string; clientId?: string } = {}) => {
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
    });

    socket.on('room:return-lobby', (payload: { roomId?: string; clientId?: string } = {}) => {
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
      room.status = 'waiting';
      room.endsAt = null;
      room.endedAt = null;
      io.to(cleanId).emit('room:state', serializeRoom(room));
    });

    socket.on('room:leave', (payload: { roomId?: string; clientId?: string } = {}) => {
      for (const roomId of socket.rooms) {
        if (roomId !== socket.id) {
          socket.leave(roomId);
        }
      }
      removePlayerImmediately(io, socket.id, payload?.clientId);
    });

    socket.on('disconnect', () => {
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
