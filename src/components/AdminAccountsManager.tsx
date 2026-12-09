import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  LogOut,
  MonitorCheck,
  MonitorOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  UserX,
} from 'lucide-react';
import {
  AccountUser,
  BannedDeviceRecord,
  MatchSummary,
  MathOperation,
  TopicStats,
} from '../types/game';
import { getOrCreateDeviceId } from '../utils/deviceId';
import { OPERATION_CATALOG } from '../utils/mathGenerator';

interface AdminAccountsManagerProps {
  currentUser: AccountUser;
  authToken?: string | null;
  onCurrentUserUpdated?: (user: AccountUser) => void;
}

type TopicDraftMap = Record<
  MathOperation,
  {
    correct: string;
    wrong: string;
    skipped: string;
    timeSec: string;
  }
>;

function buildTopicDraftMap(topics: Partial<Record<MathOperation, TopicStats>>): TopicDraftMap {
  const result = {} as TopicDraftMap;
  for (const opMeta of OPERATION_CATALOG) {
    const existing = topics[opMeta.id];
    result[opMeta.id] = {
      correct: String(existing?.correct ?? 0),
      wrong: String(existing?.wrong ?? 0),
      skipped: String(existing?.skipped ?? 0),
      timeSec: String(Math.round((existing?.totalTimeMs ?? 0) / 100) / 10),
    };
  }
  return result;
}

export function AdminAccountsManager({
  currentUser,
  authToken,
  onCurrentUserUpdated,
}: AdminAccountsManagerProps) {
  const [myDeviceId] = useState<string>(() => getOrCreateDeviceId());
  const [accounts, setAccounts] = useState<AccountUser[]>([]);
  const [bannedDevices, setBannedDevices] = useState<BannedDeviceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newIsAdmin, setNewIsAdmin] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banReasonDraft, setBanReasonDraft] = useState('');
  const [manualDeviceId, setManualDeviceId] = useState('');
  const [manualDeviceReason, setManualDeviceReason] = useState('');

  // Selected user editor drafts
  const [usernameDraft, setUsernameDraft] = useState('');
  const [passwordDraft, setPasswordDraft] = useState('');
  const [isAdminDraft, setIsAdminDraft] = useState(false);
  const [statsDraft, setStatsDraft] = useState({
    totalCorrect: '0',
    totalWrong: '0',
    totalSkipped: '0',
    totalTimeSec: '0',
    matchesPlayed: '0',
    soloMatches: '0',
    multiplayerMatches: '0',
    bestScore: '0',
    bestStreak: '0',
  });
  const [topicDrafts, setTopicDrafts] = useState<TopicDraftMap>(() => buildTopicDraftMap({}));
  const [matchDrafts, setMatchDrafts] = useState<MatchSummary[]>([]);

  const bannedDeviceMap = useMemo(() => {
    const map = new Map<string, BannedDeviceRecord>();
    for (const rec of bannedDevices) {
      map.set(rec.deviceId, rec);
    }
    return map;
  }, [bannedDevices]);

  const loadDraftsForUser = useCallback((target: AccountUser) => {
    setUsernameDraft(target.username);
    setPasswordDraft('');
    setIsAdminDraft(Boolean(target.isAdmin));
    setBanReasonDraft(target.banReason || '');
    setStatsDraft({
      totalCorrect: String(target.stats.totalCorrect),
      totalWrong: String(target.stats.totalWrong),
      totalSkipped: String(target.stats.totalSkipped),
      totalTimeSec: String(Math.round((target.stats.totalTimeMs || 0) / 100) / 10),
      matchesPlayed: String(target.stats.matchesPlayed),
      soloMatches: String(target.stats.soloMatches),
      multiplayerMatches: String(target.stats.multiplayerMatches),
      bestScore: String(target.stats.bestScore),
      bestStreak: String(target.stats.bestStreak),
    });
    setTopicDrafts(buildTopicDraftMap(target.stats.topics || {}));
    setMatchDrafts(target.stats.recentMatches || []);
  }, []);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to load accounts.' });
        return;
      }
      const list = Array.isArray(data?.users) ? (data.users as AccountUser[]) : [];
      setAccounts(list);
      if (Array.isArray(data?.bannedDevices)) {
        setBannedDevices(data.bannedDevices as BannedDeviceRecord[]);
      }
      if (selectedId) {
        const refreshed = list.find((u) => u.id === selectedId);
        if (refreshed) {
          loadDraftsForUser(refreshed);
        } else {
          setSelectedId(null);
        }
      }
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error loading accounts.' });
    } finally {
      setLoading(false);
    }
  }, [authToken, loadDraftsForUser, myDeviceId, selectedId]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const selectedAccount = accounts.find((u) => u.id === selectedId) || null;

  const handleSelectAccount = (acc: AccountUser) => {
    if (selectedId === acc.id) {
      setSelectedId(null);
      setConfirmDeleteId(null);
      return;
    }
    setSelectedId(acc.id);
    setConfirmDeleteId(null);
    setStatusMsg(null);
    loadDraftsForUser(acc);
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
          isAdmin: newIsAdmin,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to create account.' });
        return;
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      if (Array.isArray(data?.bannedDevices)) {
        setBannedDevices(data.bannedDevices as BannedDeviceRecord[]);
      }
      if (data?.user) {
        const created = data.user as AccountUser;
        setSelectedId(created.id);
        loadDraftsForUser(created);
      }
      setNewUsername('');
      setNewPassword('');
      setNewIsAdmin(false);
      setShowCreateForm(false);
      setStatusMsg({ type: 'success', text: 'Account created.' });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error creating account.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const topicsPayload: Record<string, TopicStats> = {};
      for (const opMeta of OPERATION_CATALOG) {
        const row = topicDrafts[opMeta.id];
        topicsPayload[opMeta.id] = {
          correct: Math.max(0, Math.round(Number(row.correct || 0))),
          wrong: Math.max(0, Math.round(Number(row.wrong || 0))),
          skipped: Math.max(0, Math.round(Number(row.skipped || 0))),
          totalTimeMs: Math.max(0, Math.round((Number(row.timeSec || 0) || 0) * 1000)),
        };
      }

      const payload: Record<string, unknown> = {
        username: usernameDraft.trim(),
        isAdmin: isAdminDraft,
        stats: {
          totalCorrect: Math.max(0, Math.round(Number(statsDraft.totalCorrect || 0))),
          totalWrong: Math.max(0, Math.round(Number(statsDraft.totalWrong || 0))),
          totalSkipped: Math.max(0, Math.round(Number(statsDraft.totalSkipped || 0))),
          totalTimeMs: Math.max(0, Math.round((Number(statsDraft.totalTimeSec || 0) || 0) * 1000)),
          matchesPlayed: Math.max(0, Math.round(Number(statsDraft.matchesPlayed || 0))),
          soloMatches: Math.max(0, Math.round(Number(statsDraft.soloMatches || 0))),
          multiplayerMatches: Math.max(0, Math.round(Number(statsDraft.multiplayerMatches || 0))),
          bestScore: Math.max(0, Math.round(Number(statsDraft.bestScore || 0))),
          bestStreak: Math.max(0, Math.round(Number(statsDraft.bestStreak || 0))),
          topics: topicsPayload,
          recentMatches: matchDrafts,
        },
      };

      if (passwordDraft.length > 0) {
        payload.newPassword = passwordDraft;
      }

      const res = await fetch(`/api/admin/users/${encodeURIComponent(selectedAccount.id)}/update`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to update account.' });
        return;
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      if (Array.isArray(data?.bannedDevices)) {
        setBannedDevices(data.bannedDevices as BannedDeviceRecord[]);
      }
      if (data?.user) {
        const updated = data.user as AccountUser;
        loadDraftsForUser(updated);
        if (updated.id === currentUser.id && onCurrentUserUpdated) {
          onCurrentUserUpdated(updated);
        }
      }
      setStatusMsg({
        type: 'success',
        text: `Saved all changes for ${usernameDraft.trim()}.`,
      });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error updating account.' });
    } finally {
      setBusy(false);
    }
  };

  const handleResetTargetStats = async () => {
    if (!selectedAccount) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(selectedAccount.id)}/update`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ resetAll: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to reset stats.' });
        return;
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      if (Array.isArray(data?.bannedDevices)) {
        setBannedDevices(data.bannedDevices as BannedDeviceRecord[]);
      }
      if (data?.user) {
        const updated = data.user as AccountUser;
        loadDraftsForUser(updated);
        if (updated.id === currentUser.id && onCurrentUserUpdated) {
          onCurrentUserUpdated(updated);
        }
      }
      setStatusMsg({ type: 'success', text: `Reset all stats for ${selectedAccount.username}.` });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error resetting stats.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSessions = async (target: AccountUser) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/revoke-sessions`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to force sign out.' });
        return;
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      setStatusMsg({
        type: 'success',
        text: `Signed out ${target.username} (${data?.revokedCount ?? 0} active session(s) cleared).`,
      });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error revoking sessions.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAccountBan = async (
    target: AccountUser,
    shouldBan: boolean,
    reason?: string
  ) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/ban-account`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          banned: shouldBan,
          reason: reason?.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to update account ban.' });
        return;
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      if (Array.isArray(data?.bannedDevices)) {
        setBannedDevices(data.bannedDevices as BannedDeviceRecord[]);
      }
      if (data?.user && selectedId === target.id) {
        loadDraftsForUser(data.user as AccountUser);
      }
      setStatusMsg({
        type: 'success',
        text: shouldBan
          ? `Account ${target.username} banned (their device remains unbanned unless banned separately).`
          : `Account ${target.username} unbanned.`,
      });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error updating account ban.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDeviceBan = async (
    deviceId: string,
    shouldBan: boolean,
    lastUsername?: string,
    reason?: string
  ) => {
    const cleanId = deviceId.trim();
    if (!cleanId) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/bans/device', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          deviceId: cleanId,
          banned: shouldBan,
          lastUsername: lastUsername?.trim() || undefined,
          reason: reason?.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to update device ban.' });
        return;
      }
      if (Array.isArray(data?.bannedDevices)) {
        setBannedDevices(data.bannedDevices as BannedDeviceRecord[]);
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      setStatusMsg({
        type: 'success',
        text: shouldBan
          ? `Device ${cleanId} banned (user account remains unbanned unless banned separately).`
          : `Device ${cleanId} unbanned.`,
      });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error updating device ban.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualDeviceBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualDeviceId.trim()) return;
    await handleToggleDeviceBan(manualDeviceId.trim(), true, undefined, manualDeviceReason);
    setManualDeviceId('');
    setManualDeviceReason('');
  };

  const handleDeleteAccount = async (target: AccountUser) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': myDeviceId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStatusMsg({ type: 'error', text: data?.message || 'Unable to delete account.' });
        return;
      }
      if (Array.isArray(data?.users)) {
        setAccounts(data.users as AccountUser[]);
      }
      setConfirmDeleteId(null);
      if (selectedId === target.id) {
        setSelectedId(null);
      }
      setStatusMsg({ type: 'success', text: `Deleted account ${target.username}.` });
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error deleting account.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncTotalsFromTopics = () => {
    let sumCorrect = 0;
    let sumWrong = 0;
    let sumSkipped = 0;
    let sumTimeSec = 0;
    for (const opMeta of OPERATION_CATALOG) {
      const row = topicDrafts[opMeta.id];
      sumCorrect += Math.max(0, Math.round(Number(row.correct || 0)));
      sumWrong += Math.max(0, Math.round(Number(row.wrong || 0)));
      sumSkipped += Math.max(0, Math.round(Number(row.skipped || 0)));
      sumTimeSec += Math.max(0, Number(row.timeSec || 0) || 0);
    }
    setStatsDraft((prev) => ({
      ...prev,
      totalCorrect: String(sumCorrect),
      totalWrong: String(sumWrong),
      totalSkipped: String(sumSkipped),
      totalTimeSec: String(Math.round(sumTimeSec * 10) / 10),
    }));
  };

  const handleAddMatchDraft = () => {
    const entry: MatchSummary = {
      id: `admin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode: 'multiplayer',
      playedAt: Date.now(),
      score: 20,
      correct: 20,
      wrong: 0,
      skipped: 0,
      level: 8,
      durationSec: 60,
      operations: ['add', 'multiply'],
    };
    setMatchDrafts((prev) => [entry, ...prev].slice(0, 20));
  };

  const filteredAccounts = accounts.filter((acc) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return acc.username.toLowerCase().includes(q) || acc.id.toLowerCase().includes(q);
  });

  return (
    <section
      id="admin-accounts-manager"
      className="rounded-2xl border border-amber-200 bg-white p-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)] space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600">
            <Users className="h-4 w-4" />
            <span>All Accounts Manager ({accounts.length})</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            View, edit usernames, reset passwords, grant or remove Admin Mode, adjust any stats or match history, force sign out, or delete any account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FACC15] px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-[#FDE047] transition-colors shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showCreateForm ? 'Close New Account' : 'Create Account'}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={fetchAccounts}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            statusMsg.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateAccount}
          className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 grid grid-cols-1 gap-3 sm:grid-cols-12 items-end"
        >
          <label className="sm:col-span-4 space-y-1">
            <span className="block text-[11px] font-semibold text-slate-700">Username</span>
            <input
              type="text"
              maxLength={20}
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="3–20 characters"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-400 focus:outline-none"
            />
          </label>
          <label className="sm:col-span-4 space-y-1">
            <span className="block text-[11px] font-semibold text-slate-700">Password</span>
            <input
              type="password"
              maxLength={128}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-400 focus:outline-none"
            />
          </label>
          <label className="sm:col-span-2 flex items-center gap-2 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newIsAdmin}
              onChange={(e) => setNewIsAdmin(e.target.checked)}
              className="accent-amber-500 h-4 w-4"
            />
            <span>Admin</span>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="sm:col-span-2 rounded-lg bg-sky-500 px-3 py-2 text-xs font-extrabold text-white hover:bg-sky-600 disabled:opacity-60 shadow-2xs"
          >
            Create
          </button>
        </form>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search accounts by username..."
          className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] py-2.5 pl-9 pr-4 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
        />
      </div>

      {/* Separate Banned Devices Registry */}
      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600">
              <MonitorOff className="h-3.5 w-3.5" />
              <span>Banned Devices ({bannedDevices.length})</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Device bans and account bans are completely separate: banning a device locks that browser/device even as a guest, without banning the account. Banning an account blocks only that account.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            This Device: {myDeviceId.slice(0, 12)}…
          </span>
        </div>

        <form onSubmit={handleManualDeviceBan} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
          <input
            type="text"
            maxLength={80}
            value={manualDeviceId}
            onChange={(e) => setManualDeviceId(e.target.value)}
            placeholder="Paste device ID to ban (8–80 chars)"
            className="sm:col-span-5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:outline-none"
          />
          <input
            type="text"
            maxLength={160}
            value={manualDeviceReason}
            onChange={(e) => setManualDeviceReason(e.target.value)}
            placeholder="Optional reason"
            className="sm:col-span-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !manualDeviceId.trim()}
            className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
          >
            <Ban className="h-3.5 w-3.5" />
            <span>Ban Device ID</span>
          </button>
        </form>

        {bannedDevices.length > 0 ? (
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {bannedDevices.map((rec) => (
              <div
                key={rec.deviceId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-slate-900 truncate">
                    {rec.deviceId}
                    {rec.lastUsername && (
                      <span className="ml-2 font-sans text-slate-600">
                        · last user: {rec.lastUsername}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {rec.reason ? `${rec.reason} · ` : ''}
                    Banned {new Date(rec.bannedAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleDeviceBan(rec.deviceId, false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <MonitorCheck className="h-3.5 w-3.5" />
                  <span>Unban Device</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500">No banned devices right now.</div>
        )}
      </div>

      {loading && accounts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-500">
          Loading accounts…
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-500">
          No matching accounts found.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-[#F8FAFC]">
          {filteredAccounts.map((acc) => {
            const isSelected = selectedId === acc.id;
            const isSelf = acc.id === currentUser.id;
            const lastDev = acc.lastDeviceId;
            const isLastDevBanned = Boolean(lastDev && bannedDeviceMap.has(lastDev));
            const isLastDevMine = Boolean(lastDev && lastDev === myDeviceId);
            return (
              <div key={acc.id} className="p-3.5 sm:px-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-slate-900 truncate">{acc.username}</span>
                      {isSelf && (
                        <span className="text-xs font-semibold text-sky-600">(You)</span>
                      )}
                      {acc.isAdmin && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Admin</span>
                        </span>
                      )}
                      {acc.banned && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600">
                          <UserX className="h-3.5 w-3.5" />
                          <span>Account Banned</span>
                        </span>
                      )}
                      {isLastDevBanned && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-orange-600">
                          <MonitorOff className="h-3.5 w-3.5" />
                          <span>Device Banned</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                      {acc.stats.totalCorrect} right · {acc.stats.totalWrong} wrong ·{' '}
                      {acc.stats.matchesPlayed} matches · best {acc.stats.bestScore} pts
                      {lastDev ? ` · device ${lastDev.slice(0, 10)}…` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectAccount(acc)}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        isSelected
                          ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <UserCog className="h-3.5 w-3.5" />
                      <span>{isSelected ? 'Close Editor' : 'View / Edit'}</span>
                    </button>

                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleAccountBan(acc, !acc.banned)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap ${
                            acc.banned
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          }`}
                        >
                          {acc.banned ? (
                            <UserCheck className="h-3.5 w-3.5" />
                          ) : (
                            <UserX className="h-3.5 w-3.5" />
                          )}
                          <span>{acc.banned ? 'Unban Account' : 'Ban Account'}</span>
                        </button>

                        {lastDev && !isLastDevMine && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleToggleDeviceBan(lastDev, !isLastDevBanned, acc.username)
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap ${
                              isLastDevBanned
                                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100'
                            }`}
                          >
                            {isLastDevBanned ? (
                              <MonitorCheck className="h-3.5 w-3.5" />
                            ) : (
                              <MonitorOff className="h-3.5 w-3.5" />
                            )}
                            <span>{isLastDevBanned ? 'Unban Device' : 'Ban Device'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRevokeSessions(acc)}
                          title="Force sign out all sessions"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-60"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Sign Out</span>
                        </button>

                        {confirmDeleteId === acc.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteAccount(acc)}
                              className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-rose-700"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(acc.id)}
                            aria-label={`Delete ${acc.username}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100 disabled:opacity-60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {isSelected && selectedAccount && (
                  <form
                    onSubmit={handleSaveAccount}
                    className="mt-4 border-t border-slate-200 pt-4 space-y-4"
                  >
                    {/* Identity, Password & Role */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
                      <label className="space-y-1">
                        <span className="block text-[11px] font-semibold text-slate-700">
                          Username
                        </span>
                        <input
                          type="text"
                          maxLength={20}
                          required
                          value={usernameDraft}
                          onChange={(e) => setUsernameDraft(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="block text-[11px] font-semibold text-slate-700">
                          Set New Password (optional)
                        </span>
                        <input
                          type="password"
                          maxLength={128}
                          value={passwordDraft}
                          onChange={(e) => setPasswordDraft(e.target.value)}
                          placeholder="Leave blank to keep current"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:outline-none"
                        />
                      </label>

                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <span className="text-xs font-semibold text-slate-700">Admin Powers</span>
                        <button
                          type="button"
                          onClick={() => setIsAdminDraft((prev) => !prev)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                            isAdminDraft
                              ? 'bg-[#FACC15] text-slate-950'
                              : 'border border-slate-200 bg-[#F8FAFC] text-slate-600'
                          }`}
                        >
                          {isAdminDraft ? (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Enabled</span>
                            </>
                          ) : (
                            <>
                              <ShieldOff className="h-3.5 w-3.5" />
                              <span>Disabled</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Separate Account Ban & Known Devices Panel */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          Account Ban &amp; Known Devices (Independent Controls)
                        </span>
                        <input
                          type="text"
                          maxLength={160}
                          value={banReasonDraft}
                          onChange={(e) => setBanReasonDraft(e.target.value)}
                          placeholder="Optional ban reason..."
                          className="w-full sm:w-64 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">Account Status: </span>
                          <span className={acc.banned ? 'font-bold text-rose-600' : 'font-bold text-emerald-600'}>
                            {acc.banned ? 'Banned' : 'Active'}
                          </span>
                          {acc.banned && acc.banReason && (
                            <span className="ml-2 text-slate-500">({acc.banReason})</span>
                          )}
                        </div>
                        {!isSelf ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleAccountBan(acc, !acc.banned, banReasonDraft)}
                            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-60 ${
                              acc.banned
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            {acc.banned ? (
                              <UserCheck className="h-3.5 w-3.5" />
                            ) : (
                              <UserX className="h-3.5 w-3.5" />
                            )}
                            <span>{acc.banned ? 'Unban Account' : 'Ban Account Only'}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            Cannot ban your own account
                          </span>
                        )}
                      </div>

                      <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-600">
                          Known Devices ({acc.knownDevices?.length ?? (acc.lastDeviceId ? 1 : 0)})
                        </div>
                        {(() => {
                          const devices = Array.from(
                            new Set([
                              ...(acc.lastDeviceId ? [acc.lastDeviceId] : []),
                              ...(acc.knownDevices || []),
                            ])
                          );
                          if (devices.length === 0) {
                            return (
                              <div className="text-[11px] text-slate-500">
                                No device IDs recorded for this account yet.
                              </div>
                            );
                          }
                          return (
                            <div className="space-y-1.5">
                              {devices.map((devId) => {
                                const devBanned = bannedDeviceMap.has(devId);
                                const isMine = devId === myDeviceId;
                                return (
                                  <div
                                    key={devId}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-2 text-xs"
                                  >
                                    <div className="min-w-0 font-mono text-[11px] text-slate-700 truncate">
                                      <span>{devId}</span>
                                      {devId === acc.lastDeviceId && (
                                        <span className="ml-2 font-sans text-amber-600">
                                          · Last Used
                                        </span>
                                      )}
                                      {isMine && (
                                        <span className="ml-2 font-sans text-sky-600">
                                          · Current Admin Device
                                        </span>
                                      )}
                                      <span
                                        className={`ml-2 font-sans font-bold ${
                                          devBanned ? 'text-orange-600' : 'text-emerald-600'
                                        }`}
                                      >
                                        · {devBanned ? 'Device Banned' : 'Allowed'}
                                      </span>
                                    </div>
                                    {!isMine && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          handleToggleDeviceBan(
                                            devId,
                                            !devBanned,
                                            acc.username,
                                            banReasonDraft
                                          )
                                        }
                                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 whitespace-nowrap ${
                                          devBanned
                                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                            : 'border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100'
                                        }`}
                                      >
                                        {devBanned ? (
                                          <MonitorCheck className="h-3 w-3" />
                                        ) : (
                                          <MonitorOff className="h-3 w-3" />
                                        )}
                                        <span>{devBanned ? 'Unban Device' : 'Ban Device Only'}</span>
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* All 9 Lifetime Stats */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                      {(
                        [
                          ['totalCorrect', 'Correct Answers', '1'],
                          ['totalWrong', 'Wrong Answers', '1'],
                          ['totalSkipped', 'Skipped', '1'],
                          ['totalTimeSec', 'Total Time (sec)', '0.1'],
                          ['matchesPlayed', 'Matches Played', '1'],
                          ['soloMatches', 'Solo Matches', '1'],
                          ['multiplayerMatches', 'Online Matches', '1'],
                          ['bestScore', 'Best Score', '1'],
                          ['bestStreak', 'Best Streak', '1'],
                        ] as const
                      ).map(([field, label, stepVal]) => (
                        <label key={field} className="space-y-1">
                          <span className="block text-[11px] font-medium text-slate-600">{label}</span>
                          <input
                            type="number"
                            min={0}
                            step={stepVal}
                            value={statsDraft[field]}
                            onChange={(e) => {
                              const val = e.target.value;
                              setStatsDraft((prev) => ({ ...prev, [field]: val }));
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    {/* Topic Breakdown */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700">
                          Per-Topic Stats for {acc.username}
                        </span>
                        <button
                          type="button"
                          onClick={handleSyncTotalsFromTopics}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          Sync Totals from Topics
                        </button>
                      </div>

                      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-2.5">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="py-1.5 pr-2 font-semibold">Topic</th>
                              <th className="py-1.5 px-1.5 font-semibold">Correct</th>
                              <th className="py-1.5 px-1.5 font-semibold">Wrong</th>
                              <th className="py-1.5 px-1.5 font-semibold">Skipped</th>
                              <th className="py-1.5 pl-1.5 font-semibold">Time (sec)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {OPERATION_CATALOG.map((op) => {
                              const row = topicDrafts[op.id];
                              return (
                                <tr key={op.id}>
                                  <td className="py-1.5 pr-2 font-semibold text-slate-900 whitespace-nowrap">
                                    {op.label}
                                  </td>
                                  {(
                                    [
                                      ['correct', '1'],
                                      ['wrong', '1'],
                                      ['skipped', '1'],
                                      ['timeSec', '0.1'],
                                    ] as const
                                  ).map(([sub, stepVal]) => (
                                    <td key={sub} className="py-1 px-1">
                                      <input
                                        type="number"
                                        min={0}
                                        step={stepVal}
                                        value={row[sub]}
                                        onChange={(e) => {
                                          const v = e.target.value;
                                          setTopicDrafts((prev) => ({
                                            ...prev,
                                            [op.id]: { ...prev[op.id], [sub]: v },
                                          }));
                                        }}
                                        className="w-20 rounded border border-slate-200 bg-[#F8FAFC] px-2 py-1 font-mono text-xs font-bold text-slate-900"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Match History */}
                    <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700">
                          Match History ({matchDrafts.length})
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleAddMatchDraft}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Add Match</span>
                          </button>
                          {matchDrafts.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setMatchDrafts([])}
                              className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {matchDrafts.length > 0 && (
                        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                          {matchDrafts.map((m, idx) => (
                            <div
                              key={m.id}
                              className="grid grid-cols-2 gap-1.5 rounded border border-slate-200 bg-[#F8FAFC] p-2 sm:grid-cols-8 items-end"
                            >
                              <select
                                value={m.mode}
                                onChange={(e) => {
                                  const nextMode = e.target.value as MatchSummary['mode'];
                                  setMatchDrafts((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, mode: nextMode } : item
                                    )
                                  );
                                }}
                                className="sm:col-span-2 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                              >
                                <option value="multiplayer">Online</option>
                                <option value="solo">Solo</option>
                                <option value="personal">Personal</option>
                              </select>
                              {(
                                [
                                  ['score', 'Score', -1000000],
                                  ['correct', 'Right', 0],
                                  ['wrong', 'Wrong', 0],
                                  ['level', 'Lv', 1],
                                  ['durationSec', 'Sec', 15],
                                ] as const
                              ).map(([field, label, minVal]) => (
                                <label key={field} className="space-y-0.5">
                                  <span className="block text-[10px] text-slate-500">{label}</span>
                                  <input
                                    type="number"
                                    min={minVal}
                                    value={m[field]}
                                    onChange={(e) => {
                                      const num = Math.round(Number(e.target.value) || 0);
                                      setMatchDrafts((prev) =>
                                        prev.map((item, i) =>
                                          i === idx ? { ...item, [field]: num } : item
                                        )
                                      );
                                    }}
                                    className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-xs font-bold text-slate-900"
                                  />
                                </label>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  setMatchDrafts((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="inline-flex items-center justify-center rounded border border-slate-200 bg-white py-1 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleResetTargetStats}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset Account Stats</span>
                      </button>

                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#FACC15] px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-[#FDE047] disabled:opacity-60 shadow-xs"
                      >
                        {busy ? 'Saving…' : `Save ${acc.username}`}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
