import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Home,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Trophy,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AdminCodeGateModal } from './components/AdminCodeGateModal';
import { AdminLiveControls } from './components/AdminLiveControls';
import { AuthModal } from './components/AuthModal';
import { DifficultyAndTopicsPanel } from './components/DifficultyAndTopicsPanel';
import { MatchCountdown } from './components/MatchCountdown';
import { PostMatchReview } from './components/PostMatchReview';
import { QuestionArena } from './components/QuestionArena';
import { StatsAndPracticeView } from './components/StatsAndPracticeView';
import {
  AccountUser,
  AdminCustomQuestionPayload,
  AdminHardQuestionPreset,
  AdminOpponentEffect,
  MathOperation,
  MathQuestion,
  QuestionReviewItem,
  RoomSettings,
  RoomState,
} from './types/game';
import {
  buildRoomSettingsFromLevel,
  generateHardPresetQuestion,
  generateQuestion,
  MAX_DIFFICULTY_LEVEL,
  OPERATION_CATALOG,
} from './utils/mathGenerator';
import { buildPersonalQuestionSet } from './utils/personalPractice';
import { soundFX } from './utils/sound';

type Screen = 'lobby' | 'waiting' | 'playing' | 'gameover' | 'stats';

const INITIAL_ROOM_SETTINGS: RoomSettings = buildRoomSettingsFromLevel(4, {
  durationSec: 60,
});

function getOrCreateClientId(): string {
  try {
    const key = 'blitzmath_client_id';
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `bm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(key, generated);
    return generated;
  } catch {
    return `bm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export default function App() {
  const [clientId] = useState<string>(() => getOrCreateClientId());

  const socketRef = useRef<Socket | null>(null);
  if (!socketRef.current) {
    socketRef.current = io({
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
    });
  }

  const [accountUser, setAccountUser] = useState<AccountUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authRestoring, setAuthRestoring] = useState(true);
  const [cookieBlockedHint, setCookieBlockedHint] = useState(false);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [envCodeConfigured, setEnvCodeConfigured] = useState(false);
  const [adminGateOpen, setAdminGateOpen] = useState(false);
  const [adminGateMode, setAdminGateMode] = useState<'unlock' | 'setup'>('unlock');
  const [opponentEffect, setOpponentEffect] = useState<AdminOpponentEffect | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authModalInitialError, setAuthModalInitialError] = useState<string | null>(null);
  const [isPersonalPractice, setIsPersonalPractice] = useState(false);

  const [isSocketConnected, setIsSocketConnected] = useState<boolean>(
    () => socketRef.current?.connected ?? false
  );
  const [screen, setScreen] = useState<Screen>('lobby');
  const [isSolo, setIsSolo] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [localSettings, setLocalSettings] = useState<RoomSettings>(INITIAL_ROOM_SETTINGS);

  const [myScore, setMyScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  const [question, setQuestion] = useState<MathQuestion>(() =>
    generateQuestion(INITIAL_ROOM_SETTINGS)
  );
  const [questionNumber, setQuestionNumber] = useState(1);
  const [lastResult, setLastResult] = useState<{
    type: 'correct' | 'wrong' | 'skipped';
    message: string;
  } | null>(null);
  const [reviewItems, setReviewItems] = useState<QuestionReviewItem[]>([]);

  const nicknameRef = useRef<HTMLInputElement>(null);
  const questionStartedAtRef = useRef<number>(Date.now());
  const prevStatusRef = useRef<string | null>(null);
  const prevRoundIdRef = useRef<number | null>(null);
  const endsAtRef = useRef<number | null>(null);
  const finishRequestedRoundRef = useRef<number | null>(null);
  const finishFallbackTimerRef = useRef<number | null>(null);

  const authTokenRef = useRef<string | null>(null);
  const authChannelRef = useRef<BroadcastChannel | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const playerNameRef = useRef<string>('');
  const isSoloRef = useRef<boolean>(false);
  const currentRoundIdRef = useRef<number>(0);
  const localSettingsRef = useRef<RoomSettings>(INITIAL_ROOM_SETTINGS);
  const lastRoomStateAtRef = useRef<number>(0);
  const settingsEmitTimerRef = useRef<number | null>(null);
  const personalWeightsRef = useRef<Partial<Record<MathOperation, number>> | undefined>(undefined);
  const matchKeyRef = useRef<string>(`match-${Date.now()}`);
  const recordedMatchKeyRef = useRef<string | null>(null);
  const maxStreakRef = useRef<number>(0);
  const opponentEffectRef = useRef<AdminOpponentEffect | null>(null);
  const lastHandledEffectSeqRef = useRef<number>(0);
  const localScoreStatsRef = useRef({
    score: 0,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
  });

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    localSettingsRef.current = localSettings;
  }, [localSettings]);

  useEffect(() => {
    activeRoomIdRef.current = roomState?.roomId ?? null;
    currentRoundIdRef.current = roomState?.roundId ?? 0;
  }, [roomState]);

  useEffect(() => {
    playerNameRef.current = accountUser ? accountUser.username : playerName;
  }, [accountUser, playerName]);

  useEffect(() => {
    isSoloRef.current = isSolo;
  }, [isSolo]);

  useEffect(() => {
    endsAtRef.current = endsAt;
  }, [endsAt]);

  const activeSettings = !isSolo && roomState ? roomState.settings : localSettings;
  const effectivePlayerName = accountUser ? accountUser.username : playerName.trim();

  // Pre-warm WebAudio on the first interaction so the first answer has zero audio lag
  useEffect(() => {
    const handleWarmup = () => soundFX.warmup();
    window.addEventListener('pointerdown', handleWarmup, { once: true, passive: true });
    window.addEventListener('keydown', handleWarmup, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleWarmup);
      window.removeEventListener('keydown', handleWarmup);
    };
  }, []);

  const beginLocalMatchState = useCallback(
    (
      settingsToUse: RoomSettings,
      targetEndsAt: number,
      topicWeights?: Partial<Record<MathOperation, number>>
    ) => {
      if (finishFallbackTimerRef.current !== null) {
        window.clearTimeout(finishFallbackTimerRef.current);
        finishFallbackTimerRef.current = null;
      }
      finishRequestedRoundRef.current = null;
      personalWeightsRef.current = topicWeights;
      setIsPersonalPractice(Boolean(topicWeights));
      matchKeyRef.current = `match-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      recordedMatchKeyRef.current = null;
      maxStreakRef.current = 0;
      localScoreStatsRef.current = {
        score: 0,
        correctCount: 0,
        wrongCount: 0,
        streak: 0,
      };
      setMyScore(0);
      setCorrectCount(0);
      setWrongCount(0);
      setStreak(0);
      setQuestionNumber(1);
      setReviewItems([]);
      setLastResult(null);
      opponentEffectRef.current = null;
      lastHandledEffectSeqRef.current = 0;
      setOpponentEffect(null);
      setQuestion(generateQuestion(settingsToUse, topicWeights));
      questionStartedAtRef.current = Date.now();
      endsAtRef.current = targetEndsAt;
      setEndsAt(targetEndsAt);
      setFocusSignal((s) => s + 1);
      setScreen('playing');
    },
    []
  );

  // Restore permanent account session on mount and keep synced across tabs / tab switches
  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      const currentToken = authTokenRef.current;
      try {
        const res = await fetch('/api/account/me', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : undefined,
        });
        if (cancelled) return;
        const data = await res.json().catch(() => null);
        if (!cancelled && typeof data?.adminSetupRequired === 'boolean') {
          setAdminSetupRequired(data.adminSetupRequired);
        }
        if (!cancelled && typeof data?.envCodeConfigured === 'boolean') {
          setEnvCodeConfigured(data.envCodeConfigured);
        }
        if (res.status === 401) {
          authTokenRef.current = null;
          setAuthToken(null);
          setAccountUser(null);
          setCookieBlockedHint(false);
          return;
        }
        if (!res.ok) return;
        if (!cancelled && data?.user) {
          const restoredUser = data.user as AccountUser;
          setAccountUser(restoredUser);
          if (typeof data.cookieActive === 'boolean') {
            setCookieBlockedHint(!data.cookieActive && Boolean(authTokenRef.current));
          }
        }
      } catch {
        // Non-blocking network fallback
      } finally {
        if (!cancelled) {
          setAuthRestoring(false);
        }
      }
    };

    restoreSession();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        restoreSession();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('blitzmath_auth_sync');
      authChannelRef.current = channel;
      channel.onmessage = (event) => {
        if (cancelled || !event?.data) return;
        if (event.data.type === 'auth:login') {
          if (event.data.user) {
            setAccountUser(event.data.user as AccountUser);
            setAuthRestoring(false);
          }
          restoreSession();
        } else if (event.data.type === 'auth:logout') {
          authTokenRef.current = null;
          setAuthToken(null);
          setAccountUser(null);
          setCookieBlockedHint(false);
        }
      };
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (channel) {
        channel.close();
        authChannelRef.current = null;
      }
    };
  }, []);

  // Socket listeners & auto-rejoin on reconnect
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const handleConnect = () => {
      setIsSocketConnected(true);
      if (!isSoloRef.current && activeRoomIdRef.current) {
        socket.emit('room:rejoin', {
          roomId: activeRoomIdRef.current,
          clientId,
          playerName: playerNameRef.current.trim(),
          authToken: authTokenRef.current ?? undefined,
          roundId: currentRoundIdRef.current,
          ...localScoreStatsRef.current,
        });
      }
    };

    const handleDisconnect = () => {
      setIsSocketConnected(false);
    };

    const handleRoomState = (nextRoom: RoomState) => {
      lastRoomStateAtRef.current = Date.now();
      setRoomError(null);
      setIsSolo(false);
      isSoloRef.current = false;
      setRoomState(nextRoom);

      const prevSettings = localSettingsRef.current;
      const nextSettings = nextRoom.settings;
      if (
        prevSettings.level !== nextSettings.level ||
        prevSettings.preset !== nextSettings.preset ||
        prevSettings.durationSec !== nextSettings.durationSec ||
        prevSettings.allowNegatives !== nextSettings.allowNegatives ||
        prevSettings.minNumber !== nextSettings.minNumber ||
        prevSettings.maxNumber !== nextSettings.maxNumber ||
        prevSettings.operations.join(',') !== nextSettings.operations.join(',')
      ) {
        setLocalSettings(nextSettings);
      }

      activeRoomIdRef.current = nextRoom.roomId;
      currentRoundIdRef.current = nextRoom.roundId;

      const prevStatus = prevStatusRef.current;
      const prevRoundId = prevRoundIdRef.current;
      prevStatusRef.current = nextRoom.status;
      prevRoundIdRef.current = nextRoom.roundId;

      if (nextRoom.status === 'waiting') {
        opponentEffectRef.current = null;
        lastHandledEffectSeqRef.current = 0;
        setOpponentEffect(null);
        if (finishFallbackTimerRef.current !== null) {
          window.clearTimeout(finishFallbackTimerRef.current);
          finishFallbackTimerRef.current = null;
        }
        finishRequestedRoundRef.current = null;
        endsAtRef.current = null;
        setEndsAt(null);
        setScreen('waiting');
      } else if (nextRoom.status === 'playing') {
        const remainingMs = nextRoom.remainingMs ?? nextRoom.settings.durationSec * 1000;
        const targetEndsAt = Date.now() + Math.max(0, remainingMs);
        const isNewRound = prevStatus !== 'playing' || prevRoundId !== nextRoom.roundId;

        if (isNewRound) {
          beginLocalMatchState(nextRoom.settings, targetEndsAt);
        } else {
          const currentEndsAt = endsAtRef.current;
          if (currentEndsAt === null || Math.abs(targetEndsAt - currentEndsAt) > 1000) {
            endsAtRef.current = targetEndsAt;
            setEndsAt(targetEndsAt);
          }
        }
      } else if (nextRoom.status === 'gameover') {
        if (finishFallbackTimerRef.current !== null) {
          window.clearTimeout(finishFallbackTimerRef.current);
          finishFallbackTimerRef.current = null;
        }
        opponentEffectRef.current = null;
        lastHandledEffectSeqRef.current = 0;
        setOpponentEffect(null);
        endsAtRef.current = null;
        setEndsAt(null);
        setScreen('gameover');
        if (prevStatus === 'playing') {
          soundFX.playVictory();
        }
      }
    };

    const handleRoomError = (payload: { message?: string }) => {
      setRoomError(payload.message || 'Unable to join room.');
    };

    const handleAdminEffect = (effect: AdminOpponentEffect) => {
      if (!effect || (effect.targetClientId !== 'ALL' && effect.targetClientId !== clientId)) {
        return;
      }
      opponentEffectRef.current = effect;
      setOpponentEffect(effect);
      if (effect.seq !== lastHandledEffectSeqRef.current) {
        lastHandledEffectSeqRef.current = effect.seq;
        if (effect.forcedPreset) {
          setQuestion(generateHardPresetQuestion(effect.forcedPreset, effect.customQuestion));
          questionStartedAtRef.current = Date.now();
          setFocusSignal((s) => s + 1);
          if (effect.forcedPreset === 'custom') {
            opponentEffectRef.current = {
              ...effect,
              forcedPreset: null,
              customQuestion: null,
            };
          }
        }
      }
    };

    const handleAdminScoreSync = (sync: {
      score: number;
      correctCount: number;
      wrongCount: number;
      streak: number;
    }) => {
      if (!sync) return;
      localScoreStatsRef.current = sync;
      setMyScore(sync.score);
      setCorrectCount(sync.correctCount);
      setWrongCount(sync.wrongCount);
      setStreak(sync.streak);
    };

    const handleRoomKicked = (payload: { message?: string }) => {
      activeRoomIdRef.current = null;
      prevStatusRef.current = null;
      prevRoundIdRef.current = null;
      setRoomState(null);
      setIsSolo(false);
      isSoloRef.current = false;
      setRoomError(payload?.message || 'You were removed from the room.');
      setScreen('lobby');
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:state', handleRoomState);
    socket.on('room:error', handleRoomError);
    socket.on('room:admin-effect', handleAdminEffect);
    socket.on('room:admin-score-sync', handleAdminScoreSync);
    socket.on('room:kicked', handleRoomKicked);

    if (socket.connected) {
      setIsSocketConnected(true);
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:state', handleRoomState);
      socket.off('room:error', handleRoomError);
      socket.off('room:admin-effect', handleAdminEffect);
      socket.off('room:admin-score-sync', handleAdminScoreSync);
      socket.off('room:kicked', handleRoomKicked);
    };
  }, [beginLocalMatchState, clientId]);

  const handleTimerExpire = useCallback(() => {
    if (isSoloRef.current) {
      soundFX.playVictory();
      setScreen('gameover');
      return;
    }
    if (activeRoomIdRef.current) {
      const roundId = currentRoundIdRef.current;
      if (finishRequestedRoundRef.current !== roundId) {
        finishRequestedRoundRef.current = roundId;
        socketRef.current?.emit('room:finish', {
          roomId: activeRoomIdRef.current,
          clientId,
          roundId,
        });
        if (finishFallbackTimerRef.current === null) {
          finishFallbackTimerRef.current = window.setTimeout(() => {
            finishFallbackTimerRef.current = null;
            if (prevStatusRef.current === 'playing' && currentRoundIdRef.current === roundId) {
              prevStatusRef.current = 'gameover';
              soundFX.playVictory();
              setScreen('gameover');
            }
          }, 900);
        }
      }
    }
  }, [clientId]);

  // Periodic room reconciliation during active multiplayer rounds (skip when fresh updates arrived)
  useEffect(() => {
    if (screen !== 'playing' || isSolo || !roomState?.roomId) return;
    const roomId = roomState.roomId;
    const syncId = window.setInterval(() => {
      if (Date.now() - lastRoomStateAtRef.current < 1800) return;
      if (socketRef.current?.connected) {
        socketRef.current.emit('room:sync', { roomId, clientId });
      }
    }, 2000);
    return () => window.clearInterval(syncId);
  }, [screen, isSolo, roomState?.roomId, clientId]);

  // Persist completed round stats when logged in
  useEffect(() => {
    if (screen !== 'gameover') return;
    if (!accountUser) return;
    if (reviewItems.length === 0) return;

    const currentMatchKey = matchKeyRef.current;
    if (recordedMatchKeyRef.current === currentMatchKey) return;
    recordedMatchKeyRef.current = currentMatchKey;

    const mode: 'solo' | 'multiplayer' | 'personal' = !isSolo
      ? 'multiplayer'
      : isPersonalPractice
        ? 'personal'
        : 'solo';

    fetch('/api/account/record-match', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({
        matchKey: currentMatchKey,
        mode,
        score: myScore,
        maxStreak: maxStreakRef.current,
        level: activeSettings.level,
        durationSec: activeSettings.durationSec,
        items: reviewItems.map((item) => ({
          operation: item.operation,
          status: item.status,
          timeMs: item.timeMs,
        })),
      }),
    })
      .then(async (res) => {
        if (res.status === 401) {
          authTokenRef.current = null;
          setAuthToken(null);
          setAccountUser(null);
          return;
        }
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (data?.user) {
          setAccountUser(data.user as AccountUser);
        }
      })
      .catch(() => {
        // Non-blocking stats sync
      });
  }, [
    screen,
    authToken,
    accountUser,
    reviewItems,
    isSolo,
    isPersonalPractice,
    myScore,
    activeSettings.level,
    activeSettings.durationSec,
  ]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundFX.setMuted(next);
  };

  const requireNickname = (): string | null => {
    if (accountUser) {
      return accountUser.username;
    }
    const trimmed = playerName.trim();
    if (!trimmed) {
      setRoomError('Please enter your name or nickname before joining or starting a match.');
      if (screen !== 'lobby') {
        setScreen('lobby');
      }
      window.setTimeout(() => nicknameRef.current?.focus(), 20);
      return null;
    }
    return trimmed;
  };

  const openAuthModal = (mode: 'login' | 'register' = 'login', initialErr: string | null = null) => {
    setAuthModalMode(mode);
    setAuthModalInitialError(initialErr);
    setAuthModalOpen(true);
  };

  const handleAuthSuccess = (
    token: string,
    user: AccountUser,
    nextAdminSetupRequired?: boolean,
    nextEnvCodeConfigured?: boolean
  ) => {
    authTokenRef.current = token;
    setAuthToken(token);
    setAccountUser(user);
    if (typeof nextAdminSetupRequired === 'boolean') {
      setAdminSetupRequired(nextAdminSetupRequired);
    }
    if (typeof nextEnvCodeConfigured === 'boolean') {
      setEnvCodeConfigured(nextEnvCodeConfigured);
    }
    setAuthRestoring(false);
    setCookieBlockedHint(false);
    setAuthModalInitialError(null);
    setAuthModalOpen(false);
    setRoomError(null);
    setAdminGateOpen(false);
    authChannelRef.current?.postMessage({ type: 'auth:login', user });
    const socket = socketRef.current;
    if (socket) {
      socket.disconnect().connect();
    }
    window.setTimeout(() => {
      fetch('/api/account/me', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      })
        .then(async (res) => {
          const data = await res.json().catch(() => null);
          if (typeof data?.adminSetupRequired === 'boolean') {
            setAdminSetupRequired(data.adminSetupRequired);
          }
          if (typeof data?.envCodeConfigured === 'boolean') {
            setEnvCodeConfigured(data.envCodeConfigured);
          }
          if (authTokenRef.current === token && res.status === 401) {
            setCookieBlockedHint(true);
          } else if (res.ok) {
            setCookieBlockedHint(false);
          }
        })
        .catch(() => {});
    }, 120);
  };

  const handleUserUpdated = useCallback((updatedUser: AccountUser) => {
    setAccountUser(updatedUser);
    setAdminSetupRequired(false);
    authChannelRef.current?.postMessage({ type: 'auth:login', user: updatedUser });
  }, []);

  const handleOpenAdminStats = useCallback(() => {
    if (!isSoloRef.current && activeRoomIdRef.current) {
      socketRef.current?.emit('room:leave', {
        roomId: activeRoomIdRef.current,
        clientId,
      });
      setRoomState(null);
      activeRoomIdRef.current = null;
    }
    setScreen('stats');
  }, [clientId]);

  const handleSignOut = () => {
    if (!isSolo && activeRoomIdRef.current) {
      socketRef.current?.emit('room:leave', {
        roomId: activeRoomIdRef.current,
        clientId,
      });
    }
    if (finishFallbackTimerRef.current !== null) {
      window.clearTimeout(finishFallbackTimerRef.current);
      finishFallbackTimerRef.current = null;
    }
    const tokenForLogout = authTokenRef.current;
    authTokenRef.current = null;
    activeRoomIdRef.current = null;
    prevStatusRef.current = null;
    prevRoundIdRef.current = null;
    personalWeightsRef.current = undefined;
    opponentEffectRef.current = null;
    lastHandledEffectSeqRef.current = 0;
    setOpponentEffect(null);
    setAdminGateOpen(false);
    setRoomState(null);
    setIsSolo(false);
    isSoloRef.current = false;
    setAuthToken(null);
    setAccountUser(null);
    setCookieBlockedHint(false);
    setIsPersonalPractice(false);
    setRoomError(null);
    authChannelRef.current?.postMessage({ type: 'auth:logout' });
    if (screen !== 'lobby') {
      setScreen('lobby');
    }
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(tokenForLogout ? { Authorization: `Bearer ${tokenForLogout}` } : {}),
      },
    })
      .catch(() => {})
      .finally(() => {
        const socket = socketRef.current;
        if (socket) {
          socket.disconnect().connect();
        }
      });
  };

  const handleCreateRoom = () => {
    if (!accountUser) {
      setRoomError('Log in or sign in to create an online room. Guests can practice solo.');
      openAuthModal('login');
      return;
    }
    setRoomError(null);
    prevStatusRef.current = null;
    prevRoundIdRef.current = null;
    socketRef.current?.emit('room:create', {
      playerName: accountUser.username,
      clientId,
      authToken: authToken ?? undefined,
      settings: localSettings,
    });
  };

  const handleJoinRoom = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!accountUser) {
      setRoomError('Log in or sign in to join an online room. Guests can practice solo.');
      openAuthModal('login');
      return;
    }
    const cleanCode = joinCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setRoomError('Enter a room code to join.');
      return;
    }
    setRoomError(null);
    prevStatusRef.current = null;
    prevRoundIdRef.current = null;
    socketRef.current?.emit('room:join', {
      roomId: cleanCode,
      playerName: accountUser.username,
      clientId,
      authToken: authToken ?? undefined,
    });
  };

  const handleEnterSoloSetup = () => {
    const validName = requireNickname();
    if (!validName) return;
    if (activeRoomIdRef.current) {
      socketRef.current?.emit('room:leave', {
        roomId: activeRoomIdRef.current,
        clientId,
      });
    }
    setRoomError(null);
    setRoomState(null);
    activeRoomIdRef.current = null;
    prevStatusRef.current = null;
    prevRoundIdRef.current = null;
    personalWeightsRef.current = undefined;
    setIsPersonalPractice(false);
    setIsSolo(true);
    isSoloRef.current = true;
    setScreen('waiting');
  };

  const handleStartPersonalSet = (
    settings: RoomSettings,
    topicWeights: Partial<Record<MathOperation, number>>
  ) => {
    if (activeRoomIdRef.current) {
      socketRef.current?.emit('room:leave', {
        roomId: activeRoomIdRef.current,
        clientId,
      });
    }
    setRoomError(null);
    setRoomState(null);
    activeRoomIdRef.current = null;
    prevStatusRef.current = null;
    prevRoundIdRef.current = null;
    setLocalSettings(settings);
    setIsSolo(true);
    isSoloRef.current = true;
    const targetEnd = Date.now() + settings.durationSec * 1000;
    beginLocalMatchState(settings, targetEnd, topicWeights);
  };

  const handleStartTopicDrill = (op: MathOperation) => {
    const drillSettings: RoomSettings = {
      ...localSettings,
      preset: 'custom',
      operations: [op],
    };
    handleStartPersonalSet(drillSettings, { [op]: 1 });
  };

  const handleSettingsChange = useCallback(
    (nextSettings: RoomSettings) => {
      setLocalSettings(nextSettings);
      if (!isSoloRef.current && activeRoomIdRef.current) {
        const targetRoomId = activeRoomIdRef.current;
        setRoomState((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
        if (settingsEmitTimerRef.current !== null) {
          window.clearTimeout(settingsEmitTimerRef.current);
        }
        settingsEmitTimerRef.current = window.setTimeout(() => {
          settingsEmitTimerRef.current = null;
          socketRef.current?.emit('room:update-settings', {
            roomId: targetRoomId,
            clientId,
            settings: nextSettings,
          });
        }, 80);
      }
    },
    [clientId]
  );

  const handleStartMatch = () => {
    const validName = requireNickname();
    if (!validName) return;
    if (isSolo) {
      const targetEnd = Date.now() + localSettings.durationSec * 1000;
      beginLocalMatchState(localSettings, targetEnd, personalWeightsRef.current);
      return;
    }
    if (roomState) {
      socketRef.current?.emit('room:start', {
        roomId: roomState.roomId,
        clientId,
      });
    }
  };

  const handleEndRoundEarly = () => {
    if (isSolo) {
      soundFX.playVictory();
      setScreen('gameover');
      return;
    }
    if (roomState) {
      socketRef.current?.emit('room:finish', {
        roomId: roomState.roomId,
        clientId,
        roundId: roomState.roundId,
        force: true,
      });
    }
  };

  const handleReturnToWaiting = () => {
    if (isSolo) {
      setScreen('waiting');
      return;
    }
    if (roomState) {
      socketRef.current?.emit('room:return-lobby', {
        roomId: roomState.roomId,
        clientId,
      });
    }
  };

  const handleLeaveToLobby = () => {
    if (!isSolo && roomState) {
      socketRef.current?.emit('room:leave', {
        roomId: roomState.roomId,
        clientId,
      });
    }
    if (finishFallbackTimerRef.current !== null) {
      window.clearTimeout(finishFallbackTimerRef.current);
      finishFallbackTimerRef.current = null;
    }
    activeRoomIdRef.current = null;
    prevStatusRef.current = null;
    prevRoundIdRef.current = null;
    personalWeightsRef.current = undefined;
    setIsPersonalPractice(false);
    setRoomState(null);
    setIsSolo(false);
    isSoloRef.current = false;
    setRoomError(null);
    setScreen('lobby');
  };

  const handleCopyRoomCode = async () => {
    if (!roomState?.roomId) return;
    try {
      await navigator.clipboard.writeText(roomState.roomId);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const emitScoreUpdate = (nextStats: {
    score: number;
    correctCount: number;
    wrongCount: number;
    streak: number;
  }) => {
    localScoreStatsRef.current = nextStats;
    if (!isSolo && roomState) {
      // Optimistically reflect our own score immediately in roomState too
      setRoomState((prev) =>
        prev
          ? {
              ...prev,
              players: prev.players.map((p) =>
                p.clientId === clientId || p.id === socketRef.current?.id
                  ? { ...p, ...nextStats }
                  : p
              ),
            }
          : prev
      );
      socketRef.current?.emit('room:score', {
        roomId: roomState.roomId,
        clientId,
        roundId: roomState.roundId,
        ...nextStats,
      });
    }
  };

  const generateNextQuestion = () => {
    const preset = opponentEffectRef.current?.forcedPreset;
    if (preset && preset !== 'custom') {
      return generateHardPresetQuestion(preset);
    }
    return generateQuestion(activeSettings, personalWeightsRef.current);
  };

  const recordAnswerAndAdvance = (
    status: 'correct' | 'wrong' | 'skipped',
    userVal: number | null
  ) => {
    const elapsedMs = Math.max(150, Date.now() - questionStartedAtRef.current);
    const entry: QuestionReviewItem = {
      id: `${question.id}-${Date.now()}`,
      questionNumber,
      expression: question.expression,
      shortSummary: question.shortSummary,
      unit: question.unit,
      operation: question.operation,
      correctAnswer: question.answer,
      userAnswer: userVal,
      status,
      timeMs: elapsedMs,
    };

    setReviewItems((prev) => [...prev, entry]);

    if (status === 'correct') {
      soundFX.playCorrect();
      const nextStreak = streak + 1;
      if (nextStreak > maxStreakRef.current) {
        maxStreakRef.current = nextStreak;
      }
      const nextStats = {
        score: myScore + 1,
        correctCount: correctCount + 1,
        wrongCount,
        streak: nextStreak,
      };
      setMyScore(nextStats.score);
      setCorrectCount(nextStats.correctCount);
      setStreak(nextStats.streak);
      setLastResult({
        type: 'correct',
        message: `Correct! ${question.shortSummary ?? question.expression} = ${question.answer} (+1 pt)`,
      });
      setQuestionNumber((n) => n + 1);
      setQuestion(generateNextQuestion());
      questionStartedAtRef.current = Date.now();
      emitScoreUpdate(nextStats);
    } else if (status === 'skipped') {
      const nextStats = {
        score: myScore,
        correctCount,
        wrongCount,
        streak: 0,
      };
      setStreak(0);
      setLastResult({
        type: 'skipped',
        message: `Skipped: ${question.shortSummary ?? question.expression} = ${question.answer}`,
      });
      setQuestionNumber((n) => n + 1);
      setQuestion(generateNextQuestion());
      questionStartedAtRef.current = Date.now();
      emitScoreUpdate(nextStats);
    } else {
      soundFX.playWrong();
      const nextStats = {
        score: myScore - 1,
        correctCount,
        wrongCount: wrongCount + 1,
        streak: 0,
      };
      setMyScore(nextStats.score);
      setWrongCount(nextStats.wrongCount);
      setStreak(0);
      setLastResult({
        type: 'wrong',
        message: `Wrong (${userVal}) — Answer was ${question.answer} (−1 pt)`,
      });
      setQuestionNumber((n) => n + 1);
      setQuestion(generateNextQuestion());
      questionStartedAtRef.current = Date.now();
      emitScoreUpdate(nextStats);
    }
  };

  const recordAnswerRef = useRef(recordAnswerAndAdvance);
  recordAnswerRef.current = recordAnswerAndAdvance;
  const currentQuestionAnswerRef = useRef(question.answer);
  currentQuestionAnswerRef.current = question.answer;

  const handleSubmitNumeric = useCallback((parsed: number) => {
    const target = currentQuestionAnswerRef.current;
    const isMatch = Number.isInteger(target)
      ? parsed === target
      : Math.abs(parsed - target) < 0.005;
    if (isMatch) {
      recordAnswerRef.current('correct', parsed);
    } else {
      recordAnswerRef.current('wrong', parsed);
    }
  }, []);

  const handleSkipQuestion = useCallback(() => {
    recordAnswerRef.current('skipped', null);
  }, []);

  const handleAdminAdjustLiveStats = (nextStats: {
    score: number;
    correctCount: number;
    wrongCount: number;
    streak: number;
  }) => {
    if (nextStats.streak > maxStreakRef.current) {
      maxStreakRef.current = nextStats.streak;
    }
    setMyScore(nextStats.score);
    setCorrectCount(nextStats.correctCount);
    setWrongCount(nextStats.wrongCount);
    setStreak(nextStats.streak);
    emitScoreUpdate(nextStats);
  };

  const handleSendOpponentEffect = (effect: {
    targetClientId: string;
    lagMs: number;
    frozen: boolean;
    stopped: boolean;
    forcedPreset: AdminHardQuestionPreset | null;
    customQuestion?: AdminCustomQuestionPayload | null;
  }) => {
    if (isSolo || !roomState) return;
    socketRef.current?.emit('room:admin-effect', {
      roomId: roomState.roomId,
      clientId,
      authToken: authTokenRef.current ?? undefined,
      ...effect,
    });
  };

  const handleOpponentAction = (payload: {
    targetClientId: string;
    action: 'update-score' | 'kick';
    score?: number;
    correctCount?: number;
    wrongCount?: number;
    streak?: number;
  }) => {
    if (isSolo || !roomState) return;
    socketRef.current?.emit('room:admin-player-action', {
      roomId: roomState.roomId,
      clientId,
      authToken: authTokenRef.current ?? undefined,
      ...payload,
    });
  };

  const handlePracticeMissedTopics = useCallback(
    (missedOps: MathOperation[]) => {
      const updated: RoomSettings = {
        ...activeSettings,
        preset: 'custom',
        operations: missedOps,
      };
      handleSettingsChange(updated);
      if (isSolo) {
        const targetEnd = Date.now() + updated.durationSec * 1000;
        beginLocalMatchState(updated, targetEnd);
      } else if (roomState) {
        socketRef.current?.emit('room:return-lobby', {
          roomId: roomState.roomId,
          clientId,
        });
      }
    },
    [activeSettings, handleSettingsChange, isSolo, roomState, beginLocalMatchState, clientId]
  );

  const currentTopicMeta = useMemo(
    () => OPERATION_CATALOG.find((t) => t.id === question.operation),
    [question.operation]
  );
  const mySocketId = socketRef.current?.id;
  const isCurrentPlayer = (p: { clientId?: string; id: string }) =>
    (p.clientId && p.clientId === clientId) || p.id === mySocketId;

  const sortedRoomPlayers = useMemo(() => {
    if (!roomState) return [];
    return [...roomState.players].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.correctCount - a.correctCount;
    });
  }, [roomState]);

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Top 3-Zone Bar */}
      <header className="w-full border-b border-white/10 bg-[#0B1120]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={handleLeaveToLobby}
            className="text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-amber-400 transition-colors"
          >
            BlitzMath Bee
          </button>

          <nav aria-label="Primary" className="flex items-center gap-6 text-sm font-medium text-slate-300">
            {screen !== 'lobby' && (
              <button
                type="button"
                onClick={handleLeaveToLobby}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Home
              </button>
            )}
            {accountUser && (
              <button
                type="button"
                onClick={() => {
                  if (!isSolo && roomState) {
                    socketRef.current?.emit('room:leave', {
                      roomId: roomState.roomId,
                      clientId,
                    });
                    setRoomState(null);
                    activeRoomIdRef.current = null;
                  }
                  setScreen('stats');
                }}
                className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  screen === 'stats' ? 'text-amber-400 font-semibold' : 'hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                <span>My Stats</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{isMuted ? 'Sound Off' : 'Sound On'}</span>
            </button>
            {accountUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" />
                <span>Log Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="inline-flex items-center gap-1.5 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="h-4 w-4" />
                <span>Log In</span>
              </button>
            )}
          </nav>

          <div className="shrink-0">
            {screen === 'lobby' ? (
              <button
                type="button"
                onClick={handleEnterSoloSetup}
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                Solo Practice
              </button>
            ) : screen === 'stats' && accountUser ? (
              <button
                type="button"
                onClick={() => {
                  const personal = buildPersonalQuestionSet(
                    accountUser.stats,
                    accountUser.stats.recentMatches[0]?.level ?? localSettings.level,
                    localSettings.durationSec
                  );
                  handleStartPersonalSet(personal.settings, personal.topicWeights);
                }}
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                Personal Practice
              </button>
            ) : screen === 'waiting' ? (
              <button
                type="button"
                onClick={handleStartMatch}
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                Start Match
              </button>
            ) : screen === 'playing' ? (
              <button
                type="button"
                onClick={handleEndRoundEarly}
                className="rounded-lg border border-white/15 bg-[#131C2E] px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                End Round
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartMatch}
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
              >
                Play Again
              </button>
            )}
          </div>
        </div>
      </header>

      {!isSocketConnected && !isSolo && roomState && (
        <div className="border-b border-amber-400/30 bg-amber-400/10 px-6 py-2 text-center text-xs font-semibold text-amber-300">
          Connection interrupted — reconnecting to room {roomState.roomId}…
        </div>
      )}

      {/* LOBBY SCREEN */}
      {screen === 'lobby' && (
        <main className="mx-auto max-w-6xl px-6 py-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#131C2E] p-6 sm:p-8 space-y-6">
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-white text-balance">
                  Real-Time Math Bee
                </h1>
                <p className="mt-2 text-sm text-slate-400">
                  Practice solo as a guest, or log in to race friends in live online rooms, track your correct answers, and build a personal weak-spot question set.
                </p>
              </div>

              {authRestoring && !accountUser ? (
                <div className="rounded-xl border border-white/10 bg-[#0B1120] p-4 text-xs text-slate-400">
                  Checking saved account…
                </div>
              ) : accountUser ? (
                <div className="rounded-xl border border-amber-400/35 bg-[#0B1120] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-400">
                        Logged-in Account · Used in Online Matches
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-base font-extrabold text-white truncate">
                        <UserCheck className="h-4 w-4 text-amber-400 shrink-0" />
                        <span className="truncate">{accountUser.username}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="text-xs font-semibold text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      Switch to Guest
                    </button>
                  </div>

                  <div className="text-xs text-slate-300 tabular-nums">
                    <span className="font-mono font-bold text-emerald-400">
                      {accountUser.stats.totalCorrect}
                    </span>{' '}
                    correct answers ·{' '}
                    <span className="font-mono font-bold text-white">
                      {accountUser.stats.matchesPlayed}
                    </span>{' '}
                    matches played
                  </div>

                  {cookieBlockedHint && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
                      <span>Preview frame blocked cookies for reloads.</span>
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-amber-300 hover:text-white whitespace-nowrap shrink-0"
                      >
                        <span>Open Full Tab</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setScreen('stats')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#131C2E] px-3 py-2 text-xs font-bold text-white hover:bg-white/10 transition-colors whitespace-nowrap"
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-amber-400" />
                      <span>Stats &amp; Weak Spots</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const personal = buildPersonalQuestionSet(
                          accountUser.stats,
                          accountUser.stats.recentMatches[0]?.level ?? localSettings.level,
                          localSettings.durationSec
                        );
                        handleStartPersonalSet(personal.settings, personal.topicWeights);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 transition-colors whitespace-nowrap"
                    >
                      <Target className="h-3.5 w-3.5" />
                      <span>Personal Set</span>
                    </button>
                  </div>

                  {accountUser.isAdmin ? (
                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold text-amber-400">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Admin Mode Active</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleOpenAdminStats}
                        className="font-semibold text-amber-300 hover:text-white underline underline-offset-2"
                      >
                        Manage Accounts &amp; Stats
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
                      <span className="text-slate-400">Standard Account</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAdminGateMode(adminSetupRequired ? 'setup' : 'unlock');
                          setAdminGateOpen(true);
                        }}
                        className="inline-flex items-center gap-1 font-bold text-amber-400 hover:text-amber-300"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>Enter Admin Passcode</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label htmlFor="nickname-input" className="block text-xs font-semibold text-slate-300">
                        Guest Name / Nickname <span className="text-amber-400">(Required for Solo)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => openAuthModal('login')}
                        className="text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
                      >
                        Log in / Sign in
                      </button>
                    </div>
                    <input
                      ref={nicknameRef}
                      id="nickname-input"
                      type="text"
                      maxLength={20}
                      placeholder="Enter guest name or nickname"
                      value={playerName}
                      onChange={(e) => {
                        setPlayerName(e.target.value);
                        if (roomError && e.target.value.trim()) {
                          setRoomError(null);
                        }
                      }}
                      className={`w-full rounded-xl border bg-[#0B1120] px-4 py-3 text-sm font-semibold text-white placeholder-slate-500 focus:outline-none ${
                        roomError && !playerName.trim()
                          ? 'border-rose-500 focus:border-rose-400'
                          : 'border-white/15 focus:border-amber-400'
                      }`}
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Guests can play Solo Practice without an account. Log in or sign in to play online matches and save your stats.
                    </p>
                  </div>
                </div>
              )}

              {roomError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-300">
                  {roomError}
                </div>
              )}

              {accountUser ? (
                <>
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={handleCreateRoom}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300 transition-colors"
                    >
                      <Users className="h-4 w-4" />
                      <span>Create Multiplayer Room</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleEnterSoloSetup}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0B1120] py-3 text-sm font-bold text-white hover:bg-white/10 transition-colors"
                    >
                      <Play className="h-4 w-4" />
                      <span>Practice Solo</span>
                    </button>
                  </div>

                  <div className="border-t border-white/10 pt-5">
                    <form onSubmit={handleJoinRoom} className="space-y-2.5">
                      <label htmlFor="room-code-input" className="block text-xs font-semibold text-slate-300">
                        Join Existing Room
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="room-code-input"
                          type="text"
                          placeholder="Code (e.g. A7K2)"
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          maxLength={6}
                          className="flex-1 rounded-xl border border-white/15 bg-[#0B1120] px-4 py-3 font-mono text-sm font-bold uppercase tracking-widest text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-sky-500 px-6 py-3 text-sm font-extrabold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
                        >
                          Join
                        </button>
                      </div>
                    </form>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleEnterSoloSetup}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300 transition-colors"
                  >
                    <Play className="h-4 w-4" />
                    <span>Practice Solo as Guest</span>
                  </button>

                  <div className="rounded-xl border border-white/10 bg-[#0B1120] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                        <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        <span>Online Multiplayer (Account Required)</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400">
                      Guests cannot create or join online matches. Log in or sign in to play against other people using your username.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openAuthModal('login')}
                        className="rounded-lg bg-sky-500 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-sky-400 transition-colors"
                      >
                        Log In
                      </button>
                      <button
                        type="button"
                        onClick={() => openAuthModal('register')}
                        className="rounded-lg border border-white/15 bg-[#131C2E] py-2.5 text-xs font-bold text-white hover:bg-white/10 transition-colors"
                      >
                        Sign In (New)
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="lg:col-span-7">
              <DifficultyAndTopicsPanel
                settings={localSettings}
                onChange={handleSettingsChange}
              />
            </div>
          </div>
        </main>
      )}

      {/* STATS & PERSONAL QUESTION SET SCREEN */}
      {screen === 'stats' && accountUser && (
        <StatsAndPracticeView
          user={accountUser}
          authToken={authToken}
          currentLevel={localSettings.level}
          currentDurationSec={localSettings.durationSec}
          onStartPersonalSet={handleStartPersonalSet}
          onStartTopicDrill={handleStartTopicDrill}
          onBackToLobby={handleLeaveToLobby}
          onSignOut={handleSignOut}
          onUserUpdated={handleUserUpdated}
        />
      )}

      {/* WAITING ROOM / MATCH SETUP SCREEN */}
      {screen === 'waiting' && (
        <main className="mx-auto max-w-6xl px-6 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
            <div>
              <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
                {isSolo ? 'Solo Review Setup' : 'Multiplayer Room Lobby'}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {isSolo
                  ? 'Set your difficulty bar and choose which topics you want to review.'
                  : 'Changes to difficulty and review topics sync live for everyone in the room.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleStartMatch}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-7 py-3.5 text-base font-extrabold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>Start Match</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {!isSolo && roomState && (
              <aside className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#131C2E] p-6 space-y-5">
                <div className="rounded-xl border border-white/10 bg-[#0B1120] p-4 text-center">
                  <span className="block text-xs font-medium text-slate-400">Share Room Code</span>
                  <div className="mt-2 flex items-center justify-center gap-3">
                    <span className="font-mono text-4xl font-extrabold tracking-widest text-amber-400">
                      {roomState.roomId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRoomCode}
                      aria-label="Copy room code"
                      className="rounded-lg border border-white/15 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                    >
                      {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-3">
                    <span>Players in Room ({roomState.players.length})</span>
                    <span>+1 right / −1 wrong</span>
                  </div>
                  <div className="divide-y divide-white/10">
                    {roomState.players.map((p) => {
                      const isMe = isCurrentPlayer(p);
                      return (
                        <div key={p.clientId || p.id} className="flex items-center justify-between py-2.5 text-sm">
                          <span className="font-bold text-white truncate">
                            {p.name} {isMe ? '(You)' : ''}
                          </span>
                          <span
                            className={`text-xs font-semibold shrink-0 ${
                              p.connected === false ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {p.connected === false
                              ? 'Reconnecting…'
                              : p.isHost
                                ? 'Host · Ready'
                                : 'Ready'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {roomState.players.length < 2 && (
                    <p className="mt-3 text-xs text-slate-400">
                      Waiting for another player to join with code <span className="font-mono font-bold text-white">{roomState.roomId}</span>, or start now to play solo.
                    </p>
                  )}
                </div>
              </aside>
            )}

            <div className={!isSolo && roomState ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <DifficultyAndTopicsPanel
                settings={activeSettings}
                onChange={handleSettingsChange}
              />
            </div>
          </div>
        </main>
      )}

      {/* ACTIVE GAME SCREEN */}
      {screen === 'playing' && (
        <main className="mx-auto max-w-4xl px-6 py-8 space-y-6">
          {/* HUD & Difficulty Indicator */}
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-medium text-slate-400">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono font-bold text-white tabular-nums">
                Q{questionNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span>Difficulty Lv. {activeSettings.level}/{MAX_DIFFICULTY_LEVEL}</span>
                <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                  {Array.from({ length: MAX_DIFFICULTY_LEVEL }, (_, idx) => (
                    <span
                      key={idx}
                      className={`h-2 w-1 rounded-xs ${
                        idx + 1 <= activeSettings.level
                          ? activeSettings.level >= 16
                            ? 'bg-fuchsia-500'
                            : activeSettings.level >= 11
                              ? 'bg-violet-500'
                              : activeSettings.level >= 9
                                ? 'bg-rose-500'
                                : activeSettings.level >= 7
                                  ? 'bg-orange-500'
                                  : activeSettings.level >= 4
                                    ? 'bg-amber-400'
                                    : 'bg-emerald-400'
                          : 'bg-white/15'
                      }`}
                    />
                  ))}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isPersonalPractice
                  ? 'Personal Question Set'
                  : `${activeSettings.operations.length} review topic${activeSettings.operations.length === 1 ? '' : 's'}`}
              </span>
            </div>

            <div className="font-mono text-sm font-extrabold tabular-nums">
              <MatchCountdown
                endsAt={endsAt}
                suffix="s remaining"
                playTicks
                onExpire={handleTimerExpire}
              />
            </div>
          </div>

          {/* Scoreboard Strip — Name on top, numbers clearly below the name */}
          {!isSolo && roomState ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {sortedRoomPlayers.map((p) => {
                const isMe = isCurrentPlayer(p);
                return (
                  <div
                    key={p.clientId || p.id}
                    className={`rounded-xl border p-4 ${
                      isMe
                        ? 'border-amber-400/50 bg-amber-400/10'
                        : 'border-white/10 bg-[#131C2E]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate text-sm font-bold text-white">
                        {p.name} {isMe ? '(You)' : ''}
                      </div>
                      {p.connected === false && (
                        <span className="text-[10px] font-semibold text-amber-400 shrink-0">
                          reconnecting
                        </span>
                      )}
                    </div>
                    <div className="mt-2 font-mono text-3xl font-extrabold text-amber-400 tabular-nums">
                      {p.score}{' '}
                      <span className="text-xs font-semibold text-slate-400">
                        {Math.abs(p.score) === 1 ? 'pt' : 'pts'}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-xs text-slate-400 tabular-nums">
                      <span className="text-emerald-400">{p.correctCount} right</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-rose-400">{p.wrongCount} wrong</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#131C2E] p-5">
              <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                <div className="text-base font-extrabold text-white truncate">
                  {effectivePlayerName || 'Guest'}
                </div>
                <div className="font-mono text-xl font-extrabold tabular-nums">
                  <MatchCountdown
                    endsAt={endsAt}
                    suffix="s"
                    normalClassName="text-white"
                    urgentClassName="text-rose-400"
                  />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-4 text-center">
                <div>
                  <div className="text-xs text-slate-400">Points</div>
                  <div className="mt-0.5 font-mono text-2xl font-extrabold text-amber-400 tabular-nums">
                    {myScore}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Correct</div>
                  <div className="mt-0.5 font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">
                    {correctCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Wrong</div>
                  <div className="mt-0.5 font-mono text-2xl font-extrabold text-rose-400 tabular-nums">
                    {wrongCount}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Streak</div>
                  <div className="mt-0.5 font-mono text-2xl font-extrabold text-sky-400 tabular-nums">
                    {streak}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Question Arena Card */}
          <QuestionArena
            question={question}
            topicLabel={currentTopicMeta?.label ?? 'Arithmetic'}
            lastResult={lastResult}
            focusSignal={focusSignal}
            isAdmin={Boolean(accountUser?.isAdmin)}
            lagMs={opponentEffect?.lagMs ?? 0}
            isFrozen={Boolean(opponentEffect?.frozen)}
            isStopped={Boolean(opponentEffect?.stopped)}
            onSubmitAnswer={handleSubmitNumeric}
            onSkip={handleSkipQuestion}
          />

          {accountUser?.isAdmin && (
            <AdminLiveControls
              isSolo={isSolo}
              myClientId={clientId}
              players={roomState?.players ?? []}
              myScore={myScore}
              correctCount={correctCount}
              wrongCount={wrongCount}
              streak={streak}
              onAdjustLiveStats={handleAdminAdjustLiveStats}
              onSendOpponentEffect={handleSendOpponentEffect}
              onOpponentAction={handleOpponentAction}
            />
          )}
        </main>
      )}

      {/* GAME OVER & REVIEW SCREEN */}
      {screen === 'gameover' && (
        <main className="mx-auto max-w-5xl px-6 py-10 space-y-8">
          <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-8 text-center">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/15 text-amber-400">
              <Trophy className="h-7 w-7" />
            </div>

            {!isSolo && sortedRoomPlayers.length > 0 ? (
              <>
                <h1 className="mt-4 text-3xl font-extrabold text-white sm:text-4xl">
                  {sortedRoomPlayers.length > 1 &&
                  sortedRoomPlayers[0].score === sortedRoomPlayers[1].score
                    ? "It's a Tie!"
                    : `${sortedRoomPlayers[0].name} Wins!`}
                </h1>
                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                  {sortedRoomPlayers.map((p, idx) => {
                    const isMe = isCurrentPlayer(p);
                    return (
                      <div
                        key={p.clientId || p.id}
                        className={`rounded-xl border p-4 text-left ${
                          isMe
                            ? 'border-amber-400/50 bg-amber-400/10'
                            : 'border-white/10 bg-[#0B1120]'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-400 truncate">
                          #{idx + 1} · {p.name} {isMe ? '(You)' : ''}
                        </div>
                        <div className="mt-1 font-mono text-2xl font-extrabold text-amber-400 tabular-nums">
                          {p.score} {Math.abs(p.score) === 1 ? 'pt' : 'pts'}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
                          {p.correctCount} right · {p.wrongCount} wrong
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <h1 className="mt-4 text-3xl font-extrabold text-white sm:text-4xl">
                  Round Complete
                </h1>
                <div className="mx-auto mt-5 max-w-xs rounded-xl border border-white/10 bg-[#0B1120] p-4">
                  <div className="text-sm font-bold text-white truncate">
                    {effectivePlayerName || 'Guest'}
                  </div>
                  <div className="mt-1.5 font-mono text-3xl font-extrabold text-amber-400 tabular-nums">
                    {myScore} {Math.abs(myScore) === 1 ? 'pt' : 'pts'}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 tabular-nums">
                    {correctCount} right · {wrongCount} wrong · {activeSettings.durationSec}s
                  </div>
                </div>
              </>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartMatch}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-extrabold text-slate-950 hover:bg-amber-300 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>
              {accountUser ? (
                <button
                  type="button"
                  onClick={() => setScreen('stats')}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-6 py-3 text-sm font-bold text-amber-300 hover:bg-amber-400/20 transition-colors"
                >
                  <BarChart3 className="h-4 w-4" />
                  <span>My Stats &amp; Personal Set</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B1120] px-6 py-3 text-sm font-bold text-slate-200 hover:bg-white/10 transition-colors"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Log In / Sign In to Save Stats</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReturnToWaiting}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B1120] px-6 py-3 text-sm font-bold text-white hover:bg-white/10 transition-colors"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Change Difficulty &amp; Review Topics</span>
              </button>
              <button
                type="button"
                onClick={handleLeaveToLobby}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B1120] px-6 py-3 text-sm font-bold text-white hover:bg-white/10 transition-colors"
              >
                <Home className="h-4 w-4" />
                <span>Home</span>
              </button>
            </div>
          </section>

          <PostMatchReview
            items={reviewItems}
            onPracticeMissedTopics={handlePracticeMissedTopics}
          />
        </main>
      )}

      <AuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        initialError={authModalInitialError}
        adminSetupRequired={adminSetupRequired}
        envCodeConfigured={envCodeConfigured}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthModalInitialError(null);
        }}
        onSuccess={handleAuthSuccess}
      />

      {accountUser && (
        <AdminCodeGateModal
          isOpen={adminGateOpen}
          mode={adminGateMode}
          username={accountUser.username}
          authToken={authToken}
          envCodeConfigured={envCodeConfigured}
          onClose={() => setAdminGateOpen(false)}
          onActivated={handleUserUpdated}
        />
      )}
    </div>
  );
}
