import { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Wallet,
  ShieldCheck,
  Search,
  Plus,
  Copy,
  Check,
  KeyRound,
  Coins,
  Edit3,
  Power,
  RefreshCw,
  Sliders,
  ChevronLeft,
  ChevronRight,
  Link2,
  X,
  Activity,
  Globe,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Store,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

function formatPts(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString('en-IN');
}

function buildReferralUrl(code: string): string {
  if (typeof window === 'undefined') return `/?ref=${encodeURIComponent(code)}`;
  return `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
}

// ============================================================================
// 1. SUPERADMIN PLATFORM OVERVIEW
// ============================================================================
interface SuperAdminOverviewData {
  adminStats: {
    totalAdmins: number;
    activeAdmins: number;
    disabledAdmins: number;
    totalAllocatedPoints: number;
    totalUsedPoints: number;
    totalAvailablePoints: number;
  };
  userStats: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    referredUsers: number;
    totalWalletBalance: number;
    totalHeldPoints: number;
  };
  depositStats: {
    totalCount: number;
    pendingCount: number;
    pendingAmount: number;
    completedTotal: number;
  };
  withdrawalStats: {
    totalCount: number;
    pendingCount: number;
    pendingAmount: number;
    approvedTotal: number;
  };
  marketStats: {
    totalMarkets: number;
    enabledMarkets: number;
    starlineMarkets: number;
  };
  betStats: {
    totalBets: number;
    pendingBets: number;
    totalStake: number;
    totalPayout: number;
  };
  recentAllocations: Array<{
    id: number;
    reference_id: string;
    admin_id: number;
    admin_name: string;
    admin_public_id: string;
    admin_referral_code: string | null;
    superadmin_name: string;
    amount_points: number;
    allocated_before: number;
    allocated_after: number;
    note: string;
    created_at: string;
  }>;
  recentLedger: Array<{
    id: number;
    reference_id: string;
    user_name: string;
    user_public_id: string;
    admin_name: string | null;
    entry_type: string;
    amount_points: number;
    balance_after: number;
    created_at: string;
  }>;
  serverTime: { dateStr: string; timeLabel: string };
}

export function SuperAdminOverviewPanel({
  onJumpToAdmins,
  onJumpToConfig,
}: {
  onJumpToAdmins: () => void;
  onJumpToConfig: () => void;
}) {
  const [data, setData] = useState<SuperAdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SuperAdminOverviewData>('/api/superadmin/overview', { auth: 'admin' });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load SuperAdmin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return <div className="h-64 rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] animate-pulse" />;
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 p-5 text-sm text-[var(--pm-danger)] flex items-center justify-between gap-4">
        <span>{error}</span>
        <button
          type="button"
          onClick={load}
          className="h-9 px-3 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text)]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { adminStats, userStats, depositStats, withdrawalStats, marketStats, betStats } = data;
  const utilizationPct =
    adminStats.totalAllocatedPoints > 0
      ? Math.min(100, Math.round((adminStats.totalUsedPoints / adminStats.totalAllocatedPoints) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-[var(--pm-text)]">
            SuperAdmin Control Center
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-0.5 font-mono-num">
            Platform IST {data.serverTime.dateStr} · {data.serverTime.timeLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onJumpToAdmins}
            className="h-10 px-4 pm-themed-btn gold-surface-btn text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Manage Admins</span>
          </button>
          <button
            type="button"
            onClick={onJumpToConfig}
            className="h-10 px-3.5 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] inline-flex items-center gap-1.5"
          >
            <Sliders className="w-3.5 h-3.5 text-[var(--pm-accent-bright)]" />
            <span>Platform Config</span>
          </button>
          <button
            type="button"
            onClick={load}
            className="h-10 w-10 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)]"
            aria-label="Refresh overview"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Admin Network</span>
            <ShieldCheck className="w-4 h-4 text-[var(--pm-accent-bright)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
            {formatPts(adminStats.totalAdmins)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)] font-mono-num">
            {formatPts(adminStats.activeAdmins)} active · {formatPts(adminStats.disabledAdmins)} disabled
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Admin Point Pool</span>
            <Coins className="w-4 h-4 text-[var(--pm-accent-bright)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-accent-bright)]">
            {formatPts(adminStats.totalAvailablePoints)}{' '}
            <span className="text-xs font-medium text-[var(--pm-text-muted)]">avail</span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--pm-bg-alt)] overflow-hidden">
            <div
              className="h-full bg-[var(--pm-accent)] rounded-full transition-all"
              style={{ width: `${utilizationPct}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)] font-mono-num">
            Used {formatPts(adminStats.totalUsedPoints)} / {formatPts(adminStats.totalAllocatedPoints)} pts
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Players & Referrals</span>
            <Users className="w-4 h-4 text-[var(--pm-success)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
            {formatPts(userStats.totalUsers)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)] font-mono-num">
            {formatPts(userStats.referredUsers)} referred · {formatPts(userStats.blockedUsers)} blocked
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Player Wallets & Holds</span>
            <Wallet className="w-4 h-4 text-[var(--pm-accent-bright)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
            {formatPts(userStats.totalWalletBalance)} pts
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)] font-mono-num">
            Held: {formatPts(userStats.totalHeldPoints)} pts
          </div>
        </div>
      </div>

      {/* Secondary Operations Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--pm-text-muted)]">Deposits Queue</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-success)]">
              {formatPts(depositStats.completedTotal)} pts
            </div>
            <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num">
              {formatPts(depositStats.pendingCount)} pending ({formatPts(depositStats.pendingAmount)} pts)
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-[var(--pm-success)] shrink-0" />
        </div>

        <div className="rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--pm-text-muted)]">Withdrawals Queue</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-danger)]">
              {formatPts(withdrawalStats.pendingCount)} pending
            </div>
            <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num">
              {formatPts(withdrawalStats.pendingAmount)} pts held · {formatPts(withdrawalStats.approvedTotal)} approved
            </div>
          </div>
          <Clock className="w-5 h-5 text-[var(--pm-danger)] shrink-0" />
        </div>

        <div className="rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--pm-text-muted)]">Markets & Bets</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-text)]">
              {formatPts(marketStats.enabledMarkets)} / {formatPts(marketStats.totalMarkets)} active
            </div>
            <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num">
              {formatPts(betStats.totalBets)} bets · Stake {formatPts(betStats.totalStake)} pts
            </div>
          </div>
          <Store className="w-5 h-5 text-[var(--pm-accent-bright)] shrink-0" />
        </div>
      </div>

      {/* Recent Allocations + Recent Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 luxury-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--pm-border)] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--pm-text)]">Recent Admin Point Allocations</h2>
            <button
              type="button"
              onClick={onJumpToAdmins}
              className="text-xs font-semibold text-[var(--pm-accent-bright)] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Admin</th>
                  <th className="py-2.5 px-4 font-medium">Note</th>
                  <th className="py-2.5 px-4 font-medium text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pm-border)]">
                {data.recentAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-[var(--pm-text-muted)]">
                      No point allocations recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.recentAllocations.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[var(--pm-text)]">{row.admin_name}</div>
                        <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                          {row.admin_referral_code || row.admin_public_id}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-[var(--pm-text-secondary)] max-w-[180px] truncate">
                        {row.note}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--pm-success)]">
                        +{formatPts(row.amount_points)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 luxury-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--pm-border)] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--pm-text)]">Recent Platform Transactions</h2>
            <Activity className="w-4 h-4 text-[var(--pm-text-muted)]" />
          </div>
          <div className="divide-y divide-[var(--pm-border)] max-h-80 overflow-y-auto">
            {data.recentLedger.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--pm-text-muted)]">
                No ledger entries recorded yet.
              </div>
            ) : (
              data.recentLedger.map((entry) => (
                <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--pm-text)] truncate">
                      {entry.user_name} · {entry.entry_type.replace(/_/g, ' ')}
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)] truncate">
                      {entry.reference_id}
                      {entry.admin_name ? ` · Admin: ${entry.admin_name}` : ''}
                    </div>
                  </div>
                  <div
                    className={`font-mono-num font-semibold shrink-0 ${
                      entry.amount_points >= 0 ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'
                    }`}
                  >
                    {entry.amount_points >= 0 ? '+' : ''}
                    {formatPts(entry.amount_points)} pts
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. SUPERADMIN — ADMIN MANAGEMENT & POINT ALLOCATION HISTORY
// ============================================================================
interface AdminRow {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  role: string;
  is_active: number;
  referral_code: string | null;
  allocated_points: number;
  used_points: number;
  available_points: number;
  min_bet_points: number;
  max_bet_points: number;
  user_count: number;
  created_at: string;
}

interface AllocationRow {
  id: number;
  reference_id: string;
  admin_id: number;
  admin_name: string;
  admin_public_id: string;
  admin_referral_code: string | null;
  superadmin_name: string;
  amount_points: number;
  allocated_before: number;
  allocated_after: number;
  note: string;
  created_at: string;
}

export function SuperAdminAdminsPanel() {
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL');
  const [page, setPage] = useState(1);
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Allocation history state
  const [allocQ, setAllocQ] = useState('');
  const [allocPage, setAllocPage] = useState(1);
  const [allocations, setAllocations] = useState<AllocationRow[]>([]);
  const [allocPagination, setAllocPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cPassword, setCPassword] = useState('');
  const [cMinBet, setCMinBet] = useState('10');
  const [cMaxBet, setCMaxBet] = useState('50000');
  const [cInitialPoints, setCInitialPoints] = useState('0');
  const [cInitialNote, setCInitialNote] = useState('Initial point allocation');
  const [submitting, setSubmitting] = useState(false);

  const [allocTarget, setAllocTarget] = useState<AdminRow | null>(null);
  const [allocAmount, setAllocAmount] = useState('10000');
  const [allocNote, setAllocNote] = useState('');

  const [editTarget, setEditTarget] = useState<AdminRow | null>(null);
  const [eName, setEName] = useState('');
  const [eMobile, setEMobile] = useState('');
  const [eMinBet, setEMinBet] = useState('10');
  const [eMaxBet, setEMaxBet] = useState('50000');
  const [eActive, setEActive] = useState(true);

  const [resetTarget, setResetTarget] = useState<AdminRow | null>(null);
  const [rPassword, setRPassword] = useState('');
  const [rReason, setRReason] = useState('');

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q,
        status: statusFilter,
        page: String(page),
        pageSize: '10',
      });
      const res = await apiRequest<{
        admins: AdminRow[];
        pagination: { page: number; pageSize: number; total: number; totalPages: number };
      }>(`/api/superadmin/admins?${params.toString()}`, { auth: 'admin' });
      setAdmins(res.admins);
      setPagination(res.pagination);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load admins.' });
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, page]);

  const loadAllocations = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        q: allocQ,
        page: String(allocPage),
        pageSize: '10',
      });
      const res = await apiRequest<{
        allocations: AllocationRow[];
        pagination: { page: number; pageSize: number; total: number; totalPages: number };
      }>(`/api/superadmin/allocations?${params.toString()}`, { auth: 'admin' });
      setAllocations(res.allocations);
      setAllocPagination(res.pagination);
    } catch {
      // handled silently
    }
  }, [allocQ, allocPage]);

  useEffect(() => {
    loadAdmins();
  }, [loadAdmins]);

  useEffect(() => {
    loadAllocations();
  }, [loadAllocations]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        admin: { name: string; referralCode: string; publicId: string };
      }>('/api/superadmin/admins', {
        method: 'POST',
        auth: 'admin',
        body: {
          name: cName.trim(),
          mobile: cMobile.replace(/\D/g, ''),
          password: cPassword,
          minBetPoints: Number(cMinBet),
          maxBetPoints: Number(cMaxBet),
          initialPoints: Number(cInitialPoints) || 0,
          initialNote: cInitialNote.trim(),
        },
      });
      setCreateOpen(false);
      setCName('');
      setCMobile('');
      setCPassword('');
      setCInitialPoints('0');
      setFeedback({
        type: 'ok',
        text: `Admin ${res.admin.name} (${res.admin.publicId}) created. Unique Referral Code: ${res.admin.referralCode}`,
      });
      setPage(1);
      await Promise.all([loadAdmins(), loadAllocations()]);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not create admin.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllocatePoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        allocation: { referenceId: string; allocatedAfter: number; availablePoints: number };
      }>(`/api/superadmin/admins/${allocTarget.id}/allocate-points`, {
        method: 'POST',
        auth: 'admin',
        body: { amountPoints: Number(allocAmount), note: allocNote.trim() },
      });
      setFeedback({
        type: 'ok',
        text: `Allocated +${formatPts(Number(allocAmount))} pts to ${allocTarget.name} (Ref: ${res.allocation.referenceId}). New Available: ${formatPts(res.allocation.availablePoints)} pts.`,
      });
      setAllocTarget(null);
      setAllocNote('');
      await Promise.all([loadAdmins(), loadAllocations()]);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Point allocation failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (adm: AdminRow) => {
    setEditTarget(adm);
    setEName(adm.name);
    setEMobile(adm.mobile);
    setEMinBet(String(adm.min_bet_points));
    setEMaxBet(String(adm.max_bet_points));
    setEActive(Boolean(adm.is_active));
  };

  const handleUpdateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/superadmin/admins/${editTarget.id}`, {
        method: 'PUT',
        auth: 'admin',
        body: {
          name: eName.trim(),
          mobile: eMobile.replace(/\D/g, ''),
          minBetPoints: Number(eMinBet),
          maxBetPoints: Number(eMaxBet),
          isActive: eActive,
        },
      });
      setFeedback({ type: 'ok', text: `Updated Admin account ${eName.trim()}.` });
      setEditTarget(null);
      await loadAdmins();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not update admin.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickToggleActive = async (adm: AdminRow) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/superadmin/admins/${adm.id}`, {
        method: 'PUT',
        auth: 'admin',
        body: { isActive: !adm.is_active },
      });
      setFeedback({
        type: 'ok',
        text: `${adm.name} has been ${adm.is_active ? 'disabled and signed out' : 're-enabled'}.`,
      });
      await loadAdmins();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not change status.' });
    }
  };

  const handleResetCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/superadmin/admins/${resetTarget.id}/reset-credentials`, {
        method: 'POST',
        auth: 'admin',
        body: { newPassword: rPassword, reason: rReason.trim() },
      });
      setFeedback({ type: 'ok', text: res.message });
      setResetTarget(null);
      setRPassword('');
      setRReason('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Credential reset failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-[var(--pm-text)]">
            Admin Accounts &amp; Point Allocations
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
            Create tenant Admins with unique referral codes, allocate points, set bet limits, and reset credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-10 px-4 pm-themed-btn gold-surface-btn text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Create Admin</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
              : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss message">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[var(--pm-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, mobile, ID, or referral code..."
            className="w-full h-10 pl-10 pr-4 rounded-xl pm-input text-xs"
          />
        </div>
        <div className="inline-flex p-1 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)]">
          {(['ALL', 'ACTIVE', 'DISABLED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                  : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Admins Directory Table */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="py-3 px-4 font-medium">Admin</th>
                <th className="py-3 px-4 font-medium">Referral Code</th>
                <th className="py-3 px-4 font-medium text-right">Users</th>
                <th className="py-3 px-4 font-medium text-right">Allocated / Used / Avail</th>
                <th className="py-3 px-4 font-medium text-right">Bet Limits</th>
                <th className="py-3 px-4 font-medium text-center">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {loading && admins.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--pm-text-muted)]">
                    Loading admins...
                  </td>
                </tr>
              ) : admins.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--pm-text-muted)]">
                    No Admin accounts found. Create your first Admin to generate a unique referral code.
                  </td>
                </tr>
              ) : (
                admins.map((adm) => (
                  <tr key={adm.id} className="hover:bg-[var(--pm-bg-alt)]/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--pm-text)]">{adm.name}</div>
                      <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                        {adm.public_id} · +91 {adm.mobile}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {adm.referral_code ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num font-semibold text-[var(--pm-accent-bright)]">
                            {adm.referral_code}
                          </span>
                          <button
                            type="button"
                            title="Copy referral code"
                            onClick={() => handleCopy(`code-${adm.id}`, adm.referral_code!)}
                            className="p-1 rounded-md hover:bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]"
                          >
                            {copiedKey === `code-${adm.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[var(--pm-success)]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            title="Copy registration referral link"
                            onClick={() => handleCopy(`link-${adm.id}`, buildReferralUrl(adm.referral_code!))}
                            className="p-1 rounded-md hover:bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]"
                          >
                            {copiedKey === `link-${adm.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[var(--pm-success)]" />
                            ) : (
                              <Link2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[var(--pm-text-muted)]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[var(--pm-text)]">
                      {formatPts(adm.user_count)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">
                      <div className="font-semibold text-[var(--pm-success)]">
                        {formatPts(adm.available_points)} avail
                      </div>
                      <div className="text-[11px] text-[var(--pm-text-muted)]">
                        {formatPts(adm.allocated_points)} alloc · {formatPts(adm.used_points)} used
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-[var(--pm-text-secondary)]">
                      {formatPts(adm.min_bet_points)} – {formatPts(adm.max_bet_points)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          adm.is_active
                            ? 'bg-[var(--pm-success-soft)] text-[var(--pm-success)]'
                            : 'bg-[var(--pm-danger-soft)] text-[var(--pm-danger)]'
                        }`}
                      >
                        {adm.is_active ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAllocTarget(adm);
                            setAllocAmount('10000');
                            setAllocNote('');
                          }}
                          className="h-8 px-2.5 rounded-lg bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Coins className="w-3.5 h-3.5" />
                          <span>Allocate</span>
                        </button>
                        <button
                          type="button"
                          title="Edit Admin"
                          onClick={() => openEditModal(adm)}
                          className="h-8 w-8 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Reset Credentials"
                          onClick={() => {
                            setResetTarget(adm);
                            setRPassword('');
                            setRReason('');
                          }}
                          className="h-8 w-8 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-accent-bright)]"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title={adm.is_active ? 'Disable Admin' : 'Enable Admin'}
                          onClick={() => handleQuickToggleActive(adm)}
                          className={`h-8 w-8 rounded-lg border flex items-center justify-center ${
                            adm.is_active
                              ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                              : 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[var(--pm-border)] flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
          <span className="font-mono-num">
            Total {pagination.total} admins · Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] disabled:opacity-40 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="h-8 px-2.5 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] disabled:opacity-40 inline-flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Allocation History Table */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--pm-text)]">Point Allocation History</h2>
            <p className="text-[11px] text-[var(--pm-text-muted)]">
              Immutable audit log of all points allocated by SuperAdmin to Admins.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--pm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={allocQ}
              onChange={(e) => {
                setAllocQ(e.target.value);
                setAllocPage(1);
              }}
              placeholder="Filter reference, admin, note..."
              className="w-full h-9 pl-9 pr-3 rounded-xl pm-input text-xs"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Reference</th>
                <th className="py-2.5 px-4 font-medium">Admin</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                <th className="py-2.5 px-4 font-medium text-right">Pool Change</th>
                <th className="py-2.5 px-4 font-medium">Note</th>
                <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {allocations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--pm-text-muted)]">
                    No allocation entries match your filter.
                  </td>
                </tr>
              ) : (
                allocations.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 px-4 font-mono-num text-[var(--pm-text-secondary)]">
                      {a.reference_id}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[var(--pm-text)]">{a.admin_name}</div>
                      <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                        {a.admin_referral_code || a.admin_public_id}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--pm-success)]">
                      +{formatPts(a.amount_points)} pts
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--pm-text-secondary)]">
                      {formatPts(a.allocated_before)} → {formatPts(a.allocated_after)}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--pm-text-secondary)] max-w-xs truncate">{a.note}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--pm-text-muted)] whitespace-nowrap">
                      {a.created_at}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-[var(--pm-border)] flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
          <span className="font-mono-num">
            {allocPagination.total} records · Page {allocPagination.page} of {allocPagination.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={allocPage <= 1}
              onClick={() => setAllocPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={allocPage >= allocPagination.totalPages}
              onClick={() => setAllocPage((p) => Math.min(allocPagination.totalPages, p + 1))}
              className="h-8 px-2.5 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* CREATE ADMIN MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAdmin}
            className="w-full max-w-lg luxury-card rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--pm-border)]">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">Create New Admin</h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close modal">
                <X className="w-5 h-5 text-[var(--pm-text-muted)]" />
              </button>
            </div>
            <p className="text-xs text-[var(--pm-text-muted)]">
              A unique referral code will be generated automatically. This Admin will only see and manage players who
              register with their referral code.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Admin Name *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. Mumbai Desk Admin"
                  className="w-full h-10 px-3 rounded-xl pm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                  Mobile Number (10 digits) *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={10}
                  value={cMobile}
                  onChange={(e) => setCMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                  Password (min 8 chars) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={cPassword}
                  onChange={(e) => setCPassword(e.target.value)}
                  placeholder="Strong password (stored with scrypt hash)"
                  className="w-full h-10 px-3 rounded-xl pm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Min Bet Points</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={cMinBet}
                  onChange={(e) => setCMinBet(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Max Bet Points</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={cMaxBet}
                  onChange={(e) => setCMaxBet(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                  Initial Points (Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={cInitialPoints}
                  onChange={(e) => setCInitialPoints(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Allocation Note</label>
                <input
                  type="text"
                  value={cInitialNote}
                  onChange={(e) => setCInitialNote(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl pm-input text-xs"
                />
              </div>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="h-10 px-4 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? 'Creating...' : 'Create Admin & Generate Code'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ALLOCATE POINTS MODAL */}
      {allocTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleAllocatePoints} className="w-full max-w-md luxury-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--pm-border)]">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">Allocate Points</h3>
              <button type="button" onClick={() => setAllocTarget(null)}>
                <X className="w-5 h-5 text-[var(--pm-text-muted)]" />
              </button>
            </div>
            <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-3 text-xs space-y-1">
              <div className="font-semibold text-[var(--pm-text)]">
                {allocTarget.name} ({allocTarget.public_id})
              </div>
              <div className="font-mono-num text-[var(--pm-text-muted)]">
                Allocated: {formatPts(allocTarget.allocated_points)} · Used: {formatPts(allocTarget.used_points)} ·
                Available: <span className="text-[var(--pm-success)]">{formatPts(allocTarget.available_points)}</span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                Points to Allocate *
              </label>
              <input
                type="number"
                required
                min={1}
                value={allocAmount}
                onChange={(e) => setAllocAmount(e.target.value)}
                className="w-full h-11 px-3 rounded-xl pm-input font-mono-num text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                Allocation Note (Mandatory) *
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={240}
                value={allocNote}
                onChange={(e) => setAllocNote(e.target.value)}
                placeholder="e.g. Weekly credit limit top-up"
                className="w-full h-10 px-3 rounded-xl pm-input text-xs"
              />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAllocTarget(null)}
                className="h-10 px-4 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? 'Allocating...' : 'Confirm Allocation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT ADMIN MODAL */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleUpdateAdmin} className="w-full max-w-md luxury-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--pm-border)]">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">Edit Admin Account</h3>
              <button type="button" onClick={() => setEditTarget(null)}>
                <X className="w-5 h-5 text-[var(--pm-text-muted)]" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl pm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Mobile</label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={eMobile}
                  onChange={(e) => setEMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Min Bet</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={eMinBet}
                    onChange={(e) => setEMinBet(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">Max Bet</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={eMaxBet}
                    onChange={(e) => setEMaxBet(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--pm-text)] pt-1">
                <input type="checkbox" checked={eActive} onChange={(e) => setEActive(e.target.checked)} />
                <span>Account Enabled (unchecking disables login and revokes active sessions)</span>
              </label>
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="h-10 px-4 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESET CREDENTIALS MODAL */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleResetCredentials} className="w-full max-w-md luxury-card rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--pm-border)]">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">Reset Admin Credentials</h3>
              <button type="button" onClick={() => setResetTarget(null)}>
                <X className="w-5 h-5 text-[var(--pm-text-muted)]" />
              </button>
            </div>
            <p className="text-xs text-[var(--pm-text-muted)]">
              Set a new password for <strong className="text-[var(--pm-text)]">{resetTarget.name}</strong> (+91{' '}
              {resetTarget.mobile}). All active sessions for this Admin will be immediately signed out.
            </p>
            <div>
              <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                New Password (min 8 chars) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={rPassword}
                onChange={(e) => setRPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1">
                Audit Reason *
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={rReason}
                onChange={(e) => setRReason(e.target.value)}
                placeholder="e.g. Admin requested credential reset"
                className="w-full h-10 px-3 rounded-xl pm-input text-xs"
              />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="h-10 px-4 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-semibold disabled:opacity-60"
              >
                {submitting ? 'Updating...' : 'Reset Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. SUPERADMIN — PLATFORM CONFIGURATION (LIMITS, LOCKOUT, FLAGS, RESULT API, RATES, SCHEDULES)
// ============================================================================
interface SuperConfigResponse {
  config: {
    defaultMinBetPoints: number;
    defaultMaxBetPoints: number;
    defaultLockMinutesBefore: number;
    minDepositPoints: number;
    minWithdrawalPoints: number;
    featureFlags: {
      depositsEnabled: boolean;
      withdrawalsEnabled: boolean;
    };
    resultApiConfig: {
      enabled: boolean;
      endpointUrl: string;
      pollIntervalSec: number;
      timezone: string;
      settlementMode: 'DRAFT' | 'AUTO_PUBLISH';
      lastPolledAt: string | null;
      lastSuccessAt: string | null;
      lastHttpStatus: number | null;
      lastStatus: 'IDLE' | 'OK' | 'UNAVAILABLE' | 'ERROR';
      manualRequired: boolean;
      lastMessage: string | null;
    };
    resultApiKeyConfigured: boolean;
  };
  rates: Array<{
    rate_key: string;
    label: string;
    base_points: number;
    payout_points: number;
    is_enabled: number;
  }>;
  markets: Array<{
    id: number;
    name: string;
    is_starline: number;
    is_gali_disawar: number;
    open_time: string;
    close_time: string;
    open_result_time: string | null;
    result_time: string | null;
    lock_minutes_before: number | null;
    manual_status: string;
    is_enabled: number;
    external_source_key: string | null;
    auto_sync_enabled: number;
    timing_source: string | null;
    timing_synced_at: string | null;
  }>;
  syncLogs: Array<{
    id: number;
    source_url: string;
    triggered_by: string;
    http_status: number | null;
    status: string;
    settlement_mode: string;
    fetched_count: number;
    matched_markets_count: number;
    updated_timings_count: number;
    drafted_results_count: number;
    published_results_count: number;
    settled_bets_count: number;
    error_message: string | null;
    created_at: string;
  }>;
  pendingDraftResults: Array<{
    id: number;
    market_id: number;
    market_name: string;
    result_date: string;
    open_pana: string | null;
    open_digit: string | null;
    close_pana: string | null;
    close_digit: string | null;
    jodi: string | null;
    status: string;
    updated_by: string | null;
    updated_at: string | null;
  }>;
}

export function SuperAdminPlatformConfigPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [publishingDraftId, setPublishingDraftId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [defaultMinBet, setDefaultMinBet] = useState('10');
  const [defaultMaxBet, setDefaultMaxBet] = useState('50000');
  const [defaultLockMins, setDefaultLockMins] = useState('20');
  const [minDeposit, setMinDeposit] = useState('200');
  const [minWithdraw, setMinWithdraw] = useState('500');
  const [depositsEnabled, setDepositsEnabled] = useState(true);
  const [withdrawalsEnabled, setWithdrawalsEnabled] = useState(true);

  const [apiEnabled, setApiEnabled] = useState(false);
  const [apiEndpoint, setApiEndpoint] = useState('https://dpbosswow.life/');
  const [apiPollInterval, setApiPollInterval] = useState('60');
  const [apiTimezone, setApiTimezone] = useState('Asia/Kolkata');
  const [settlementMode, setSettlementMode] = useState<'DRAFT' | 'AUTO_PUBLISH'>('DRAFT');
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [apiLastStatus, setApiLastStatus] = useState<{
    lastPolledAt: string | null;
    lastSuccessAt: string | null;
    lastHttpStatus: number | null;
    lastStatus: string | null;
    manualRequired: boolean;
    lastMessage: string | null;
  }>({
    lastPolledAt: null,
    lastSuccessAt: null,
    lastHttpStatus: null,
    lastStatus: null,
    manualRequired: false,
    lastMessage: null,
  });

  const [rates, setRates] = useState<SuperConfigResponse['rates']>([]);
  const [markets, setMarkets] = useState<SuperConfigResponse['markets']>([]);
  const [syncLogs, setSyncLogs] = useState<SuperConfigResponse['syncLogs']>([]);
  const [pendingDrafts, setPendingDrafts] = useState<SuperConfigResponse['pendingDraftResults']>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SuperConfigResponse>('/api/superadmin/config', { auth: 'admin' });
      setDefaultMinBet(String(res.config.defaultMinBetPoints));
      setDefaultMaxBet(String(res.config.defaultMaxBetPoints));
      setDefaultLockMins(String(res.config.defaultLockMinutesBefore));
      setMinDeposit(String(res.config.minDepositPoints));
      setMinWithdraw(String(res.config.minWithdrawalPoints));
      setDepositsEnabled(res.config.featureFlags.depositsEnabled);
      setWithdrawalsEnabled(res.config.featureFlags.withdrawalsEnabled);
      setApiEnabled(res.config.resultApiConfig.enabled);
      setApiEndpoint(res.config.resultApiConfig.endpointUrl || 'https://dpbosswow.life/');
      setApiPollInterval(String(res.config.resultApiConfig.pollIntervalSec || 60));
      setApiTimezone(res.config.resultApiConfig.timezone || 'Asia/Kolkata');
      setSettlementMode(res.config.resultApiConfig.settlementMode === 'AUTO_PUBLISH' ? 'AUTO_PUBLISH' : 'DRAFT');
      setApiKeyConfigured(res.config.resultApiKeyConfigured);
      setApiLastStatus({
        lastPolledAt: res.config.resultApiConfig.lastPolledAt,
        lastSuccessAt: res.config.resultApiConfig.lastSuccessAt,
        lastHttpStatus: res.config.resultApiConfig.lastHttpStatus,
        lastStatus: res.config.resultApiConfig.lastStatus,
        manualRequired: Boolean(res.config.resultApiConfig.manualRequired),
        lastMessage: res.config.resultApiConfig.lastMessage,
      });
      setRates(res.rates);
      setMarkets(res.markets);
      setSyncLogs(res.syncLogs || []);
      setPendingDrafts(res.pendingDraftResults || []);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load platform config.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest('/api/superadmin/config', {
        method: 'PUT',
        auth: 'admin',
        body: {
          defaultMinBetPoints: Number(defaultMinBet),
          defaultMaxBetPoints: Number(defaultMaxBet),
          defaultLockMinutesBefore: Number(defaultLockMins),
          minDepositPoints: Number(minDeposit),
          minWithdrawalPoints: Number(minWithdraw),
          featureFlags: {
            depositsEnabled,
            withdrawalsEnabled,
          },
          resultApiConfig: {
            enabled: apiEnabled,
            endpointUrl: apiEndpoint.trim(),
            pollIntervalSec: Number(apiPollInterval),
            timezone: apiTimezone,
            settlementMode,
          },
          rates: rates.map((r) => ({
            rate_key: r.rate_key,
            base_points: Number(r.base_points),
            payout_points: Number(r.payout_points),
            is_enabled: Boolean(r.is_enabled),
          })),
          marketUpdates: markets.map((m) => {
            const isExcluded = Boolean(m.is_starline || m.is_gali_disawar);
            return {
              id: m.id,
              open_time: m.open_time,
              close_time: m.close_time,
              open_result_time: m.open_result_time,
              result_time: m.result_time,
              lock_minutes_before: m.lock_minutes_before,
              manual_status: m.manual_status,
              is_enabled: Boolean(m.is_enabled),
              external_source_key: isExcluded ? null : (m.external_source_key || '').trim() || null,
              auto_sync_enabled: isExcluded ? false : Boolean(m.auto_sync_enabled),
            };
          }),
        },
      });
      setFeedback({ type: 'ok', text: 'Platform configuration, external sync mapping, and market schedules saved.' });
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>(
        '/api/superadmin/result-api/sync',
        { method: 'POST', auth: 'admin' }
      );
      setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'External sync request failed.' });
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const handlePublishDraft = async (draftId: number, marketName: string) => {
    setPublishingDraftId(draftId);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        settlement: { resultDisplay: string; affectedBetCount: number };
      }>(`/api/superadmin/result-api/drafts/${draftId}/publish`, {
        method: 'POST',
        auth: 'admin',
      });
      setFeedback({
        type: 'ok',
        text: `Verified & published ${marketName} (${res.settlement.resultDisplay}) — settled ${res.settlement.affectedBetCount} bet(s).`,
      });
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to publish draft result.' });
    } finally {
      setPublishingDraftId(null);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] animate-pulse" />;
  }

  const isSyncUnavailable = apiLastStatus.lastStatus === 'UNAVAILABLE' || apiLastStatus.manualRequired;

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-[var(--pm-text)]">Platform Configuration &amp; External Sync</h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
            Global limits, Main Market timing &amp; result sync (dpbosswow.life), Draft/Auto-Publish control, and sync audit logs.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 pm-themed-btn gold-surface-btn text-xs font-semibold disabled:opacity-60"
        >
          {saving ? 'Saving Configuration...' : 'Save All Changes'}
        </button>
      </div>

      {isSyncUnavailable && (
        <div className="rounded-2xl px-4 py-3.5 border border-[var(--pm-warning)]/50 bg-[var(--pm-warning-soft)] text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-[var(--pm-warning)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-[var(--pm-text)]">
              External Sync Status: Unavailable / Manual Required
            </div>
            <div className="text-[var(--pm-text-secondary)] leading-relaxed">
              {apiLastStatus.lastMessage ||
                'The external source is unreachable, changed layout, or presented anti-bot protection. Existing valid market timings and results have been preserved. Manage timings or publish results manually until the source recovers.'}
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
              : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Limits & Feature Flags + External Sync Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 luxury-card rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--pm-text)]">Default Limits &amp; Market Lockout</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Default Min Bet (pts)</label>
              <input
                type="number"
                min={1}
                required
                value={defaultMinBet}
                onChange={(e) => setDefaultMinBet(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Default Max Bet (pts)</label>
              <input
                type="number"
                min={1}
                required
                value={defaultMaxBet}
                onChange={(e) => setDefaultMaxBet(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Min Deposit (pts)</label>
              <input
                type="number"
                min={1}
                required
                value={minDeposit}
                onChange={(e) => setMinDeposit(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Min Withdrawal (pts)</label>
              <input
                type="number"
                min={1}
                required
                value={minWithdraw}
                onChange={(e) => setMinWithdraw(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">
                Default Pre-Result Lockout Window (minutes before result, default 20)
              </label>
              <input
                type="number"
                min={0}
                max={180}
                required
                value={defaultLockMins}
                onChange={(e) => setDefaultLockMins(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--pm-border)] space-y-2.5">
            <div className="text-xs font-semibold text-[var(--pm-text-secondary)]">Wallet Feature Flags</div>
            <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] px-3.5 py-2.5 text-xs">
              <span className="text-[var(--pm-text)]">Enable Player Deposits</span>
              <input
                type="checkbox"
                checked={depositsEnabled}
                onChange={(e) => setDepositsEnabled(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] px-3.5 py-2.5 text-xs">
              <span className="text-[var(--pm-text)]">Enable Player Withdrawals</span>
              <input
                type="checkbox"
                checked={withdrawalsEnabled}
                onChange={(e) => setWithdrawalsEnabled(e.target.checked)}
              />
            </label>
          </div>
        </div>

        {/* External Market Timing & Result Sync Configuration */}
        <div className="lg:col-span-7 luxury-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--pm-accent-bright)]" />
              <h2 className="text-sm font-semibold text-[var(--pm-text)]">
                External Market Timing &amp; Result Sync
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${
                  apiLastStatus.lastStatus === 'OK'
                    ? 'bg-[var(--pm-success-soft)] text-[var(--pm-success)]'
                    : apiLastStatus.lastStatus === 'UNAVAILABLE' || apiLastStatus.lastStatus === 'ERROR'
                    ? 'bg-[var(--pm-danger-soft)] text-[var(--pm-danger)]'
                    : 'bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)]'
                }`}
              >
                {apiLastStatus.lastStatus === 'UNAVAILABLE'
                  ? 'Unavailable / Manual Required'
                  : apiLastStatus.lastStatus || 'IDLE'}
              </span>
              {apiKeyConfigured && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--pm-success-soft)] text-[var(--pm-success)]">
                  API Key Set
                </span>
              )}
            </div>
          </div>

          <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">
            Syncs open/close timings and results strictly on the backend for <strong>existing Main Markets</strong> with
            Auto-Sync enabled and a mapped External Source Key. <strong>Gali Disawar</strong> and{' '}
            <strong>Starline</strong> markets are permanently excluded and admin-managed. New markets are never
            auto-created.
          </p>

          <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] px-3.5 py-2.5 text-xs">
            <span className="text-[var(--pm-text)] font-medium">Enable Scheduled External Sync Worker</span>
            <input type="checkbox" checked={apiEnabled} onChange={(e) => setApiEnabled(e.target.checked)} />
          </label>

          <div>
            <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Owner-Specified Source URL</label>
            <input
              type="url"
              value={apiEndpoint}
              onChange={(e) => setApiEndpoint(e.target.value)}
              placeholder="https://dpbosswow.life/"
              className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Poll Schedule (sec)</label>
              <input
                type="number"
                min={30}
                max={86400}
                value={apiPollInterval}
                onChange={(e) => setApiPollInterval(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Timezone</label>
              <select
                value={apiTimezone}
                onChange={(e) => setApiTimezone(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input text-xs"
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              </select>
            </div>
            <button
              type="button"
              disabled={syncing || !apiEndpoint.trim()}
              onClick={handleSyncNow}
              className="h-10 px-4 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-xs font-semibold text-[var(--pm-accent-bright)] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Run Sync Now'}</span>
            </button>
          </div>

          {/* Settlement Mode Selector: Draft (Default) vs Auto-Publish */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--pm-text-secondary)]">Settlement Control Mode</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSettlementMode('DRAFT')}
                className={`text-left rounded-xl p-3 border transition-all ${
                  settlementMode === 'DRAFT'
                    ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent-bright)] shadow-sm'
                    : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--pm-text)]">Draft Mode (Recommended)</span>
                  {settlementMode === 'DRAFT' && (
                    <CheckCircle2 className="w-4 h-4 text-[var(--pm-accent-bright)] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[var(--pm-text-muted)] mt-1">
                  Saves synced results as Draft for one-click Admin verification before wallet settlement.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSettlementMode('AUTO_PUBLISH')}
                className={`text-left rounded-xl p-3 border transition-all ${
                  settlementMode === 'AUTO_PUBLISH'
                    ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent-bright)] shadow-sm'
                    : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--pm-text)]">Auto-Publish Mode</span>
                  {settlementMode === 'AUTO_PUBLISH' && (
                    <CheckCircle2 className="w-4 h-4 text-[var(--pm-accent-bright)] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[var(--pm-text-muted)] mt-1">
                  Publishes &amp; settles automatically only when all Pana format, open &lt; close, and market-day checks pass.
                </p>
              </button>
            </div>
          </div>

          {apiLastStatus.lastPolledAt && (
            <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-3 text-[11px] space-y-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num text-[var(--pm-text-muted)]">
                <span>Last Attempt: {apiLastStatus.lastPolledAt}</span>
                {apiLastStatus.lastHttpStatus !== null && <span>HTTP {apiLastStatus.lastHttpStatus}</span>}
                {apiLastStatus.lastSuccessAt && <span>Last Healthy: {apiLastStatus.lastSuccessAt}</span>}
              </div>
              {apiLastStatus.lastMessage && (
                <div className="text-[var(--pm-text-secondary)]">{apiLastStatus.lastMessage}</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Synced Draft Results Queue (One-Click Verify & Publish) */}
      {pendingDrafts.length > 0 && (
        <div className="luxury-card rounded-2xl overflow-hidden border border-[var(--pm-accent-bright)]/40">
          <div className="px-5 py-3.5 border-b border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--pm-accent-bright)]" />
              <h2 className="text-sm font-semibold text-[var(--pm-text)]">
                Pending Synced Draft Results ({pendingDrafts.length})
              </h2>
            </div>
            <span className="text-[11px] text-[var(--pm-text-muted)]">
              Review synced Main Market results and click Verify &amp; Publish to settle player bets idempotently.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Market</th>
                  <th className="py-2.5 px-4 font-medium">Result Date</th>
                  <th className="py-2.5 px-4 font-medium">Synced Result</th>
                  <th className="py-2.5 px-4 font-medium">Updated</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pm-border)]">
                {pendingDrafts.map((d) => {
                  const display = `${d.open_pana || '***'}-${d.jodi || (d.open_digit ? `${d.open_digit}*` : '**')}-${d.close_pana || '***'}`;
                  return (
                    <tr key={d.id}>
                      <td className="py-2.5 px-4 font-semibold text-[var(--pm-text)]">{d.market_name}</td>
                      <td className="py-2.5 px-4 font-mono-num text-[var(--pm-text-secondary)]">{d.result_date}</td>
                      <td className="py-2.5 px-4 font-mono-num font-bold text-[var(--pm-accent-bright)]">{display}</td>
                      <td className="py-2.5 px-4 text-[11px] text-[var(--pm-text-muted)]">
                        {d.updated_by || 'External Sync'} · {d.updated_at || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={publishingDraftId === d.id}
                          onClick={() => handlePublishDraft(d.id, d.market_name)}
                          className="h-9 px-3.5 rounded-xl bg-[var(--pm-success)] text-white text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-50"
                        >
                          {publishingDraftId === d.id ? 'Publishing...' : 'Verify & Publish'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Payout Multipliers */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--pm-border)]">
          <h2 className="text-sm font-semibold text-[var(--pm-text)]">Payout Multipliers (Game Rates)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Game Format</th>
                <th className="py-2.5 px-4 font-medium">Base Points</th>
                <th className="py-2.5 px-4 font-medium">Payout Points</th>
                <th className="py-2.5 px-4 font-medium text-right">Multiplier</th>
                <th className="py-2.5 px-4 font-medium text-center">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {rates.map((r, idx) => (
                <tr key={r.rate_key}>
                  <td className="py-2.5 px-4 font-medium text-[var(--pm-text)]">{r.label}</td>
                  <td className="py-2.5 px-4">
                    <input
                      type="number"
                      min={1}
                      value={r.base_points}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setRates((prev) => prev.map((x, i) => (i === idx ? { ...x, base_points: val } : x)));
                      }}
                      className="w-24 h-8 px-2.5 rounded-lg pm-input font-mono-num text-xs"
                    />
                  </td>
                  <td className="py-2.5 px-4">
                    <input
                      type="number"
                      min={1}
                      value={r.payout_points}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setRates((prev) => prev.map((x, i) => (i === idx ? { ...x, payout_points: val } : x)));
                      }}
                      className="w-28 h-8 px-2.5 rounded-lg pm-input font-mono-num text-xs"
                    />
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--pm-accent-bright)]">
                    {r.base_points > 0 ? `${(r.payout_points / r.base_points).toFixed(1)}x` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(r.is_enabled)}
                      onChange={(e) => {
                        const checked = e.target.checked ? 1 : 0;
                        setRates((prev) => prev.map((x, i) => (i === idx ? { ...x, is_enabled: checked } : x)));
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Market Schedules, Lockouts & Per-Market External Sync Mapping */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--pm-text)]">
              Market Schedules &amp; Per-Market External Sync Mapping
            </h2>
            <p className="text-[11px] text-[var(--pm-text-muted)] mt-0.5">
              Only Main Markets with Auto-Sync enabled and a mapped External Source Key are updated from the external source. Starline and Gali Disawar are strictly admin-managed.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Market</th>
                <th className="py-2.5 px-4 font-medium">External Source Key</th>
                <th className="py-2.5 px-4 font-medium text-center">Auto-Sync</th>
                <th className="py-2.5 px-4 font-medium">Open Time</th>
                <th className="py-2.5 px-4 font-medium">Close Time</th>
                <th className="py-2.5 px-4 font-medium">Lockout</th>
                <th className="py-2.5 px-4 font-medium">Mode</th>
                <th className="py-2.5 px-4 font-medium text-center">Enabled</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {markets.map((m, idx) => {
                const isExcluded = Boolean(m.is_starline || m.is_gali_disawar);
                const categoryLabel = m.is_gali_disawar
                  ? 'Gali Disawar'
                  : m.is_starline
                  ? 'Starline'
                  : 'Main Market';
                return (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[var(--pm-text)]">{m.name}</div>
                      <div className="text-[11px] text-[var(--pm-text-muted)] flex items-center gap-1.5">
                        <span>{categoryLabel}</span>
                        {!isExcluded && m.timing_source === 'DPBOSS' && m.timing_synced_at && (
                          <span className="text-[10px] text-[var(--pm-success)]">· Synced</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      {isExcluded ? (
                        <span className="inline-flex items-center px-2 py-1 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-[10px] font-medium text-[var(--pm-text-muted)]">
                          Admin-Managed (Excluded)
                        </span>
                      ) : (
                        <input
                          type="text"
                          placeholder="e.g. KALYAN"
                          value={m.external_source_key || ''}
                          onChange={(e) =>
                            setMarkets((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, external_source_key: e.target.value.toUpperCase() } : x
                              )
                            )
                          }
                          className="w-40 h-8 px-2.5 rounded-lg pm-input font-mono-num text-xs"
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <input
                        type="checkbox"
                        disabled={isExcluded}
                        checked={!isExcluded && Boolean(m.auto_sync_enabled)}
                        onChange={(e) => {
                          const val = e.target.checked ? 1 : 0;
                          setMarkets((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, auto_sync_enabled: val } : x))
                          );
                        }}
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="time"
                        value={m.open_time}
                        onChange={(e) =>
                          setMarkets((prev) => prev.map((x, i) => (i === idx ? { ...x, open_time: e.target.value } : x)))
                        }
                        className="h-8 px-2 rounded-lg pm-input font-mono-num text-xs"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="time"
                        value={m.close_time}
                        onChange={(e) =>
                          setMarkets((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, close_time: e.target.value } : x))
                          )
                        }
                        className="h-8 px-2 rounded-lg pm-input font-mono-num text-xs"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        min={0}
                        max={180}
                        placeholder={defaultLockMins}
                        value={m.lock_minutes_before ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setMarkets((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, lock_minutes_before: raw === '' ? null : Number(raw) } : x
                            )
                          );
                        }}
                        className="w-16 h-8 px-2 rounded-lg pm-input font-mono-num text-xs"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={m.manual_status}
                        onChange={(e) =>
                          setMarkets((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, manual_status: e.target.value } : x))
                          )
                        }
                        className="h-8 px-2 rounded-lg pm-input text-xs"
                      >
                        <option value="AUTO">AUTO</option>
                        <option value="OPEN">OPEN</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(m.is_enabled)}
                        onChange={(e) => {
                          const val = e.target.checked ? 1 : 0;
                          setMarkets((prev) => prev.map((x, i) => (i === idx ? { ...x, is_enabled: val } : x)));
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* External Sync Attempt Audit Log */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--pm-accent-bright)]" />
            <h2 className="text-sm font-semibold text-[var(--pm-text)]">External Sync History Log</h2>
          </div>
          <span className="text-[11px] text-[var(--pm-text-muted)]">
            Last {syncLogs.length} sync attempt(s) — timestamp, HTTP status, matched markets, and errors
          </span>
        </div>
        {syncLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--pm-text-muted)]">
            No external sync attempts recorded yet. Click Run Sync Now to log the first attempt.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">HTTP</th>
                  <th className="py-2.5 px-4 font-medium">Mode</th>
                  <th className="py-2.5 px-4 font-medium text-right">Matched</th>
                  <th className="py-2.5 px-4 font-medium text-right">Timings</th>
                  <th className="py-2.5 px-4 font-medium text-right">Draft / Pub</th>
                  <th className="py-2.5 px-4 font-medium">Triggered By &amp; Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pm-border)]">
                {syncLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono-num text-[11px] text-[var(--pm-text-secondary)] whitespace-nowrap">
                      {log.created_at}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          log.status === 'OK'
                            ? 'bg-[var(--pm-success-soft)] text-[var(--pm-success)]'
                            : log.status === 'UNAVAILABLE'
                            ? 'bg-[var(--pm-warning-soft)] text-[var(--pm-warning)]'
                            : 'bg-[var(--pm-danger-soft)] text-[var(--pm-danger)]'
                        }`}
                      >
                        {log.status === 'UNAVAILABLE' ? 'UNAVAILABLE / MANUAL' : log.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[11px] text-[var(--pm-text-muted)]">
                      {log.http_status ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[11px] text-[var(--pm-text-secondary)]">
                      {log.settlement_mode}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-right text-[var(--pm-text)]">
                      {log.matched_markets_count}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-right text-[var(--pm-text)]">
                      {log.updated_timings_count}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-right text-[var(--pm-accent-bright)]">
                      {log.drafted_results_count} / {log.published_results_count}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-[var(--pm-text-secondary)] max-w-xs">
                      <div className="font-medium text-[var(--pm-text)] truncate">{log.triggered_by}</div>
                      {log.error_message && (
                        <div className="text-[var(--pm-danger)] line-clamp-2">{log.error_message}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </form>
  );
}

// ============================================================================
// 4. TENANT ADMIN WORKSPACE — REFERRAL LINK, POINT POOL, OWN BET LIMITS & BET SUMMARY
// ============================================================================
export function AdminWorkspaceSettingsPanel() {
  const [profile, setProfile] = useState<{
    name: string;
    publicId: string;
    referralCode: string | null;
    allocatedPoints: number;
    usedPoints: number;
    availablePoints: number;
    minBetPoints: number;
    maxBetPoints: number;
  } | null>(null);
  const [bounds, setBounds] = useState({ minBetPoints: 10, maxBetPoints: 50000 });
  const [allocations, setAllocations] = useState<
    Array<{
      id: number;
      reference_id: string;
      amount_points: number;
      allocated_before: number;
      allocated_after: number;
      note: string;
      superadmin_name: string;
      created_at: string;
    }>
  >([]);
  const [summaryDate, setSummaryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [betSummary, setBetSummary] = useState<
    Array<{
      market_id: number;
      market_name: string;
      is_starline: number;
      bet_count: number;
      total_stake: number;
      total_payout: number;
      pending_count: number;
    }>
  >([]);

  const [minBet, setMinBet] = useState('10');
  const [maxBet, setMaxBet] = useState('50000');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState<'CODE' | 'LINK' | null>(null);

  const loadSettings = useCallback(async () => {
    const res = await apiRequest<{
      profile: NonNullable<typeof profile>;
      platformBounds: { minBetPoints: number; maxBetPoints: number };
      recentAllocations: typeof allocations;
    }>('/api/admin/my-settings', { auth: 'admin' });
    setProfile(res.profile);
    setBounds(res.platformBounds);
    setAllocations(res.recentAllocations);
    setMinBet(String(res.profile.minBetPoints));
    setMaxBet(String(res.profile.maxBetPoints));
  }, []);

  const loadBetSummary = useCallback(async () => {
    const res = await apiRequest<{ summary: typeof betSummary }>(
      `/api/admin/bet-summary?date=${encodeURIComponent(summaryDate)}`,
      { auth: 'admin' }
    );
    setBetSummary(res.summary);
  }, [summaryDate]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    loadBetSummary();
  }, [loadBetSummary]);

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest('/api/admin/my-settings', {
        method: 'PUT',
        auth: 'admin',
        body: { minBetPoints: Number(minBet), maxBetPoints: Number(maxBet) },
      });
      setFeedback({ type: 'ok', text: 'Your referred players’ bet limits have been updated.' });
      await loadSettings();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update bet limits.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (kind: 'CODE' | 'LINK', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // ignore
    }
  };

  if (!profile) {
    return <div className="h-56 rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] animate-pulse" />;
  }

  const pct =
    profile.allocatedPoints > 0
      ? Math.min(100, Math.round((profile.usedPoints / profile.allocatedPoints) * 100))
      : 0;
  const shareUrl = profile.referralCode ? buildReferralUrl(profile.referralCode) : '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-[var(--pm-text)]">
          Admin Referral &amp; Allocation Workspace
        </h1>
        <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
          Share your unique referral code with players, monitor your allocated point limit, and configure bet limits.
        </p>
      </div>

      {/* Referral & Points Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 luxury-card rounded-2xl p-5 space-y-4">
          <div className="text-xs font-semibold text-[var(--pm-text-muted)]">Your Unique Referral Code</div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border-accent)] px-4 py-3">
            <span className="font-mono-num text-xl font-bold tracking-wider text-[var(--pm-accent-bright)]">
              {profile.referralCode || 'Not Assigned'}
            </span>
            {profile.referralCode && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('CODE', profile.referralCode!)}
                  className="h-9 px-3 rounded-lg bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copied === 'CODE' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied === 'CODE' ? 'Copied' : 'Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('LINK', shareUrl)}
                  className="h-9 px-3 rounded-lg bg-[var(--pm-surface)] border border-[var(--pm-border)] text-[var(--pm-text)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copied === 'LINK' ? <Check className="w-3.5 h-3.5 text-[var(--pm-success)]" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copied === 'LINK' ? 'Link Copied' : 'Share Link'}</span>
                </button>
              </div>
            )}
          </div>
          {shareUrl && (
            <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)] break-all">{shareUrl}</div>
          )}

          {/* Allocated Points Pool */}
          <div className="pt-3 border-t border-[var(--pm-border)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--pm-text-muted)]">Available Point Pool</span>
              <span className="font-mono-num font-bold text-[var(--pm-success)]">
                {formatPts(profile.availablePoints)} pts
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--pm-bg-alt)] overflow-hidden">
              <div className="h-full bg-[var(--pm-accent)] rounded-full" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--pm-text-muted)]">
              <span>Allocated: {formatPts(profile.allocatedPoints)} pts</span>
              <span>Used: {formatPts(profile.usedPoints)} pts ({pct}%)</span>
            </div>
          </div>
        </div>

        {/* Own Bet Limits Form */}
        <form onSubmit={handleSaveLimits} className="lg:col-span-6 luxury-card rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--pm-text)]">Bet Limits for Your Referred Players</h2>
            <p className="text-xs text-[var(--pm-text-muted)] mt-0.5 font-mono-num">
              Allowed platform range: {formatPts(bounds.minBetPoints)} – {formatPts(bounds.maxBetPoints)} pts
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Min Bet Points</label>
              <input
                type="number"
                required
                min={bounds.minBetPoints}
                max={bounds.maxBetPoints}
                value={minBet}
                onChange={(e) => setMinBet(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--pm-text-secondary)] mb-1">Max Bet Points</label>
              <input
                type="number"
                required
                min={bounds.minBetPoints}
                max={bounds.maxBetPoints}
                value={maxBet}
                onChange={(e) => setMaxBet(e.target.value)}
                className="w-full h-10 px-3 rounded-xl pm-input font-mono-num text-xs"
              />
            </div>
          </div>
          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                feedback.type === 'ok'
                  ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                  : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
              }`}
            >
              {feedback.text}
            </div>
          )}
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-semibold disabled:opacity-60"
          >
            {saving ? 'Updating...' : 'Save Bet Limits'}
          </button>
        </form>
      </div>

      {/* Market Bet Summary for Own Users */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--pm-text)]">Market Bet Summary (Your Players)</h2>
          <input
            type="date"
            value={summaryDate}
            onChange={(e) => setSummaryDate(e.target.value)}
            className="h-9 px-3 rounded-xl pm-input font-mono-num text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Market</th>
                <th className="py-2.5 px-4 font-medium text-right">Bets</th>
                <th className="py-2.5 px-4 font-medium text-right">Pending</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Stake</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {betSummary.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[var(--pm-text-muted)]">
                    No bets placed by your referred players on {summaryDate}.
                  </td>
                </tr>
              ) : (
                betSummary.map((row) => (
                  <tr key={row.market_id}>
                    <td className="py-2.5 px-4 font-medium text-[var(--pm-text)]">{row.market_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatPts(row.bet_count)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--pm-accent-bright)]">
                      {formatPts(row.pending_count)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--pm-text)]">
                      {formatPts(row.total_stake)} pts
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--pm-success)]">
                      {formatPts(row.total_payout)} pts
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Allocation History from SuperAdmin */}
      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--pm-border)]">
          <h2 className="text-sm font-semibold text-[var(--pm-text)]">Point Allocations Received</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Reference</th>
                <th className="py-2.5 px-4 font-medium text-right">Points</th>
                <th className="py-2.5 px-4 font-medium text-right">Pool Balance</th>
                <th className="py-2.5 px-4 font-medium">Note</th>
                <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {allocations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[var(--pm-text-muted)]">
                    No point allocations received from SuperAdmin yet.
                  </td>
                </tr>
              ) : (
                allocations.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 px-4 font-mono-num text-[var(--pm-text-secondary)]">{a.reference_id}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--pm-success)]">
                      +{formatPts(a.amount_points)} pts
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--pm-text-secondary)]">
                      {formatPts(a.allocated_before)} → {formatPts(a.allocated_after)}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--pm-text-secondary)]">{a.note}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--pm-text-muted)]">
                      {a.created_at}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
