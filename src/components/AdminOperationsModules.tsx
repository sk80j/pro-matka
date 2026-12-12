import { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Wallet,
  ClipboardList,
  Award,
  TrendingUp,
  Download,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Plus,
  Edit3,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  BarChart3,
  AlertTriangle,
  ShieldCheck,
  Flame,
  Eye,
  RotateCcw,
  Calendar,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  apiRequest,
  getAdminToken,
  type AdminUser,
  type DailyCycleStatus,
  type ResultHistoryRecord,
} from '../lib/api';
import { GALI_DISAWAR_ALLOWED_GAMES } from '../shared/matkaRules';
import {
  AdminButton3D,
  AdminGlassCard,
  AdminSectionSkeleton,
  AdminEmptyState,
  AdminConfirmModal,
  useAdminFeedback,
  type AdminConfirmConfig,
} from './AdminPrimitives';

const REGULAR_GAME_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'SINGLE_DIGIT', label: 'Single Digit' },
  { key: 'SINGLE_DIGIT_BULK', label: 'Single Digit Bulk' },
  { key: 'JODI_DIGIT', label: 'Jodi Digit' },
  { key: 'JODI_DIGIT_BULK', label: 'Jodi Digit Bulk' },
  { key: 'SINGLE_PANA', label: 'Single Pana' },
  { key: 'DOUBLE_PANA', label: 'Double Pana' },
  { key: 'TRIPLE_PANA', label: 'Triple Pana' },
  { key: 'HALF_SANGAM', label: 'Half Sangam' },
  { key: 'FULL_SANGAM', label: 'Full Sangam' },
];

const STARLINE_GAME_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'SINGLE_DIGIT', label: 'Single Digit' },
  { key: 'SINGLE_DIGIT_BULK', label: 'Single Digit Bulk' },
  { key: 'SINGLE_PANA', label: 'Single Pana' },
  { key: 'DOUBLE_PANA', label: 'Double Pana' },
  { key: 'TRIPLE_PANA', label: 'Triple Pana' },
];

const GALI_DISAWAR_GAME_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'JODI_DIGIT', label: 'Jodi (00-99)' },
  { key: 'LEFT_DIGIT', label: 'Left Digit (0-9)' },
  { key: 'RIGHT_DIGIT', label: 'Right Digit (0-9)' },
];

const ALL_GAME_FILTER_OPTIONS = [
  { key: 'ALL', label: 'All Games' },
  { key: 'SINGLE_DIGIT', label: 'Single Digit' },
  { key: 'SINGLE_DIGIT_BULK', label: 'Single Digit Bulk' },
  { key: 'JODI_DIGIT', label: 'Jodi Digit' },
  { key: 'JODI_DIGIT_BULK', label: 'Jodi Digit Bulk' },
  { key: 'LEFT_DIGIT', label: 'Left Digit (GL-DS)' },
  { key: 'RIGHT_DIGIT', label: 'Right Digit (GL-DS)' },
  { key: 'SINGLE_PANA', label: 'Single Pana' },
  { key: 'DOUBLE_PANA', label: 'Double Pana' },
  { key: 'TRIPLE_PANA', label: 'Triple Pana' },
  { key: 'HALF_SANGAM', label: 'Half Sangam' },
  { key: 'FULL_SANGAM', label: 'Full Sangam' },
];

export async function downloadAdminCsv(type: string, onError?: (msg: string) => void) {
  try {
    const token = getAdminToken();
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/admin/export?type=${encodeURIComponent(type)}`, {
      headers,
      credentials: 'same-origin',
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error || 'Could not export CSV.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pro-matka-${type}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    onError?.(err instanceof Error ? err.message : 'Export failed.');
  }
}

/* ============================================================================
   1. OVERVIEW & LIVE ANALYTICS
   ============================================================================ */
interface OverviewData {
  userStats: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    totalWalletLiability: number;
    totalHeldPoints: number;
  };
  betStats: {
    totalBets: number;
    totalStake: number;
    totalPayout: number;
    pendingBets: number;
  };
  depositStats: {
    totalCount: number;
    completedTotal: number;
    pendingCount: number;
    pendingAmount?: number;
  };
  withdrawalStats: {
    totalCount: number;
    approvedTotal: number;
    pendingCount: number;
    pendingAmount: number;
  };
  todayStats?: {
    date: string;
    bidsCount: number;
    bidsVolume: number;
    settledPayouts: number;
    netMargin: number;
    pendingDepositsCount: number;
    pendingDepositsAmount: number;
  };
  dailyActivity: Array<{ day: string; betCount: number; stakePoints: number; payoutPoints: number }>;
  recentLedger: Array<{
    id: number;
    reference_id: string;
    entry_type: string;
    amount_points: number;
    balance_after: number;
    description: string;
    user_name: string;
    user_public_id: string;
    created_at: string;
  }>;
  serverTime?: { dateStr: string; timeLabel: string };
}

export function AdminOverviewSection({
  admin,
  onNavigateTab,
}: {
  admin: AdminUser;
  onNavigateTab?: (tab: string) => void;
}) {
  const { pushToast, adminLang } = useAdminFeedback();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = fromDate && toDate ? `?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}` : '';
      const res = await apiRequest<OverviewData>(`/api/admin/dashboard${qs}`, { auth: 'admin' });
      setData(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async (type: string) => {
    setExporting(type);
    await downloadAdminCsv(type, (msg) => pushToast(msg, 'error'));
    setExporting(null);
  };

  if (loading && !data) {
    return <AdminSectionSkeleton rows={5} />;
  }

  const today = data?.todayStats;
  const pendingDepositsCount = today?.pendingDepositsCount ?? Number(data?.depositStats?.pendingCount || 0);
  const pendingDepositsAmount = today?.pendingDepositsAmount ?? Number(data?.depositStats?.pendingAmount || 0);
  const pendingWithdrawalsCount = Number(data?.withdrawalStats?.pendingCount || 0);
  const pendingWithdrawalsAmount = Number(data?.withdrawalStats?.pendingAmount || 0);
  const totalSettledPayouts = Number(data?.betStats?.totalPayout || 0);
  const netMarginRange = Number(data?.betStats?.totalStake || 0) - totalSettledPayouts;
  const maxDailyVal = Math.max(
    1,
    ...(data?.dailyActivity || []).map((d) => Math.max(Number(d.stakePoints || 0), Number(d.payoutPoints || 0)))
  );

  const canPayments = admin.isSuperAdmin || admin.permissions.includes('manage_payments');
  const canResults = admin.isSuperAdmin || admin.permissions.includes('manage_results');

  return (
    <div className="space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            {adminLang === 'hi' ? 'लाइव एनालिटिक्स और कमांड ओवरव्यू' : 'Live Analytics & Command Overview'}
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            {data?.serverTime
              ? `IST ${data.serverTime.dateStr} · ${data.serverTime.timeLabel} — Real-time platform volume, pending queues, and settlement health`
              : 'Real-time platform volume, pending queues, and settlement health'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
          />
          <span className="text-xs text-[var(--pm-text-muted)]">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
          />
          {(fromDate || toDate) && (
            <AdminButton3D
              variant="glass"
              size="sm"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              Reset
            </AdminButton3D>
          )}
          <AdminButton3D variant="glass" size="md" onClick={load} loading={loading}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </AdminButton3D>
        </div>
      </div>

      {/* 6 Real-Time KPI Glass Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <AdminGlassCard interactive className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--pm-text-muted)] uppercase tracking-wider">
              Total Players
            </span>
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-bold text-[var(--pm-text)]">
            {Number(data?.userStats?.totalUsers || 0).toLocaleString('en-IN')}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span className="text-[var(--pm-success)]">
              Active: {Number(data?.userStats?.activeUsers || 0).toLocaleString('en-IN')}
            </span>
            <span>
              Wallet Liability: ₹{Number(data?.userStats?.totalWalletLiability || 0).toLocaleString('en-IN')}
            </span>
          </div>
        </AdminGlassCard>

        <AdminGlassCard interactive className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--pm-text-muted)] uppercase tracking-wider">
              Today&apos;s Bids &amp; Volume
            </span>
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] flex items-center justify-center">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-bold text-[var(--pm-accent-bright)]">
            ₹{Number(today?.bidsVolume || 0).toLocaleString('en-IN')}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span className="font-mono-num">{Number(today?.bidsCount || 0).toLocaleString('en-IN')} tickets today</span>
            <span className="font-mono-num">Pending: {Number(data?.betStats?.pendingBets || 0)}</span>
          </div>
        </AdminGlassCard>

        <AdminGlassCard interactive className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--pm-text-muted)] uppercase tracking-wider">
              Pending Deposits Queue
            </span>
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/35 text-[var(--pm-success)] flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-bold text-[var(--pm-text)]">
            ₹{pendingDepositsAmount.toLocaleString('en-IN')}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className={pendingDepositsCount > 0 ? 'text-[var(--pm-accent-bright)] font-semibold' : 'text-[var(--pm-text-muted)]'}>
              {pendingDepositsCount} awaiting UTR check
            </span>
            {canPayments && onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('PAYMENTS')}
                className="text-[var(--pm-accent-bright)] hover:underline font-semibold"
              >
                Review Queue →
              </button>
            )}
          </div>
        </AdminGlassCard>

        <AdminGlassCard interactive className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--pm-text-muted)] uppercase tracking-wider">
              Pending Withdrawals
            </span>
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 text-[var(--pm-danger)] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-bold text-[var(--pm-text)]">
            ₹{pendingWithdrawalsAmount.toLocaleString('en-IN')}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className={pendingWithdrawalsCount > 0 ? 'text-[var(--pm-danger)] font-semibold' : 'text-[var(--pm-text-muted)]'}>
              {pendingWithdrawalsCount} requests on hold
            </span>
            {canPayments && onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('PAYMENTS')}
                className="text-[var(--pm-accent-bright)] hover:underline font-semibold"
              >
                Process →
              </button>
            )}
          </div>
        </AdminGlassCard>

        <AdminGlassCard interactive className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--pm-text-muted)] uppercase tracking-wider">
              Settled Payouts
            </span>
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-bold text-[var(--pm-text)]">
            ₹{totalSettledPayouts.toLocaleString('en-IN')}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span className="font-mono-num">Today: ₹{Number(today?.settledPayouts || 0).toLocaleString('en-IN')}</span>
            <span className="font-mono-num">All Stake: ₹{Number(data?.betStats?.totalStake || 0).toLocaleString('en-IN')}</span>
          </div>
        </AdminGlassCard>

        <AdminGlassCard interactive className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--pm-text-muted)] uppercase tracking-wider">
              Net Margin (Stake − Payout)
            </span>
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/35 text-[var(--pm-success)] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`mt-3 font-mono-num text-2xl sm:text-3xl font-bold ${
              netMarginRange >= 0 ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'
            }`}
          >
            {netMarginRange >= 0 ? '+' : ''}₹{netMarginRange.toLocaleString('en-IN')}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span className="font-mono-num">
              Today Net: {Number(today?.netMargin || 0) >= 0 ? '+' : ''}₹{Number(today?.netMargin || 0).toLocaleString('en-IN')}
            </span>
            <span>Approved Dep: ₹{Number(data?.depositStats?.completedTotal || 0).toLocaleString('en-IN')}</span>
          </div>
        </AdminGlassCard>
      </div>

      {/* Quick Action Shortcuts Bar */}
      {onNavigateTab && (
        <AdminGlassCard className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-accent-bright)]">
            Quick Command Shortcuts
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canPayments && (
              <AdminButton3D variant="emerald" size="sm" onClick={() => onNavigateTab('PAYMENTS')}>
                <Wallet className="w-3.5 h-3.5" />
                <span>Deposits ({pendingDepositsCount}) &amp; Withdrawals ({pendingWithdrawalsCount})</span>
              </AdminButton3D>
            )}
            {canResults && (
              <AdminButton3D variant="gold" size="sm" onClick={() => onNavigateTab('RESULTS')}>
                <Award className="w-3.5 h-3.5" />
                <span>Declare / Settle Results</span>
              </AdminButton3D>
            )}
            <AdminButton3D variant="glass" size="sm" onClick={() => onNavigateTab('BETS')}>
              <Flame className="w-3.5 h-3.5" />
              <span>Live Number Exposure</span>
            </AdminButton3D>
            <AdminButton3D variant="glass" size="sm" onClick={() => onNavigateTab('MARKETS')}>
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Markets &amp; Timings</span>
            </AdminButton3D>
          </div>
        </AdminGlassCard>
      )}

      {/* 7-Day Activity Visualizer + CSV Export Center */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <AdminGlassCard className="lg:col-span-8 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
                7-Day Stake vs. Payout Performance
              </h2>
              <p className="text-xs text-[var(--pm-text-muted)]">
                Daily wagering volume compared against settled player payouts
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--pm-text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--pm-accent)]" />
                Stake
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--pm-success)]" />
                Payout
              </span>
            </div>
          </div>

          {!data?.dailyActivity || data.dailyActivity.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--pm-text-muted)]">
              No daily wager activity recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              {data.dailyActivity.map((day) => {
                const stakePct = Math.max(3, Math.round((Number(day.stakePoints || 0) / maxDailyVal) * 100));
                const payoutPct = Number(day.payoutPoints || 0) > 0
                  ? Math.max(3, Math.round((Number(day.payoutPoints || 0) / maxDailyVal) * 100))
                  : 0;
                return (
                  <div key={day.day} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono-num text-[var(--pm-text-secondary)]">{day.day}</span>
                      <span className="font-mono-num text-[var(--pm-text-muted)]">
                        {day.betCount} bets · Stake ₹{Number(day.stakePoints || 0).toLocaleString('en-IN')} · Payout ₹
                        {Number(day.payoutPoints || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--pm-input)] overflow-hidden flex gap-0.5 p-0.5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--pm-cta-from)] to-[var(--pm-cta-to)]"
                        style={{ width: `${stakePct}%` }}
                      />
                    </div>
                    {payoutPct > 0 && (
                      <div className="h-1.5 rounded-full bg-[var(--pm-input)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--pm-success)]"
                          style={{ width: `${payoutPct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </AdminGlassCard>

        <AdminGlassCard className="lg:col-span-4 p-5 space-y-3.5">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
              Safe CSV Data Exports
            </h2>
            <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
              Sanitized spreadsheet exports protected against formula injection
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {[
              { id: 'bets', label: 'Export Bids Ledger (CSV)', allowed: true },
              { id: 'users', label: 'Export Player Directory (CSV)', allowed: true },
              { id: 'ledger', label: 'Export Wallet Passbook (CSV)', allowed: true },
              { id: 'deposits', label: 'Export Deposits & UTRs (CSV)', allowed: canPayments },
              { id: 'withdrawals', label: 'Export Withdrawals (CSV)', allowed: canPayments },
              {
                id: 'audit',
                label: 'Export Immutable Audit Log (CSV)',
                allowed: admin.isSuperAdmin || admin.permissions.includes('view_audit_logs'),
              },
            ]
              .filter((item) => item.allowed)
              .map((item) => (
                <AdminButton3D
                  key={item.id}
                  variant="glass"
                  size="md"
                  loading={exporting === item.id}
                  onClick={() => handleExport(item.id)}
                  className="justify-between w-full"
                >
                  <span>{item.label}</span>
                  <Download className="w-4 h-4 shrink-0" />
                </AdminButton3D>
              ))}
          </div>
        </AdminGlassCard>
      </div>

      {/* Recent Immutable Ledger Stream */}
      <AdminGlassCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--pm-border)] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
              Recent Wallet Ledger Activity
            </h2>
            <p className="text-xs text-[var(--pm-text-muted)]">
              Latest 15 atomic wallet credits, debits, bets, and settlement payouts
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--pm-bg-alt)]/80 text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
              <tr>
                <th className="px-4 py-3 font-semibold">Reference</th>
                <th className="px-4 py-3 font-semibold">Player</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">After</th>
                <th className="px-4 py-3 font-semibold">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pm-border)]">
              {(data?.recentLedger || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--pm-text-muted)]">
                    No ledger entries yet.
                  </td>
                </tr>
              ) : (
                (data?.recentLedger || []).map((row) => (
                  <tr key={row.id} className="hover:bg-[var(--pm-accent-soft)]/30">
                    <td className="px-4 py-3 font-mono-num text-[var(--pm-accent-bright)]">{row.reference_id}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[var(--pm-text)]">{row.user_name}</div>
                      <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">{row.user_public_id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)] text-[10px] font-semibold text-[var(--pm-text-secondary)]">
                        {row.entry_type}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono-num font-bold ${
                        row.amount_points >= 0 ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'
                      }`}
                    >
                      {row.amount_points >= 0 ? '+' : ''}
                      {row.amount_points.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[var(--pm-text)]">
                      {Number(row.balance_after || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-[var(--pm-text-secondary)] max-w-xs truncate">
                      {row.description}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminGlassCard>
    </div>
  );
}

/* ============================================================================
   2. MARKETS, TIMINGS & GAME RULES CONTROL (with Reorder & Allowed Games)
   ============================================================================ */
interface AdminMarketRow {
  id: number;
  slug: string;
  name: string;
  name_hi: string;
  is_starline: number;
  is_gali_disawar?: number;
  open_time: string;
  close_time: string;
  open_bid_enabled: number;
  close_bid_enabled: number;
  is_enabled: number;
  manual_status: 'AUTO' | 'OPEN' | 'CLOSED';
  min_bet_points: number;
  max_bet_points: number;
  display_order: number;
  allowed_games_json: string;
}

function parseAllowedGames(raw: string, isStarline: boolean, isGaliDisawar: boolean): string[] {
  if (isGaliDisawar) return [...GALI_DISAWAR_ALLOWED_GAMES];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(String);
  } catch {
    // fallback
  }
  return isStarline
    ? STARLINE_GAME_OPTIONS.map((g) => g.key)
    : REGULAR_GAME_OPTIONS.map((g) => g.key);
}

export function AdminMarketsSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canManage = admin.isSuperAdmin || admin.permissions.includes('manage_markets');
  const [markets, setMarkets] = useState<AdminMarketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterKind, setFilterKind] = useState<'ALL' | 'REGULAR' | 'STARLINE'>('ALL');
  const [reordering, setReordering] = useState(false);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: '',
    nameHi: '',
    marketCategory: 'REGULAR' as 'REGULAR' | 'STARLINE' | 'GALI_DISAWAR',
    openTime: '15:00',
    closeTime: '17:00',
    minBetPoints: 10,
    maxBetPoints: 50000,
    manualStatus: 'AUTO' as 'AUTO' | 'OPEN' | 'CLOSED',
    isEnabled: true,
    openBidEnabled: true,
    closeBidEnabled: true,
    displayOrder: 50,
    allowedGames: REGULAR_GAME_OPTIONS.map((g) => g.key),
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ markets: AdminMarketRow[] }>('/api/admin/markets', { auth: 'admin' });
      setMarkets(res.markets || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load markets.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      name: '',
      nameHi: '',
      marketCategory: 'REGULAR',
      openTime: '15:00',
      closeTime: '17:00',
      minBetPoints: 10,
      maxBetPoints: 50000,
      manualStatus: 'AUTO',
      isEnabled: true,
      openBidEnabled: true,
      closeBidEnabled: true,
      displayOrder: (markets.length + 1) * 10,
      allowedGames: REGULAR_GAME_OPTIONS.map((g) => g.key),
    });
    setModalOpen(true);
  };

  const openEditModal = (m: AdminMarketRow) => {
    const isStarline = Boolean(m.is_starline);
    const isGali = Boolean(m.is_gali_disawar);
    setEditingId(m.id);
    setForm({
      name: m.name,
      nameHi: m.name_hi || m.name,
      marketCategory: isGali ? 'GALI_DISAWAR' : isStarline ? 'STARLINE' : 'REGULAR',
      openTime: m.open_time || '15:00',
      closeTime: m.close_time || '17:00',
      minBetPoints: Number(m.min_bet_points || 10),
      maxBetPoints: Number(m.max_bet_points || 50000),
      manualStatus: m.manual_status || 'AUTO',
      isEnabled: Boolean(m.is_enabled),
      openBidEnabled: Boolean(m.open_bid_enabled),
      closeBidEnabled: Boolean(m.close_bid_enabled),
      displayOrder: Number(m.display_order || 50),
      allowedGames: parseAllowedGames(m.allowed_games_json, isStarline, isGali),
    });
    setModalOpen(true);
  };

  const handleCategoryChange = (cat: 'REGULAR' | 'STARLINE' | 'GALI_DISAWAR') => {
    setForm((prev) => ({
      ...prev,
      marketCategory: cat,
      closeBidEnabled: cat === 'STARLINE' ? false : prev.closeBidEnabled,
      allowedGames:
        cat === 'GALI_DISAWAR'
          ? [...GALI_DISAWAR_ALLOWED_GAMES]
          : cat === 'STARLINE'
          ? STARLINE_GAME_OPTIONS.map((g) => g.key)
          : REGULAR_GAME_OPTIONS.map((g) => g.key),
    }));
  };

  const toggleAllowedGame = (key: string) => {
    if (form.marketCategory === 'GALI_DISAWAR') return; // Strictly locked to Jodi, Left Digit, Right Digit
    setForm((prev) => {
      const exists = prev.allowedGames.includes(key);
      if (exists && prev.allowedGames.length <= 1) return prev;
      return {
        ...prev,
        allowedGames: exists ? prev.allowedGames.filter((g) => g !== key) : [...prev.allowedGames, key],
      };
    });
  };

  const handleSaveMarket = async () => {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        nameHi: form.nameHi || form.name,
        isStarline: form.marketCategory === 'STARLINE',
        isGaliDisawar: form.marketCategory === 'GALI_DISAWAR',
        openTime: form.openTime,
        closeTime: form.closeTime,
        minBetPoints: Number(form.minBetPoints),
        maxBetPoints: Number(form.maxBetPoints),
        manualStatus: form.manualStatus,
        isEnabled: form.isEnabled,
        openBidEnabled: form.openBidEnabled,
        closeBidEnabled: form.marketCategory === 'STARLINE' ? false : form.closeBidEnabled,
        displayOrder: Number(form.displayOrder),
        allowedGames:
          form.marketCategory === 'GALI_DISAWAR' ? [...GALI_DISAWAR_ALLOWED_GAMES] : form.allowedGames,
      };
      if (editingId) {
        await apiRequest(`/api/admin/markets/${editingId}`, {
          method: 'PUT',
          auth: 'admin',
          body: payload,
        });
        pushToast(`Market ${form.name.toUpperCase()} updated.`, 'success');
      } else {
        await apiRequest('/api/admin/markets', {
          method: 'POST',
          auth: 'admin',
          body: payload,
        });
        pushToast(`Market ${form.name.toUpperCase()} created.`, 'success');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save market.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (m: AdminMarketRow, patch: Record<string, unknown>, label: string) => {
    try {
      await apiRequest(`/api/admin/markets/${m.id}`, {
        method: 'PUT',
        auth: 'admin',
        body: patch,
      });
      pushToast(`${m.name}: ${label}`, 'success');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Market update failed.', 'error');
    }
  };

  const handleMove = async (list: AdminMarketRow[], index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    setReordering(true);
    try {
      const nextList = [...list];
      const [moved] = nextList.splice(index, 1);
      nextList.splice(targetIdx, 0, moved);
      const orderPayload = nextList.map((m, idx) => ({ id: m.id, displayOrder: (idx + 1) * 10 }));
      await apiRequest('/api/admin/markets/reorder', {
        method: 'POST',
        auth: 'admin',
        body: { order: orderPayload },
      });
      pushToast(`Reordered ${moved.name}.`, 'success');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Reorder failed.', 'error');
    } finally {
      setReordering(false);
    }
  };

  const filtered = markets.filter((m) =>
    filterKind === 'ALL' ? true : filterKind === 'STARLINE' ? Boolean(m.is_starline) : !m.is_starline
  );

  const gameOptionsForModal =
    form.marketCategory === 'GALI_DISAWAR'
      ? GALI_DISAWAR_GAME_OPTIONS
      : form.marketCategory === 'STARLINE'
      ? STARLINE_GAME_OPTIONS
      : REGULAR_GAME_OPTIONS;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Markets, Timings &amp; Game Rules Control
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Configure IST schedules, min/max bet limits, display order, and exact allowed games per market. Gali Disawar markets stay strictly limited to Jodi, Left Digit &amp; Right Digit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <AdminButton3D variant="glass" size="md" onClick={load} loading={loading}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </AdminButton3D>
          {canManage && (
            <AdminButton3D variant="gold" size="md" onClick={openCreateModal}>
              <Plus className="w-4 h-4" />
              <span>Create Market</span>
            </AdminButton3D>
          )}
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'ALL', label: `All Markets (${markets.length})` },
            { id: 'REGULAR', label: `Regular Matka (${markets.filter((m) => !m.is_starline).length})` },
            { id: 'STARLINE', label: `Starline (${markets.filter((m) => Boolean(m.is_starline)).length})` },
          ] as const
        ).map((tab) => (
          <AdminButton3D
            key={tab.id}
            variant={filterKind === tab.id ? 'gold' : 'glass'}
            size="sm"
            onClick={() => setFilterKind(tab.id)}
          >
            {tab.label}
          </AdminButton3D>
        ))}
      </div>

      {loading && markets.length === 0 ? (
        <AdminSectionSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <AdminEmptyState
          icon={<SlidersHorizontal className="w-5 h-5" />}
          title="No markets found"
          description="Create your first Regular Matka or Starline market to start accepting player bids."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((m, idx) => {
            const allowed = parseAllowedGames(m.allowed_games_json, Boolean(m.is_starline), Boolean(m.is_gali_disawar));
            return (
              <AdminGlassCard key={m.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  {canManage && (
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={reordering || idx === 0}
                        onClick={() => handleMove(filtered, idx, -1)}
                        aria-label={`Move ${m.name} up`}
                        className="w-8 h-8 rounded-lg bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-accent-bright)] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={reordering || idx === filtered.length - 1}
                        onClick={() => handleMove(filtered, idx, 1)}
                        aria-label={`Move ${m.name} down`}
                        className="w-8 h-8 rounded-lg bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-accent-bright)] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-[var(--pm-text)]">{m.name}</span>
                      <span className="text-xs text-[var(--pm-text-muted)]">({m.name_hi})</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]">
                        {m.is_starline ? 'Starline' : 'Regular Matka'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border ${
                          m.is_enabled
                            ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                            : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                        }`}
                      >
                        {m.is_enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--pm-text-secondary)] font-mono-num">
                      <span>Open: {m.open_time || '--:--'} IST</span>
                      {!m.is_starline && <span>Close: {m.close_time || '--:--'} IST</span>}
                      <span>
                        Limits: ₹{Number(m.min_bet_points || 10)} – ₹{Number(m.max_bet_points || 50000).toLocaleString('en-IN')}
                      </span>
                      <span>Order: #{m.display_order}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {allowed.map((g) => (
                        <span
                          key={g}
                          className="px-2 py-0.5 rounded-md bg-[var(--pm-input)] border border-[var(--pm-border)] text-[10px] text-[var(--pm-text-muted)]"
                        >
                          {g.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={m.manual_status}
                      onChange={(e) =>
                        handleQuickToggle(m, { manualStatus: e.target.value }, `Mode set to ${e.target.value}`)
                      }
                      aria-label={`Schedule mode for ${m.name}`}
                      className="h-10 px-3 rounded-xl pm-admin-input text-xs font-semibold"
                    >
                      <option value="AUTO">AUTO (IST)</option>
                      <option value="OPEN">FORCE OPEN</option>
                      <option value="CLOSED">FORCE CLOSED</option>
                    </select>

                    <AdminButton3D
                      variant={m.is_enabled ? 'crimson' : 'emerald'}
                      size="sm"
                      onClick={() =>
                        handleQuickToggle(m, { isEnabled: !m.is_enabled }, m.is_enabled ? 'Disabled' : 'Enabled')
                      }
                    >
                      {m.is_enabled ? 'Disable' : 'Enable'}
                    </AdminButton3D>

                    <AdminButton3D variant="glass" size="sm" onClick={() => openEditModal(m)}>
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Rules</span>
                    </AdminButton3D>
                  </div>
                )}
              </AdminGlassCard>
            );
          })}
        </div>
      )}

      {/* Create / Edit Market Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="pm-admin-glass-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[var(--pm-text)]">
                {editingId ? `Edit Market: ${form.name}` : 'Create New Market'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Market Name (English)
                </label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. KALYAN ROYAL"
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Hindi / Display Name
                </label>
                <input
                  value={form.nameHi}
                  onChange={(e) => setForm((p) => ({ ...p, nameHi: e.target.value }))}
                  placeholder="e.g. कल्याण रॉयल"
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm"
                />
              </div>

              {!editingId && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Market Category
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'REGULAR', label: 'Regular Matka' },
                        { id: 'STARLINE', label: 'Starline' },
                        { id: 'GALI_DISAWAR', label: 'Gali Disawar (GL-DS)' },
                      ] as const
                    ).map((cat) => (
                      <AdminButton3D
                        key={cat.id}
                        variant={form.marketCategory === cat.id ? 'gold' : 'glass'}
                        size="sm"
                        onClick={() => handleCategoryChange(cat.id)}
                      >
                        {cat.label}
                      </AdminButton3D>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Open Time (24h IST)
                </label>
                <input
                  type="time"
                  value={form.openTime}
                  onChange={(e) => setForm((p) => ({ ...p, openTime: e.target.value }))}
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Close Time (24h IST)
                </label>
                <input
                  type="time"
                  value={form.closeTime}
                  disabled={form.marketCategory === 'STARLINE'}
                  onChange={(e) => setForm((p) => ({ ...p, closeTime: e.target.value }))}
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Min Bet (Points)
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.minBetPoints}
                  onChange={(e) => setForm((p) => ({ ...p, minBetPoints: Number(e.target.value) }))}
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Max Bet (Points)
                </label>
                <input
                  type="number"
                  min={10}
                  value={form.maxBetPoints}
                  onChange={(e) => setForm((p) => ({ ...p, maxBetPoints: Number(e.target.value) }))}
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Schedule Override Mode
                </label>
                <select
                  value={form.manualStatus}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, manualStatus: e.target.value as 'AUTO' | 'OPEN' | 'CLOSED' }))
                  }
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm"
                >
                  <option value="AUTO">AUTO (Follow IST Schedule)</option>
                  <option value="OPEN">FORCE OPEN</option>
                  <option value="CLOSED">FORCE CLOSED</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Display Order
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.displayOrder}
                  onChange={(e) => setForm((p) => ({ ...p, displayOrder: Number(e.target.value) }))}
                  className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num"
                />
              </div>
            </div>

            {/* Allowed Games Matrix */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[var(--pm-text-secondary)]">
                  Allowed Games for This Market
                </label>
                {form.marketCategory === 'GALI_DISAWAR' && (
                  <span className="text-[11px] font-semibold text-[var(--pm-accent-bright)]">
                    Locked to Gali Disawar 3-Game Standard
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {gameOptionsForModal.map((opt) => {
                  const checked = form.allowedGames.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={form.marketCategory === 'GALI_DISAWAR'}
                      onClick={() => toggleAllowedGame(opt.key)}
                      className={`px-3 py-2.5 rounded-xl border text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                        checked
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-text)]'
                          : 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {checked && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--pm-success)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--pm-border)]">
              <AdminButton3D variant="glass" size="md" onClick={() => setModalOpen(false)}>
                Cancel
              </AdminButton3D>
              <AdminButton3D variant="gold" size="md" loading={saving} onClick={handleSaveMarket}>
                {editingId ? 'Save Market Changes' : 'Create Market'}
              </AdminButton3D>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. GAME RATES MANAGER (with Live Multiplier Preview & Enable Toggles)
   ============================================================================ */
interface RateEditRow {
  rate_key: string;
  label: string;
  label_hi: string;
  base_points: number;
  payout_points: number;
  is_enabled: number;
  updated_at: string;
  updated_by?: string;
}

export function AdminRatesSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canManage = admin.isSuperAdmin || admin.permissions.includes('manage_rates');
  const [rates, setRates] = useState<RateEditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ rates: RateEditRow[] }>('/api/admin/rates', { auth: 'admin' });
      setRates(res.rates || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load game rates.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const updateRow = (key: string, field: 'base_points' | 'payout_points' | 'is_enabled', val: number) => {
    setRates((prev) => prev.map((r) => (r.rate_key === key ? { ...r, [field]: val } : r)));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/admin/rates', {
        method: 'PUT',
        auth: 'admin',
        body: {
          rates: rates.map((r) => ({
            rate_key: r.rate_key,
            base_points: Number(r.base_points),
            payout_points: Number(r.payout_points),
            is_enabled: Boolean(r.is_enabled),
          })),
        },
      });
      pushToast('Game rates updated and logged to immutable audit trail.', 'success');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save rates.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && rates.length === 0) return <AdminSectionSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Game Rates &amp; Payout Multipliers
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Configure live winning multipliers across all Matka &amp; Gali Disawar game types. Changes apply to new tickets immediately.
          </p>
        </div>

        {canManage && (
          <AdminButton3D variant="gold" size="md" loading={saving} onClick={handleSave}>
            <CheckCircle2 className="w-4 h-4" />
            <span>Save All Rates</span>
          </AdminButton3D>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {rates.map((r) => {
          const mult = r.base_points > 0 ? (r.payout_points / r.base_points).toFixed(2).replace(/\.00$/, '') : '0';
          return (
            <AdminGlassCard key={r.rate_key} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-display text-base font-semibold text-[var(--pm-text)]">{r.label}</div>
                  <div className="text-xs text-[var(--pm-text-muted)]">
                    {r.label_hi} · <span className="font-mono-num">{r.rate_key}</span>
                  </div>
                </div>
                <AdminButton3D
                  variant={r.is_enabled ? 'emerald' : 'glass'}
                  size="sm"
                  disabled={!canManage}
                  onClick={() => updateRow(r.rate_key, 'is_enabled', r.is_enabled ? 0 : 1)}
                >
                  {r.is_enabled ? 'Active' : 'Disabled'}
                </AdminButton3D>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
                    Base Stake (Pts)
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={!canManage}
                    value={r.base_points}
                    onChange={(e) => updateRow(r.rate_key, 'base_points', Math.max(1, Number(e.target.value)))}
                    className="w-full h-11 px-3 rounded-xl pm-admin-input font-mono-num text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
                    Win Payout (Pts)
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={!canManage}
                    value={r.payout_points}
                    onChange={(e) => updateRow(r.rate_key, 'payout_points', Math.max(1, Number(e.target.value)))}
                    className="w-full h-11 px-3 rounded-xl pm-admin-input font-mono-num text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--pm-border)] text-xs">
                <span className="text-[var(--pm-text-muted)]">Live Payout Preview</span>
                <span className="font-mono-num font-bold text-[var(--pm-accent-bright)]">
                  ₹{r.base_points} → ₹{Number(r.payout_points).toLocaleString('en-IN')} ({mult}×)
                </span>
              </div>
            </AdminGlassCard>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   4. BIDS & LIVE NUMBER EXPOSURE MONITOR
   ============================================================================ */
interface ExposureItem {
  selection: string;
  game_type: string;
  session: string;
  market_id: number;
  market_name: string;
  bet_count: number;
  unique_players: number;
  total_stake: number;
  potential_payout: number;
}

export function AdminBetsSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canCorrect = admin.isSuperAdmin || admin.permissions.includes('manage_bets');
  const [viewMode, setViewMode] = useState<'EXPOSURE' | 'BIDS'>('EXPOSURE');
  const [markets, setMarkets] = useState<Array<{ id: number; name: string }>>([]);

  // Shared filters
  const [marketId, setMarketId] = useState('');
  const [date, setDate] = useState('');
  const [gameType, setGameType] = useState('ALL');
  const [status, setStatus] = useState('PENDING');
  const [session, setSession] = useState('ALL');
  const [search, setSearch] = useState('');

  // Exposure data
  const [exposure, setExposure] = useState<{
    date: string;
    totalSelections: number;
    totalStake: number;
    maxPotentialPayout: number;
    items: ExposureItem[];
  } | null>(null);

  // Bids data
  const [bets, setBets] = useState<Array<Record<string, unknown>>>([]);
  const [corrections, setCorrections] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [confirmCfg, setConfirmCfg] = useState<AdminConfirmConfig | null>(null);

  useEffect(() => {
    apiRequest<{ markets: Array<{ id: number; name: string }> }>('/api/admin/markets', { auth: 'admin' })
      .then((res) => setMarkets(res.markets || []))
      .catch(() => {});
  }, []);

  const loadExposure = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (marketId) qs.set('marketId', marketId);
      if (date) qs.set('date', date);
      if (gameType !== 'ALL') qs.set('gameType', gameType);
      if (session !== 'ALL') qs.set('session', session);
      if (status !== 'ALL') qs.set('status', status);
      const res = await apiRequest<{
        date: string;
        totalSelections: number;
        totalStake: number;
        maxPotentialPayout: number;
        items: ExposureItem[];
      }>(`/api/admin/bets/exposure?${qs.toString()}`, { auth: 'admin' });
      setExposure(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load number exposure.', 'error');
    } finally {
      setLoading(false);
    }
  }, [marketId, date, gameType, session, status, pushToast]);

  const loadBets = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (marketId) qs.set('marketId', marketId);
      if (date) qs.set('date', date);
      if (gameType !== 'ALL') qs.set('gameType', gameType);
      if (status !== 'ALL') qs.set('status', status);
      const res = await apiRequest<{
        bets: Array<Record<string, unknown>>;
        corrections: Array<Record<string, unknown>>;
      }>(`/api/admin/bets?${qs.toString()}`, { auth: 'admin' });
      setBets(res.bets || []);
      setCorrections(res.corrections || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load bids.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, marketId, date, gameType, status, pushToast]);

  useEffect(() => {
    if (viewMode === 'EXPOSURE') loadExposure();
    else loadBets();
  }, [viewMode, loadExposure, loadBets]);

  const maxStake = Math.max(1, ...(exposure?.items || []).map((i) => Number(i.total_stake || 0)));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Bids &amp; Live Number Exposure Monitor
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Inspect real-time digit, jodi, and pana liability before declaring results, or audit individual player tickets.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <AdminButton3D
            variant={viewMode === 'EXPOSURE' ? 'gold' : 'glass'}
            size="md"
            onClick={() => setViewMode('EXPOSURE')}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Number Load / Exposure</span>
          </AdminButton3D>
          <AdminButton3D
            variant={viewMode === 'BIDS' ? 'gold' : 'glass'}
            size="md"
            onClick={() => setViewMode('BIDS')}
          >
            <ClipboardList className="w-4 h-4" />
            <span>All Bids Ledger</span>
          </AdminButton3D>
        </div>
      </div>

      {/* Filter Bar */}
      <AdminGlassCard className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        {viewMode === 'BIDS' && (
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[var(--pm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, player, mobile, digit..."
              className="w-full h-11 pl-9 pr-3 rounded-xl pm-admin-input text-xs"
            />
          </div>
        )}

        <select
          value={marketId}
          onChange={(e) => setMarketId(e.target.value)}
          aria-label="Filter by market"
          className="h-11 px-3 rounded-xl pm-admin-input text-xs"
        >
          <option value="">All Markets</option>
          {markets.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Filter by date"
          className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
        />

        <select
          value={gameType}
          onChange={(e) => setGameType(e.target.value)}
          aria-label="Filter by game type"
          className="h-11 px-3 rounded-xl pm-admin-input text-xs"
        >
          {ALL_GAME_FILTER_OPTIONS.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </select>

        {viewMode === 'EXPOSURE' && (
          <select
            value={session}
            onChange={(e) => setSession(e.target.value)}
            aria-label="Filter by session"
            className="h-11 px-3 rounded-xl pm-admin-input text-xs"
          >
            <option value="ALL">All Sessions</option>
            <option value="OPEN">Open Session</option>
            <option value="CLOSE">Close Session</option>
          </select>
        )}

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
          className="h-11 px-3 rounded-xl pm-admin-input text-xs"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Pending Only</option>
          <option value="WON">Won</option>
          <option value="LOST">Lost</option>
        </select>

        <AdminButton3D
          variant="glass"
          size="md"
          loading={loading}
          onClick={viewMode === 'EXPOSURE' ? loadExposure : loadBets}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </AdminButton3D>
      </AdminGlassCard>

      {viewMode === 'EXPOSURE' ? (
        <div className="space-y-4">
          {/* Exposure Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <AdminGlassCard className="p-4">
              <div className="text-xs text-[var(--pm-text-muted)]">Active Selections ({exposure?.date || 'Today'})</div>
              <div className="mt-1.5 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
                {Number(exposure?.totalSelections || 0).toLocaleString('en-IN')}
              </div>
            </AdminGlassCard>
            <AdminGlassCard className="p-4">
              <div className="text-xs text-[var(--pm-text-muted)]">Total Stake Exposure</div>
              <div className="mt-1.5 font-mono-num text-2xl font-bold text-[var(--pm-accent-bright)]">
                ₹{Number(exposure?.totalStake || 0).toLocaleString('en-IN')}
              </div>
            </AdminGlassCard>
            <AdminGlassCard className="p-4">
              <div className="text-xs text-[var(--pm-text-muted)]">Peak Single-Number Liability</div>
              <div className="mt-1.5 font-mono-num text-2xl font-bold text-[var(--pm-danger)]">
                ₹{Number(exposure?.maxPotentialPayout || 0).toLocaleString('en-IN')}
              </div>
            </AdminGlassCard>
          </div>

          {loading && !exposure ? (
            <AdminSectionSkeleton rows={5} />
          ) : !exposure?.items?.length ? (
            <AdminEmptyState
              icon={<BarChart3 className="w-5 h-5" />}
              title="No number load for selected filters"
              description="Adjust the market, date, or status filter to view live stake distribution across digits, jodis, and panas."
            />
          ) : (
            <AdminGlassCard className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--pm-bg-alt)]/80 text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Selection</th>
                      <th className="px-4 py-3 font-semibold">Market &amp; Game</th>
                      <th className="px-4 py-3 font-semibold text-right">Bets / Players</th>
                      <th className="px-4 py-3 font-semibold text-right">Total Stake</th>
                      <th className="px-4 py-3 font-semibold text-right">Potential Payout</th>
                      <th className="px-4 py-3 font-semibold w-40">Load Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]">
                    {exposure.items.map((item, idx) => {
                      const pct = Math.max(4, Math.round((Number(item.total_stake) / maxStake) * 100));
                      return (
                        <tr key={`${item.market_id}-${item.game_type}-${item.session}-${item.selection}-${idx}`}>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center justify-center min-w-[44px] px-2.5 py-1 rounded-lg bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] font-mono-num font-bold text-sm text-[var(--pm-accent-bright)]">
                              {item.selection}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[var(--pm-text)]">{item.market_name}</div>
                            <div className="text-[11px] text-[var(--pm-text-muted)]">
                              {item.game_type.replace(/_/g, ' ')} · {item.session}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-[var(--pm-text-secondary)]">
                            {item.bet_count} bets · {item.unique_players} users
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num font-bold text-[var(--pm-text)]">
                            ₹{Number(item.total_stake).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num font-bold text-[var(--pm-danger)]">
                            ₹{Number(item.potential_payout).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3">
                            <div className="h-2 rounded-full bg-[var(--pm-input)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[var(--pm-cta-from)] to-[var(--pm-danger)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </AdminGlassCard>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {loading && bets.length === 0 ? (
            <AdminSectionSkeleton rows={6} />
          ) : bets.length === 0 ? (
            <AdminEmptyState
              icon={<ClipboardList className="w-5 h-5" />}
              title="No matching bids"
              description="Try clearing the search query or changing the market/date filter."
            />
          ) : (
            <AdminGlassCard className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--pm-bg-alt)]/80 text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Ref / Date</th>
                      <th className="px-4 py-3 font-semibold">Player</th>
                      <th className="px-4 py-3 font-semibold">Market &amp; Game</th>
                      <th className="px-4 py-3 font-semibold">Selection</th>
                      <th className="px-4 py-3 font-semibold text-right">Stake</th>
                      <th className="px-4 py-3 font-semibold text-right">Win</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      {canCorrect && <th className="px-4 py-3 font-semibold text-right">Audit Note</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]">
                    {bets.map((b) => (
                      <tr key={String(b.id)} className="hover:bg-[var(--pm-accent-soft)]/25">
                        <td className="px-4 py-3 font-mono-num">
                          <div className="text-[var(--pm-accent-bright)] font-semibold">{String(b.reference_id)}</div>
                          <div className="text-[11px] text-[var(--pm-text-muted)]">{String(b.bet_date)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[var(--pm-text)]">{String(b.user_name)}</div>
                          <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                            {String(b.user_mobile)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[var(--pm-text)]">{String(b.market_name)}</div>
                          <div className="text-[11px] text-[var(--pm-text-muted)]">
                            {String(b.game_type).replace(/_/g, ' ')} · {String(b.session)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-num font-bold text-[var(--pm-accent-bright)]">
                          {String(b.selection)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-[var(--pm-text)]">
                          ₹{Number(b.stake_points || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-[var(--pm-success)]">
                          {Number(b.win_points || 0) > 0 ? `₹${Number(b.win_points).toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              b.status === 'WON'
                                ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                                : b.status === 'LOST'
                                ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                                : 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
                            }`}
                          >
                            {String(b.status)}
                          </span>
                        </td>
                        {canCorrect && (
                          <td className="px-4 py-3 text-right">
                            <AdminButton3D
                              variant="glass"
                              size="sm"
                              onClick={() =>
                                setConfirmCfg({
                                  title: `Record Immutable Audit Note · ${String(b.reference_id)}`,
                                  description:
                                    'Original bet records are never overwritten or deleted. Adding a correction note creates a permanent linked audit entry.',
                                  confirmLabel: 'Record Note',
                                  variant: 'gold',
                                  requireReason: true,
                                  minReasonLength: 5,
                                  reasonPlaceholder: 'Enter discrepancy or audit verification details...',
                                  onConfirm: async (reason) => {
                                    await apiRequest(`/api/admin/bets/${b.id}/correct`, {
                                      method: 'POST',
                                      auth: 'admin',
                                      body: { correctedSelection: String(b.selection), reason },
                                    });
                                    pushToast('Immutable bet audit note recorded.', 'success');
                                    loadBets();
                                  },
                                })
                              }
                            >
                              Log Note
                            </AdminButton3D>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </AdminGlassCard>
          )}

          {corrections.length > 0 && (
            <AdminGlassCard className="p-4 space-y-2">
              <div className="text-xs font-semibold text-[var(--pm-accent-bright)] uppercase tracking-wider">
                Linked Bet Correction Audit Entries ({corrections.length})
              </div>
              <div className="space-y-1.5 text-xs text-[var(--pm-text-secondary)]">
                {corrections.slice(0, 8).map((c) => (
                  <div
                    key={String(c.id)}
                    className="p-2.5 rounded-xl bg-[var(--pm-input)]/70 border border-[var(--pm-border)] flex flex-wrap justify-between gap-2"
                  >
                    <span>
                      Bet #{String(c.bet_id)} · {String(c.admin_name)}: {String(c.reason)}
                    </span>
                    <span className="font-mono-num text-[var(--pm-text-muted)]">{String(c.created_at)}</span>
                  </div>
                ))}
              </div>
            </AdminGlassCard>
          )}
        </div>
      )}

      <AdminConfirmModal config={confirmCfg} onClose={() => setConfirmCfg(null)} />
    </div>
  );
}

/* ============================================================================
   5. RESULT DECLARATION, SAFE SETTLEMENT & CORRECTION HISTORY
   ============================================================================ */
interface ResultRow {
  id: number;
  market_id: number;
  market_name: string;
  is_starline: number;
  result_date: string;
  open_pana: string | null;
  close_pana: string | null;
  jodi: string | null;
  status: string;
  scheduled_publish_at: string | null;
  published_at: string | null;
  updated_by: string | null;
}

interface SettlementPreviewData {
  marketName: string;
  resultDate: string;
  resultDisplay: string;
  affectedBets: number;
  winningBets: number;
  losingBets: number;
  totalStake: number;
  totalPayout: number;
  netHouse: number;
}

export function AdminResultsSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canManage = admin.isSuperAdmin || admin.permissions.includes('manage_results');

  const [markets, setMarkets] = useState<Array<{ id: number; name: string; is_starline: number }>>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [archive, setArchive] = useState<ResultHistoryRecord[]>([]);
  const [archiveCategory, setArchiveCategory] = useState<'ALL' | 'MAIN' | 'STARLINE' | 'GALI_DISAWAR'>('ALL');
  const [archiveMarketId, setArchiveMarketId] = useState<string>('');
  const [archiveDate, setArchiveDate] = useState<string>('');
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [dailyCycle, setDailyCycle] = useState<DailyCycleStatus | null>(null);
  const [resetTimeInput, setResetTimeInput] = useState('01:00');
  const [savingResetTime, setSavingResetTime] = useState(false);
  const [loading, setLoading] = useState(true);
  const [todayDate, setTodayDate] = useState('');

  // Draft form
  const [marketId, setMarketId] = useState('');
  const [resultDate, setResultDate] = useState('');
  const [openPana, setOpenPana] = useState('');
  const [closePana, setClosePana] = useState('');
  const [directJodi, setDirectJodi] = useState('');
  const [scheduledPublishAt, setScheduledPublishAt] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);

  // Preview & Publish Modal
  const [previewTargetId, setPreviewTargetId] = useState<number | null>(null);
  const [previewData, setPreviewData] = useState<SettlementPreviewData | null>(null);
  const [publishing, setPublishing] = useState(false);

  // Correction Modal
  const [correctTarget, setCorrectTarget] = useState<ResultRow | null>(null);
  const [corrOpen, setCorrOpen] = useState('');
  const [corrClose, setCorrClose] = useState('');
  const [corrJodi, setCorrJodi] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [correcting, setCorrecting] = useState(false);

  const loadArchive = useCallback(async () => {
    setArchiveLoading(true);
    try {
      const qs = new URLSearchParams();
      if (archiveCategory !== 'ALL') qs.set('category', archiveCategory);
      if (archiveMarketId) qs.set('marketId', archiveMarketId);
      if (archiveDate) qs.set('date', archiveDate);
      qs.set('limit', '200');
      const hRes = await apiRequest<{
        history: Array<Record<string, unknown>>;
        archive?: ResultHistoryRecord[];
        dailyCycle?: DailyCycleStatus;
      }>(`/api/admin/results/history?${qs.toString()}`, { auth: 'admin' });
      setHistory(hRes.history || []);
      setArchive(hRes.archive || []);
      if (hRes.dailyCycle) {
        setDailyCycle(hRes.dailyCycle);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load result archive.', 'error');
    } finally {
      setArchiveLoading(false);
    }
  }, [archiveCategory, archiveMarketId, archiveDate, pushToast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, rRes] = await Promise.all([
        apiRequest<{ markets: Array<{ id: number; name: string; is_starline: number }> }>('/api/admin/markets', {
          auth: 'admin',
        }),
        apiRequest<{ results: ResultRow[]; todayDate: string; dailyCycle?: DailyCycleStatus }>('/api/admin/results', {
          auth: 'admin',
        }),
      ]);
      setMarkets(mRes.markets || []);
      setResults(rRes.results || []);
      setTodayDate(rRes.todayDate || '');
      setResultDate((prev) => prev || rRes.todayDate || '');
      if (rRes.dailyCycle) {
        setDailyCycle(rRes.dailyCycle);
        setResetTimeInput(rRes.dailyCycle.resetTimeHHMM || '01:00');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load results.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  const handleSaveResetTime = async () => {
    setSavingResetTime(true);
    try {
      const res = await apiRequest<{ success: boolean; dailyCycle: DailyCycleStatus }>(
        '/api/admin/results/daily-reset-time',
        {
          method: 'PUT',
          auth: 'admin',
          body: { resetTimeHHMM: resetTimeInput },
        }
      );
      setDailyCycle(res.dailyCycle);
      setTodayDate(res.dailyCycle.activeMarketDate);
      pushToast(`Daily market reset schedule saved (${res.dailyCycle.resetTimeHHMM} IST).`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update daily reset schedule.', 'error');
    } finally {
      setSavingResetTime(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!marketId) {
      pushToast('Please select a market first.', 'error');
      return;
    }
    setSavingDraft(true);
    try {
      const res = await apiRequest<{ resultId: number; display: string; status: string }>('/api/admin/results', {
        method: 'POST',
        auth: 'admin',
        body: {
          marketId: Number(marketId),
          resultDate: resultDate || todayDate,
          openPana: openPana.trim() || null,
          closePana: closePana.trim() || null,
          jodi: directJodi.trim() || null,
          scheduledPublishAt: scheduledPublishAt.trim() || null,
        },
      });
      pushToast(`Result saved as ${res.status}: ${res.display}. Preview impact before publishing.`, 'success');
      setOpenPana('');
      setClosePana('');
      setDirectJodi('');
      setScheduledPublishAt('');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save result draft.', 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePreview = async (id: number) => {
    try {
      const res = await apiRequest<{ preview: SettlementPreviewData }>(`/api/admin/results/${id}/preview`, {
        auth: 'admin',
      });
      setPreviewTargetId(id);
      setPreviewData(res.preview);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not compute settlement preview.', 'error');
    }
  };

  const handleConfirmPublish = async () => {
    if (!previewTargetId) return;
    setPublishing(true);
    try {
      await apiRequest(`/api/admin/results/${previewTargetId}/publish`, {
        method: 'POST',
        auth: 'admin',
        body: { confirmed: true },
      });
      pushToast('Result published and winning tickets settled atomically!', 'success');
      setPreviewTargetId(null);
      setPreviewData(null);
      load();
      loadArchive();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Publish failed.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const openCorrectionModal = (row: ResultRow) => {
    setCorrectTarget(row);
    setCorrOpen(row.open_pana || '');
    setCorrClose(row.close_pana || '');
    setCorrJodi(row.jodi || '');
    setCorrReason('');
  };

  const handleApplyCorrection = async () => {
    if (!correctTarget) return;
    if (corrReason.trim().length < 8) {
      pushToast('Mandatory correction reason must be at least 8 characters.', 'error');
      return;
    }
    setCorrecting(true);
    try {
      const res = await apiRequest<{
        summary: { newDisplay: string; reconciledBets: number; netDeltaPoints: number };
      }>(`/api/admin/results/${correctTarget.id}/correct`, {
        method: 'POST',
        auth: 'admin',
        body: {
          openPana: corrOpen.trim() || null,
          closePana: corrClose.trim() || null,
          jodi: corrJodi.trim() || null,
          reason: corrReason.trim(),
          confirmed: true,
        },
      });
      pushToast(
        `Result corrected to ${res.summary.newDisplay}. Reconciled ${res.summary.reconciledBets} bets atomically.`,
        'success'
      );
      setCorrectTarget(null);
      load();
      loadArchive();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Correction failed.', 'error');
    } finally {
      setCorrecting(false);
    }
  };

  const selectedMarket = markets.find((m) => String(m.id) === marketId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Result Declaration &amp; Safe Atomic Settlement
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Draft → Preview affected winning bets &amp; total liability → Confirm &amp; Publish. Published results can be corrected with mandatory audit reason &amp; atomic wallet reconciliation.
          </p>
        </div>
        <AdminButton3D
          variant="glass"
          size="md"
          onClick={() => {
            load();
            loadArchive();
          }}
          loading={loading}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </AdminButton3D>
      </div>

      {/* Daily 1:00 AM IST Reset & Market Cycle Status */}
      <AdminGlassCard className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="font-display text-sm font-semibold text-[var(--pm-text)]">
              Daily Market Reset Cycle (Asia/Kolkata IST)
            </div>
            <div className="text-xs text-[var(--pm-text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Active Cycle Date:{' '}
                <strong className="font-mono-num text-[var(--pm-accent-bright)]">
                  {dailyCycle?.activeMarketDate || todayDate || '—'}
                </strong>
              </span>
              <span>
                Reset Time:{' '}
                <strong className="font-mono-num text-[var(--pm-text)]">
                  {dailyCycle?.resetTimeHHMM || '01:00'} IST
                </strong>
              </span>
              {dailyCycle?.lastDailyResetDate && (
                <span>
                  Last Rollover:{' '}
                  <strong className="font-mono-num text-[var(--pm-success)]">
                    {dailyCycle.lastDailyResetDate}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {canManage && (
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="time"
              aria-label="Daily IST reset time"
              value={resetTimeInput}
              onChange={(e) => setResetTimeInput(e.target.value)}
              className="h-10 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
            />
            <AdminButton3D
              variant="gold"
              size="sm"
              loading={savingResetTime}
              onClick={handleSaveResetTime}
            >
              <span>Save IST Reset</span>
            </AdminButton3D>
          </div>
        )}
      </AdminGlassCard>

      {/* Draft / Schedule Builder */}
      {canManage && (
        <AdminGlassCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
              Step 1 — Create Result Draft or Schedule Auto-Publish
            </h2>
            {todayDate && (
              <AdminButton3D
                variant="glass"
                size="sm"
                onClick={() => setScheduledPublishAt(`${resultDate || todayDate}T01:00`)}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Preset 1:00 AM IST</span>
              </AdminButton3D>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <select
              value={marketId}
              onChange={(e) => setMarketId(e.target.value)}
              className="lg:col-span-2 h-11 px-3 rounded-xl pm-admin-input text-xs"
            >
              <option value="">Select Market...</option>
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.is_starline ? '(Starline)' : ''}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={resultDate}
              onChange={(e) => setResultDate(e.target.value)}
              className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
            />

            <input
              value={openPana}
              onChange={(e) => setOpenPana(e.target.value.replace(/\D/g, '').slice(0, 3))}
              placeholder="Open Pana (3 digits)"
              className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
            />

            <input
              value={closePana}
              disabled={Boolean(selectedMarket?.is_starline)}
              onChange={(e) => setClosePana(e.target.value.replace(/\D/g, '').slice(0, 3))}
              placeholder="Close Pana (3 digits)"
              className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num disabled:opacity-45"
            />

            <input
              value={directJodi}
              disabled={Boolean(selectedMarket?.is_starline)}
              onChange={(e) => setDirectJodi(e.target.value.replace(/\D/g, '').slice(0, 2))}
              placeholder="Direct Jodi (opt)"
              className="h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num disabled:opacity-45"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--pm-text-muted)]">Optional Auto-Schedule (IST):</span>
              <input
                type="datetime-local"
                value={scheduledPublishAt}
                onChange={(e) => setScheduledPublishAt(e.target.value)}
                className="h-10 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
              />
            </div>

            <AdminButton3D variant="gold" size="md" loading={savingDraft} onClick={handleSaveDraft}>
              <Award className="w-4 h-4" />
              <span>{scheduledPublishAt ? 'Save Scheduled Result' : 'Save Draft for Preview'}</span>
            </AdminButton3D>
          </div>
        </AdminGlassCard>
      )}

      {/* Results Queue & Published List */}
      <AdminGlassCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--pm-border)]">
          <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
            Step 2 — Preview Settlement, Publish &amp; Correction Controls
          </h2>
        </div>
        {loading && results.length === 0 ? (
          <div className="p-6">
            <AdminSectionSkeleton rows={4} />
          </div>
        ) : results.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--pm-text-muted)]">No results created yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--pm-bg-alt)]/80 text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Market &amp; Date</th>
                  <th className="px-4 py-3 font-semibold">Numbers</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Updated By</th>
                  {canManage && <th className="px-4 py-3 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pm-border)]">
                {results.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--pm-accent-soft)]/25">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[var(--pm-text)]">{r.market_name}</div>
                      <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">{r.result_date}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-num font-bold text-sm text-[var(--pm-accent-bright)]">
                      {r.open_pana || '***'} - {r.jodi || '**'} - {r.is_starline ? 'SL' : r.close_pana || '***'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                          r.status === 'PUBLISHED'
                            ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                            : 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--pm-text-muted)]">{r.updated_by || 'SYSTEM'}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <AdminButton3D variant="glass" size="sm" onClick={() => handlePreview(r.id)}>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview &amp; Publish</span>
                          </AdminButton3D>
                          {r.status === 'PUBLISHED' && (
                            <AdminButton3D variant="crimson" size="sm" onClick={() => openCorrectionModal(r)}>
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Correct</span>
                            </AdminButton3D>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminGlassCard>

      {/* Permanent Date-Wise Result History Archive */}
      <AdminGlassCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--pm-accent-bright)]" />
            <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
              Permanent Date-Wise Result History Archive
            </h2>
            <span className="font-mono-num text-[11px] text-[var(--pm-text-muted)]">
              ({archive.length} rows)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter archive by category"
              value={archiveCategory}
              onChange={(e) =>
                setArchiveCategory(e.target.value as 'ALL' | 'MAIN' | 'STARLINE' | 'GALI_DISAWAR')
              }
              className="h-9 px-2.5 rounded-xl pm-admin-input text-xs"
            >
              <option value="ALL">All Categories</option>
              <option value="MAIN">Main Markets</option>
              <option value="STARLINE">Starline</option>
              <option value="GALI_DISAWAR">Gali Disawar</option>
            </select>
            <select
              aria-label="Filter archive by market"
              value={archiveMarketId}
              onChange={(e) => setArchiveMarketId(e.target.value)}
              className="h-9 px-2.5 rounded-xl pm-admin-input text-xs"
            >
              <option value="">All Markets</option>
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Filter archive by date"
              value={archiveDate}
              onChange={(e) => setArchiveDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl pm-admin-input text-xs font-mono-num"
            />
            {(archiveCategory !== 'ALL' || archiveMarketId || archiveDate) && (
              <AdminButton3D
                variant="glass"
                size="sm"
                onClick={() => {
                  setArchiveCategory('ALL');
                  setArchiveMarketId('');
                  setArchiveDate('');
                }}
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </AdminButton3D>
            )}
          </div>
        </div>

        {archiveLoading && archive.length === 0 ? (
          <AdminSectionSkeleton rows={3} />
        ) : archive.length === 0 ? (
          <p className="text-xs text-[var(--pm-text-muted)]">
            No archived results match the selected filters.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-xl border border-[var(--pm-border)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--pm-bg-alt)]/90 text-[var(--pm-text-muted)] border-b border-[var(--pm-border)] sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Date</th>
                  <th className="px-3.5 py-2.5 font-semibold">Market</th>
                  <th className="px-3.5 py-2.5 font-semibold">Category</th>
                  <th className="px-3.5 py-2.5 font-semibold">Full Result</th>
                  <th className="px-3.5 py-2.5 font-semibold">Open / Jodi / Close</th>
                  <th className="px-3.5 py-2.5 font-semibold">Published By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pm-border)]">
                {archive.map((row) => (
                  <tr key={`${row.market_id}-${row.market_date}-${row.id}`} className="hover:bg-[var(--pm-accent-soft)]/20">
                    <td className="px-3.5 py-2.5 font-mono-num text-[var(--pm-text)] whitespace-nowrap">
                      {row.market_date}
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-[var(--pm-text)]">
                      {row.market_name}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-[var(--pm-text-secondary)]">
                        {row.market_category}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num font-bold text-sm text-[var(--pm-accent-bright)] whitespace-nowrap">
                      {row.full_result}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono-num text-[11px] text-[var(--pm-text-muted)] whitespace-nowrap">
                      {row.open_pana || '—'} / {row.jodi || '—'} / {row.close_pana || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-[11px] text-[var(--pm-text-muted)]">
                      <div>{row.source_actor}</div>
                      <div className="font-mono-num text-[10px] opacity-75">{row.published_at}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminGlassCard>

      {/* Immutable Result & Correction History */}
      <AdminGlassCard className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--pm-success)]" />
          <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
            Immutable Result &amp; Correction Audit Trail
          </h2>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-[var(--pm-text-muted)]">No result audit events recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {history.slice(0, 20).map((h) => (
              <div
                key={String(h.id)}
                className="p-3 rounded-xl bg-[var(--pm-input)]/75 border border-[var(--pm-border)] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span
                    className={`font-semibold mr-2 ${
                      String(h.action).includes('CORRECT')
                        ? 'text-[var(--pm-danger)]'
                        : 'text-[var(--pm-accent-bright)]'
                    }`}
                  >
                    {String(h.action)}
                  </span>
                  <span className="text-[var(--pm-text)]">{String(h.actor_name)}</span>
                  <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)] truncate max-w-xl mt-0.5">
                    {String(h.details_json || '')}
                  </div>
                </div>
                <span className="font-mono-num text-[11px] text-[var(--pm-text-muted)] shrink-0">
                  {String(h.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </AdminGlassCard>

      {/* Settlement Preview & Publish Modal */}
      {previewData && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="pm-admin-glass-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">
                Settlement Impact Preview
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPreviewData(null);
                  setPreviewTargetId(null);
                }}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--pm-input)] border border-[var(--pm-border-accent)] p-4 text-center">
              <div className="text-xs text-[var(--pm-text-muted)]">
                {previewData.marketName} · {previewData.resultDate}
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--pm-accent-bright)]">
                {previewData.resultDisplay}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)]">
                <div className="text-[var(--pm-text-muted)]">Affected Pending Bets</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-text)]">
                  {previewData.affectedBets}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/35">
                <div className="text-[var(--pm-success)]">Winning Tickets</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-success)]">
                  {previewData.winningBets}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)]">
                <div className="text-[var(--pm-text-muted)]">Total Stake Settled</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-text)]">
                  ₹{Number(previewData.totalStake || 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35">
                <div className="text-[var(--pm-danger)]">Total Payout Liability</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[var(--pm-danger)]">
                  ₹{Number(previewData.totalPayout || 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <AdminButton3D
                variant="glass"
                size="md"
                onClick={() => {
                  setPreviewData(null);
                  setPreviewTargetId(null);
                }}
              >
                Cancel
              </AdminButton3D>
              <AdminButton3D variant="emerald" size="md" loading={publishing} onClick={handleConfirmPublish}>
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm &amp; Publish Result</span>
              </AdminButton3D>
            </div>
          </div>
        </div>
      )}

      {/* Result Correction Modal */}
      {correctTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="pm-admin-glass-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[var(--pm-danger)]">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">
                  Correct Published Result · {correctTarget.market_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCorrectTarget(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--pm-text-secondary)] leading-relaxed">
              This will atomically recalculate previously settled bets for {correctTarget.result_date}, post delta ledger adjustments where payouts changed, and write an immutable correction audit entry.
            </p>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Open Pana</label>
                <input
                  value={corrOpen}
                  onChange={(e) => setCorrOpen(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="3 digits"
                  className="w-full h-11 px-3 rounded-xl pm-admin-input font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Close Pana</label>
                <input
                  value={corrClose}
                  disabled={Boolean(correctTarget.is_starline)}
                  onChange={(e) => setCorrClose(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="3 digits"
                  className="w-full h-11 px-3 rounded-xl pm-admin-input font-mono-num text-sm disabled:opacity-45"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Direct Jodi</label>
                <input
                  value={corrJodi}
                  disabled={Boolean(correctTarget.is_starline)}
                  onChange={(e) => setCorrJodi(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  placeholder="00-99"
                  className="w-full h-11 px-3 rounded-xl pm-admin-input font-mono-num text-sm disabled:opacity-45"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                Mandatory Audit Reason (min 8 chars)
              </label>
              <textarea
                rows={3}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="Explain the verified official source discrepancy..."
                className="w-full p-3 rounded-xl pm-admin-input text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <AdminButton3D variant="glass" size="md" onClick={() => setCorrectTarget(null)}>
                Cancel
              </AdminButton3D>
              <AdminButton3D variant="crimson" size="md" loading={correcting} onClick={handleApplyCorrection}>
                <XCircle className="w-4 h-4" />
                <span>Apply Correction &amp; Reconcile</span>
              </AdminButton3D>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
