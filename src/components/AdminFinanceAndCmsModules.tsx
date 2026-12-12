import { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  ShieldAlert,
  KeyRound,
  Wallet,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  QrCode,
  Upload,
  Eye,
  Trash2,
  Settings,
  ShieldCheck,
  UserPlus,
  Download,
  FileText,
  X,
  ArrowRight,
  Lock,
  Unlock,
} from 'lucide-react';
import { apiRequest, fetchAuthenticatedImageUrl, type AdminUser } from '../lib/api';
import {
  AdminButton3D,
  AdminGlassCard,
  AdminSectionSkeleton,
  AdminEmptyState,
  AdminConfirmModal,
  useAdminFeedback,
  type AdminConfirmConfig,
} from './AdminPrimitives';
import { downloadAdminCsv } from './AdminOperationsModules';

/* ============================================================================
   6. USERS & WALLET MANAGEMENT (with Before -> After Balance Preview)
   ============================================================================ */
interface UserListRow {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  balance_points: number;
  held_points: number;
  status: string;
  blocked_reason: string | null;
  referral_code_used: string | null;
  admin_name: string | null;
  created_at: string;
}

interface UserProfileDetail {
  user: UserListRow & {
    bank_holder_name?: string;
    bank_name?: string;
    bank_account_number?: string;
    bank_ifsc?: string;
    upi_id?: string;
  };
  bets: Array<Record<string, unknown>>;
  ledger: Array<Record<string, unknown>>;
  deposits: Array<Record<string, unknown>>;
  withdrawals: Array<Record<string, unknown>>;
}

export function AdminUsersSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canManageUsers = admin.isSuperAdmin || admin.permissions.includes('manage_users');
  const canAdjustBalance = admin.isSuperAdmin || admin.permissions.includes('adjust_balances');

  const [users, setUsers] = useState<UserListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'BLOCKED'>('ALL');

  const [selectedDetail, setSelectedDetail] = useState<UserProfileDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<'PASSBOOK' | 'BIDS' | 'DEPOSITS' | 'WITHDRAWALS'>('PASSBOOK');

  // Balance adjustment inputs
  const [adjType, setAdjType] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [adjAmount, setAdjAmount] = useState('');
  const [resetPassValue, setResetPassValue] = useState('');
  const [confirmCfg, setConfirmCfg] = useState<AdminConfirmConfig | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await apiRequest<{ users: UserListRow[] }>(`/api/admin/users?${qs.toString()}`, { auth: 'admin' });
      setUsers(res.users || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load players.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, pushToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const inspectUser = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<UserProfileDetail>(`/api/admin/users/${id}`, { auth: 'admin' });
      setSelectedDetail(res);
      setAdjAmount('');
      setResetPassValue('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not load player profile.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const parsedAmount = Math.max(0, Math.floor(Number(adjAmount) || 0));
  const currentBal = Number(selectedDetail?.user?.balance_points || 0);
  const previewAfter = adjType === 'CREDIT' ? currentBal + parsedAmount : currentBal - parsedAmount;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Users &amp; Wallet Management
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Search players, inspect passbook/bids/deposits/withdrawals, adjust wallets with live balance preview, block/unblock, or reset passwords.
          </p>
        </div>
        <AdminButton3D variant="glass" size="md" onClick={loadUsers} loading={loading}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </AdminButton3D>
      </div>

      {/* Search & Filter */}
      <AdminGlassCard className="p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[var(--pm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, mobile number, or player ID..."
            className="w-full h-11 pl-9 pr-3 rounded-xl pm-admin-input text-xs sm:text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          {(['ALL', 'ACTIVE', 'BLOCKED'] as const).map((st) => (
            <AdminButton3D
              key={st}
              variant={statusFilter === st ? 'gold' : 'glass'}
              size="sm"
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </AdminButton3D>
          ))}
        </div>
      </AdminGlassCard>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Users Table */}
        <AdminGlassCard className="xl:col-span-6 overflow-hidden">
          {loading && users.length === 0 ? (
            <div className="p-5">
              <AdminSectionSkeleton rows={5} />
            </div>
          ) : users.length === 0 ? (
            <AdminEmptyState
              icon={<Users className="w-5 h-5" />}
              title="No matching players"
              description="Try a different mobile number, name, or status filter."
            />
          ) : (
            <div className="divide-y divide-[var(--pm-border)] max-h-[680px] overflow-y-auto">
              {users.map((u) => {
                const isSelected = selectedDetail?.user?.id === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => inspectUser(u.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-[var(--pm-accent-soft)]' : 'hover:bg-[var(--pm-surface-elevated)]/45'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--pm-text)] truncate">{u.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            u.status === 'ACTIVE'
                              ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                              : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                          }`}
                        >
                          {u.status}
                        </span>
                      </div>
                      <div className="text-xs font-mono-num text-[var(--pm-text-muted)] mt-0.5">
                        {u.mobile} · {u.public_id}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-sm font-bold text-[var(--pm-accent-bright)]">
                        ₹{Number(u.balance_points || 0).toLocaleString('en-IN')}
                      </div>
                      {Number(u.held_points || 0) > 0 && (
                        <div className="text-[10px] font-mono-num text-[var(--pm-danger)]">
                          Hold: ₹{Number(u.held_points).toLocaleString('en-IN')}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </AdminGlassCard>

        {/* Right: Full Profile Inspector & Controls */}
        <div className="xl:col-span-6 space-y-4">
          {detailLoading ? (
            <AdminSectionSkeleton rows={4} />
          ) : !selectedDetail ? (
            <AdminEmptyState
              icon={<Users className="w-5 h-5" />}
              title="Select a player to inspect"
              description="Click any player row on the left to view full passbook, bids, deposits, withdrawals, and execute audited wallet or account actions."
            />
          ) : (
            <>
              <AdminGlassCard className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-[var(--pm-text)]">
                        {selectedDetail.user.name}
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          selectedDetail.user.status === 'ACTIVE'
                            ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                            : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                        }`}
                      >
                        {selectedDetail.user.status}
                      </span>
                    </div>
                    <div className="text-xs font-mono-num text-[var(--pm-text-muted)] mt-0.5">
                      {selectedDetail.user.mobile} · {selectedDetail.user.public_id} · Joined {selectedDetail.user.created_at}
                    </div>
                    {selectedDetail.user.upi_id && (
                      <div className="text-xs text-[var(--pm-text-secondary)] mt-1">
                        UPI: <span className="font-mono-num text-[var(--pm-accent-bright)]">{selectedDetail.user.upi_id}</span>
                      </div>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="text-[11px] text-[var(--pm-text-muted)]">Wallet Balance</div>
                    <div className="font-mono-num text-2xl font-bold text-[var(--pm-accent-bright)]">
                      ₹{currentBal.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                {/* Manual Points Add / Deduct with Before -> After Preview */}
                {canAdjustBalance && (
                  <div className="p-4 rounded-2xl bg-[var(--pm-input)]/70 border border-[var(--pm-border-accent)] space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-accent-bright)]">
                      Manual Points Credit / Debit
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="flex gap-1.5">
                        <AdminButton3D
                          variant={adjType === 'CREDIT' ? 'emerald' : 'glass'}
                          size="sm"
                          className="flex-1"
                          onClick={() => setAdjType('CREDIT')}
                        >
                          Add (+)
                        </AdminButton3D>
                        <AdminButton3D
                          variant={adjType === 'DEBIT' ? 'crimson' : 'glass'}
                          size="sm"
                          className="flex-1"
                          onClick={() => setAdjType('DEBIT')}
                        >
                          Deduct (−)
                        </AdminButton3D>
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={adjAmount}
                        onChange={(e) => setAdjAmount(e.target.value)}
                        placeholder="Points amount"
                        className="h-10 px-3 rounded-xl pm-admin-input font-mono-num text-sm"
                      />
                      <AdminButton3D
                        variant={adjType === 'CREDIT' ? 'emerald' : 'crimson'}
                        size="sm"
                        disabled={parsedAmount <= 0 || previewAfter < 0}
                        onClick={() =>
                          setConfirmCfg({
                            title: `${adjType === 'CREDIT' ? 'Credit' : 'Debit'} ₹${parsedAmount.toLocaleString('en-IN')} Points`,
                            description: `Confirm manual wallet ${adjType.toLowerCase()} for ${selectedDetail.user.name} (${selectedDetail.user.mobile}).`,
                            confirmLabel: adjType === 'CREDIT' ? 'Confirm Credit' : 'Confirm Debit',
                            variant: adjType === 'CREDIT' ? 'emerald' : 'crimson',
                            requireReason: true,
                            minReasonLength: 5,
                            reasonPlaceholder: 'Enter mandatory ledger audit reason...',
                            summary: (
                              <div className="flex items-center justify-between font-mono-num">
                                <span>Before: ₹{currentBal.toLocaleString('en-IN')}</span>
                                <ArrowRight className="w-4 h-4 text-[var(--pm-accent-bright)]" />
                                <span className="font-bold text-[var(--pm-accent-bright)]">
                                  After: ₹{previewAfter.toLocaleString('en-IN')}
                                </span>
                              </div>
                            ),
                            onConfirm: async (reason) => {
                              await apiRequest(`/api/admin/users/${selectedDetail.user.id}/adjust-balance`, {
                                method: 'POST',
                                auth: 'admin',
                                body: { type: adjType, amountPoints: parsedAmount, reason },
                              });
                              pushToast('Wallet adjusted and recorded to immutable ledger.', 'success');
                              setAdjAmount('');
                              inspectUser(selectedDetail.user.id);
                              loadUsers();
                            },
                          })
                        }
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>Apply Adjustment</span>
                      </AdminButton3D>
                    </div>

                    {/* Live Before -> After Balance Preview */}
                    {parsedAmount > 0 && (
                      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] text-xs font-mono-num">
                        <span className="text-[var(--pm-text-muted)]">
                          Before: <strong className="text-[var(--pm-text)]">₹{currentBal.toLocaleString('en-IN')}</strong>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--pm-accent-bright)]" />
                        <span
                          className={
                            previewAfter < 0
                              ? 'text-[var(--pm-danger)] font-bold'
                              : adjType === 'CREDIT'
                              ? 'text-[var(--pm-success)] font-bold'
                              : 'text-[var(--pm-accent-bright)] font-bold'
                          }
                        >
                          After: ₹{previewAfter.toLocaleString('en-IN')}
                          {previewAfter < 0 ? ' (Insufficient)' : ''}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Account Security Controls: Block/Unblock + Reset Password */}
                {canManageUsers && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--pm-border)]">
                    <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                      <input
                        type="password"
                        value={resetPassValue}
                        onChange={(e) => setResetPassValue(e.target.value)}
                        placeholder="New password (min 8 chars)"
                        className="flex-1 h-10 px-3 rounded-xl pm-admin-input text-xs"
                      />
                      <AdminButton3D
                        variant="gold"
                        size="sm"
                        disabled={resetPassValue.length < 8}
                        onClick={() =>
                          setConfirmCfg({
                            title: `Reset Password · ${selectedDetail.user.name}`,
                            description: 'All active player sessions will be invalidated immediately.',
                            confirmLabel: 'Reset Password',
                            variant: 'gold',
                            requireReason: true,
                            minReasonLength: 4,
                            reasonPlaceholder: 'Identity verification note...',
                            onConfirm: async (reason) => {
                              await apiRequest(`/api/admin/users/${selectedDetail.user.id}/reset-password`, {
                                method: 'POST',
                                auth: 'admin',
                                body: { newPassword: resetPassValue, reason },
                              });
                              pushToast('Player password updated and sessions cleared.', 'success');
                              setResetPassValue('');
                            },
                          })
                        }
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </AdminButton3D>
                    </div>

                    <AdminButton3D
                      variant={selectedDetail.user.status === 'ACTIVE' ? 'crimson' : 'emerald'}
                      size="sm"
                      onClick={() => {
                        const isBlocking = selectedDetail.user.status === 'ACTIVE';
                        setConfirmCfg({
                          title: isBlocking
                            ? `Block Player · ${selectedDetail.user.name}`
                            : `Unblock Player · ${selectedDetail.user.name}`,
                          description: isBlocking
                            ? 'Blocking immediately terminates active sessions and prevents login or bidding.'
                            : 'Restores full player access to the platform.',
                          confirmLabel: isBlocking ? 'Confirm Block' : 'Confirm Unblock',
                          variant: isBlocking ? 'crimson' : 'emerald',
                          requireReason: true,
                          minReasonLength: 4,
                          reasonPlaceholder: 'Enter mandatory compliance reason...',
                          onConfirm: async (reason) => {
                            await apiRequest(`/api/admin/users/${selectedDetail.user.id}/block`, {
                              method: 'POST',
                              auth: 'admin',
                              body: { action: isBlocking ? 'BLOCK' : 'UNBLOCK', reason },
                            });
                            pushToast(`Player ${isBlocking ? 'blocked' : 'unblocked'}.`, 'success');
                            inspectUser(selectedDetail.user.id);
                            loadUsers();
                          },
                        });
                      }}
                    >
                      {selectedDetail.user.status === 'ACTIVE' ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Block Account</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unblock Account</span>
                        </>
                      )}
                    </AdminButton3D>
                  </div>
                )}
              </AdminGlassCard>

              {/* Tabbed History Inspector */}
              <AdminGlassCard className="p-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'PASSBOOK', label: `Passbook (${selectedDetail.ledger.length})` },
                      { id: 'BIDS', label: `Bids (${selectedDetail.bets.length})` },
                      { id: 'DEPOSITS', label: `Deposits (${selectedDetail.deposits.length})` },
                      { id: 'WITHDRAWALS', label: `Withdrawals (${selectedDetail.withdrawals.length})` },
                    ] as const
                  ).map((t) => (
                    <AdminButton3D
                      key={t.id}
                      variant={detailTab === t.id ? 'gold' : 'glass'}
                      size="sm"
                      onClick={() => setDetailTab(t.id)}
                    >
                      {t.label}
                    </AdminButton3D>
                  ))}
                </div>

                <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
                  {detailTab === 'PASSBOOK' &&
                    selectedDetail.ledger.map((l) => (
                      <div
                        key={String(l.id)}
                        className="p-3 rounded-xl bg-[var(--pm-input)]/75 border border-[var(--pm-border)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--pm-text)]">{String(l.entry_type)}</div>
                          <div className="text-[11px] text-[var(--pm-text-muted)] truncate">{String(l.description)}</div>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div
                            className={`font-bold ${
                              Number(l.amount_points) >= 0 ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'
                            }`}
                          >
                            {Number(l.amount_points) >= 0 ? '+' : ''}
                            {Number(l.amount_points).toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-[var(--pm-text-muted)]">
                            Bal: ₹{Number(l.balance_after).toLocaleString('en-IN')}
                          </div>
                        </div>
                      </div>
                    ))}

                  {detailTab === 'BIDS' &&
                    selectedDetail.bets.map((b) => (
                      <div
                        key={String(b.id)}
                        className="p-3 rounded-xl bg-[var(--pm-input)]/75 border border-[var(--pm-border)] flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-semibold text-[var(--pm-text)]">
                            {String(b.market_name)} · {String(b.game_type).replace(/_/g, ' ')} ({String(b.selection)})
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                            {String(b.bet_date)} · {String(b.reference_id)}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="font-bold text-[var(--pm-text)]">₹{Number(b.stake_points).toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-[var(--pm-accent-bright)]">{String(b.status)}</div>
                        </div>
                      </div>
                    ))}

                  {detailTab === 'DEPOSITS' &&
                    selectedDetail.deposits.map((d) => (
                      <div
                        key={String(d.id)}
                        className="p-3 rounded-xl bg-[var(--pm-input)]/75 border border-[var(--pm-border)] flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-semibold text-[var(--pm-text)] font-mono-num">
                            UTR: {String(d.utr_number || '—')}
                          </div>
                          <div className="text-[11px] text-[var(--pm-text-muted)]">
                            {String(d.reference_id)} · {String(d.created_at)}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="font-bold text-[var(--pm-success)]">
                            ₹{Number(d.amount_points).toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-[var(--pm-text-muted)]">{String(d.status)}</div>
                        </div>
                      </div>
                    ))}

                  {detailTab === 'WITHDRAWALS' &&
                    selectedDetail.withdrawals.map((w) => (
                      <div
                        key={String(w.id)}
                        className="p-3 rounded-xl bg-[var(--pm-input)]/75 border border-[var(--pm-border)] flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-semibold text-[var(--pm-text)]">
                            {String(w.bank_name || w.upi_id || 'Bank Transfer')}
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                            {String(w.reference_id)} · {String(w.created_at)}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="font-bold text-[var(--pm-danger)]">
                            ₹{Number(w.amount_points).toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-[var(--pm-text-muted)]">{String(w.status)}</div>
                        </div>
                      </div>
                    ))}
                </div>
              </AdminGlassCard>
            </>
          )}
        </div>
      </div>

      <AdminConfirmModal config={confirmCfg} onClose={() => setConfirmCfg(null)} />
    </div>
  );
}

/* ============================================================================
   7. UPI CONFIG, DEPOSITS (with Duplicate UTR Warning) & WITHDRAWALS CONTROL
   ============================================================================ */
interface AdminDepositRow {
  id: number;
  reference_id: string;
  user_name: string;
  user_mobile: string;
  user_public_id: string;
  amount_points: number;
  payment_channel: string | null;
  utr_number: string | null;
  screenshot_filename: string | null;
  status: string;
  admin_reason: string | null;
  reviewed_by: string | null;
  duplicate_utr_count?: number;
  created_at: string;
}

interface AdminWithdrawalRow {
  id: number;
  reference_id: string;
  user_name: string;
  user_mobile: string;
  user_public_id: string;
  amount_points: number;
  bank_holder_name: string;
  bank_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  upi_id: string | null;
  status: string;
  payout_reference: string | null;
  admin_reason: string | null;
  created_at: string;
}

export function AdminPaymentsSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const [subTab, setSubTab] = useState<'DEPOSITS' | 'WITHDRAWALS' | 'UPI_CONFIG'>('DEPOSITS');
  const [depFilter, setDepFilter] = useState('ALL');
  const [wdFilter, setWdFilter] = useState('ALL');
  const [deposits, setDeposits] = useState<AdminDepositRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<AdminWithdrawalRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Merchant UPI Config
  const [upiId, setUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('PRO MATKA');
  const [instructions, setInstructions] = useState('');
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrUploadDataUrl, setQrUploadDataUrl] = useState<string | null>(null);
  const [savingUpi, setSavingUpi] = useState(false);

  // Screenshot lightbox & withdrawal payout ref map
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [payoutRefs, setPayoutRefs] = useState<Record<number, string>>({});
  const [confirmCfg, setConfirmCfg] = useState<AdminConfirmConfig | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, wRes, uRes] = await Promise.all([
        apiRequest<{ deposits: AdminDepositRow[] }>(`/api/admin/deposits?status=${encodeURIComponent(depFilter)}`, {
          auth: 'admin',
        }),
        apiRequest<{ withdrawals: AdminWithdrawalRow[] }>(
          `/api/admin/withdrawals?status=${encodeURIComponent(wdFilter)}`,
          { auth: 'admin' }
        ),
        apiRequest<{
          config: { upiId: string; payeeName: string; instructions: string; qrImageUrl: string | null };
        }>('/api/admin/upi-config', { auth: 'admin' }),
      ]);
      setDeposits(dRes.deposits || []);
      setWithdrawals(wRes.withdrawals || []);
      if (uRes.config) {
        setUpiId(uRes.config.upiId || '');
        setPayeeName(uRes.config.payeeName || 'PRO MATKA');
        setInstructions(uRes.config.instructions || '');
        setQrUrl(uRes.config.qrImageUrl || null);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load payment queues.', 'error');
    } finally {
      setLoading(false);
    }
  }, [depFilter, wdFilter, pushToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openReceipt = async (depId: number) => {
    try {
      const blobUrl = await fetchAuthenticatedImageUrl(`/api/admin/deposits/${depId}/screenshot`, 'admin');
      setLightboxUrl(blobUrl);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not load receipt.', 'error');
    }
  };

  const handleSaveUpi = async (clearQr = false) => {
    setSavingUpi(true);
    try {
      const res = await apiRequest<{ config: { qrImageUrl: string | null } }>('/api/admin/upi-config', {
        method: 'PUT',
        auth: 'admin',
        body: {
          upiId,
          payeeName,
          instructions,
          qrImageDataUrl: qrUploadDataUrl || undefined,
          clearQr,
        },
      });
      setQrUrl(res.config.qrImageUrl || null);
      setQrUploadDataUrl(null);
      pushToast('Merchant UPI / Paytm / GPay configuration saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save UPI settings.', 'error');
    } finally {
      setSavingUpi(false);
    }
  };

  const pendingDepCount = deposits.filter((d) => d.status === 'PENDING' || d.status === 'PENDING_REVIEW').length;
  const pendingWdCount = withdrawals.filter((w) => w.status === 'PENDING').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            UPI Config, Deposits &amp; Withdrawals Control
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Verify UTR submissions with automated duplicate detection, inspect receipts, disburse withdrawals, and configure merchant UPI QR.
          </p>
        </div>
        <AdminButton3D variant="glass" size="md" onClick={loadAll} loading={loading}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Queues</span>
        </AdminButton3D>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2.5">
        <AdminButton3D variant={subTab === 'DEPOSITS' ? 'gold' : 'glass'} size="md" onClick={() => setSubTab('DEPOSITS')}>
          <span>Deposits Queue ({pendingDepCount} Pending)</span>
        </AdminButton3D>
        <AdminButton3D
          variant={subTab === 'WITHDRAWALS' ? 'gold' : 'glass'}
          size="md"
          onClick={() => setSubTab('WITHDRAWALS')}
        >
          <span>Withdrawals Queue ({pendingWdCount} Pending)</span>
        </AdminButton3D>
        <AdminButton3D
          variant={subTab === 'UPI_CONFIG' ? 'gold' : 'glass'}
          size="md"
          onClick={() => setSubTab('UPI_CONFIG')}
        >
          <QrCode className="w-4 h-4" />
          <span>Merchant UPI &amp; QR</span>
        </AdminButton3D>
      </div>

      {/* DEPOSITS QUEUE */}
      {subTab === 'DEPOSITS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {['ALL', 'PENDING_REVIEW', 'COMPLETED', 'DECLINED'].map((st) => (
              <AdminButton3D
                key={st}
                variant={depFilter === st ? 'gold' : 'glass'}
                size="sm"
                onClick={() => setDepFilter(st)}
              >
                {st.replace('_', ' ')}
              </AdminButton3D>
            ))}
          </div>

          {loading && deposits.length === 0 ? (
            <AdminSectionSkeleton rows={5} />
          ) : deposits.length === 0 ? (
            <AdminEmptyState
              icon={<Wallet className="w-5 h-5" />}
              title="No deposit requests"
              description="Submitted UPI deposits and UTR numbers will appear here immediately for verification."
            />
          ) : (
            <div className="space-y-3">
              {deposits.map((d) => {
                const isPending = d.status === 'PENDING' || d.status === 'PENDING_REVIEW';
                const isDuplicateUtr = Number(d.duplicate_utr_count || 0) > 1;
                return (
                  <AdminGlassCard key={d.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-lg font-bold text-[var(--pm-accent-bright)]">
                          ₹{Number(d.amount_points).toLocaleString('en-IN')}
                        </span>
                        <span className="font-semibold text-sm text-[var(--pm-text)]">{d.user_name}</span>
                        <span className="text-xs font-mono-num text-[var(--pm-text-muted)]">
                          {d.user_mobile} · {d.user_public_id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            d.status === 'COMPLETED'
                              ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                              : d.status === 'DECLINED'
                              ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                              : 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
                          }`}
                        >
                          {d.status}
                        </span>
                        {isDuplicateUtr && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/55 text-[var(--pm-danger)]">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Duplicate UTR ({d.duplicate_utr_count}×)</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--pm-text-secondary)]">
                        <span>
                          UTR: <strong className="font-mono-num text-[var(--pm-text)]">{d.utr_number || 'Not provided'}</strong>
                        </span>
                        <span>Channel: {d.payment_channel || 'UPI'}</span>
                        <span className="font-mono-num text-[var(--pm-text-muted)]">{d.reference_id}</span>
                        <span className="font-mono-num text-[var(--pm-text-muted)]">{d.created_at}</span>
                      </div>

                      {d.admin_reason && (
                        <div className="text-xs text-[var(--pm-text-muted)]">
                          Review note ({d.reviewed_by || 'Admin'}): {d.admin_reason}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {d.screenshot_filename && (
                        <AdminButton3D variant="glass" size="sm" onClick={() => openReceipt(d.id)}>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Receipt</span>
                        </AdminButton3D>
                      )}
                      {isPending && (
                        <>
                          <AdminButton3D
                            variant="emerald"
                            size="sm"
                            onClick={() =>
                              setConfirmCfg({
                                title: `Approve & Credit ₹${Number(d.amount_points).toLocaleString('en-IN')}`,
                                description: `Credits wallet for ${d.user_name} (${d.user_mobile}) atomically.${
                                  isDuplicateUtr
                                    ? ' WARNING: This UTR appears on multiple deposits—double-check your bank statement!'
                                    : ''
                                }`,
                                confirmLabel: 'Approve & Credit Wallet',
                                variant: 'emerald',
                                requireReason: true,
                                minReasonLength: 4,
                                reasonPlaceholder: 'e.g. Verified in bank/Paytm merchant ledger',
                                onConfirm: async (reason) => {
                                  await apiRequest(`/api/admin/deposits/${d.id}/decision`, {
                                    method: 'POST',
                                    auth: 'admin',
                                    body: { decision: 'COMPLETED', reason, paymentRef: d.utr_number || '' },
                                  });
                                  pushToast(`Deposit ₹${d.amount_points} credited to ${d.user_name}.`, 'success');
                                  loadAll();
                                },
                              })
                            }
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve &amp; Credit</span>
                          </AdminButton3D>
                          <AdminButton3D
                            variant="crimson"
                            size="sm"
                            onClick={() =>
                              setConfirmCfg({
                                title: `Reject Deposit · ${d.reference_id}`,
                                description: `Declines the ₹${Number(d.amount_points).toLocaleString('en-IN')} request without crediting points.`,
                                confirmLabel: 'Confirm Reject',
                                variant: 'crimson',
                                requireReason: true,
                                minReasonLength: 4,
                                reasonPlaceholder: 'e.g. Duplicate UTR / payment not received',
                                onConfirm: async (reason) => {
                                  await apiRequest(`/api/admin/deposits/${d.id}/decision`, {
                                    method: 'POST',
                                    auth: 'admin',
                                    body: { decision: 'DECLINED', reason },
                                  });
                                  pushToast('Deposit rejected and logged.', 'info');
                                  loadAll();
                                },
                              })
                            }
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </AdminButton3D>
                        </>
                      )}
                    </div>
                  </AdminGlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* WITHDRAWALS QUEUE */}
      {subTab === 'WITHDRAWALS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {['ALL', 'PENDING', 'APPROVED', 'DECLINED'].map((st) => (
              <AdminButton3D
                key={st}
                variant={wdFilter === st ? 'gold' : 'glass'}
                size="sm"
                onClick={() => setWdFilter(st)}
              >
                {st}
              </AdminButton3D>
            ))}
          </div>

          {withdrawals.length === 0 ? (
            <AdminEmptyState
              icon={<Wallet className="w-5 h-5" />}
              title="No withdrawal requests"
              description="Player withdrawal requests with bank/UPI payout details will appear here."
            />
          ) : (
            <div className="space-y-3">
              {withdrawals.map((w) => (
                <AdminGlassCard key={w.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-lg font-bold text-[var(--pm-danger)]">
                        ₹{Number(w.amount_points).toLocaleString('en-IN')}
                      </span>
                      <span className="font-semibold text-sm text-[var(--pm-text)]">{w.user_name}</span>
                      <span className="text-xs font-mono-num text-[var(--pm-text-muted)]">{w.user_mobile}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          w.status === 'APPROVED'
                            ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                            : w.status === 'DECLINED'
                            ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                            : 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
                        }`}
                      >
                        {w.status}
                      </span>
                    </div>

                    <div className="text-xs text-[var(--pm-text-secondary)] space-y-0.5">
                      <div>
                        Holder: <strong>{w.bank_holder_name || '—'}</strong> · Bank: {w.bank_name || '—'} · A/C:{' '}
                        <span className="font-mono-num">{w.bank_account_number || '—'}</span> · IFSC:{' '}
                        <span className="font-mono-num">{w.bank_ifsc || '—'}</span>
                      </div>
                      {w.upi_id && (
                        <div>
                          UPI ID: <strong className="font-mono-num text-[var(--pm-accent-bright)]">{w.upi_id}</strong>
                        </div>
                      )}
                      <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                        {w.reference_id} · {w.created_at}
                        {w.payout_reference ? ` · Payout UTR: ${w.payout_reference}` : ''}
                      </div>
                    </div>
                  </div>

                  {w.status === 'PENDING' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        value={payoutRefs[w.id] || ''}
                        onChange={(e) => setPayoutRefs((p) => ({ ...p, [w.id]: e.target.value }))}
                        placeholder="Payout UTR / Bank Ref"
                        className="h-10 px-3 rounded-xl pm-admin-input text-xs font-mono-num w-44"
                      />
                      <AdminButton3D
                        variant="emerald"
                        size="sm"
                        onClick={() =>
                          setConfirmCfg({
                            title: `Approve Withdrawal · ₹${Number(w.amount_points).toLocaleString('en-IN')}`,
                            description: `Finalizes held points debit for ${w.user_name} and marks payout as disbursed.`,
                            confirmLabel: 'Approve & Mark Paid',
                            variant: 'emerald',
                            requireReason: true,
                            minReasonLength: 4,
                            reasonPlaceholder: 'e.g. Transferred via IMPS/UPI',
                            onConfirm: async (reason) => {
                              await apiRequest(`/api/admin/withdrawals/${w.id}/decision`, {
                                method: 'POST',
                                auth: 'admin',
                                body: {
                                  decision: 'APPROVED',
                                  reason,
                                  payoutReference: (payoutRefs[w.id] || '').trim(),
                                },
                              });
                              pushToast('Withdrawal approved and hold finalized.', 'success');
                              loadAll();
                            },
                          })
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </AdminButton3D>
                      <AdminButton3D
                        variant="crimson"
                        size="sm"
                        onClick={() =>
                          setConfirmCfg({
                            title: `Reject & Refund Hold · ₹${Number(w.amount_points).toLocaleString('en-IN')}`,
                            description: `Releases held points back into ${w.user_name}'s available wallet balance immediately.`,
                            confirmLabel: 'Reject & Refund',
                            variant: 'crimson',
                            requireReason: true,
                            minReasonLength: 4,
                            reasonPlaceholder: 'e.g. Invalid bank IFSC / mismatch',
                            onConfirm: async (reason) => {
                              await apiRequest(`/api/admin/withdrawals/${w.id}/decision`, {
                                method: 'POST',
                                auth: 'admin',
                                body: { decision: 'DECLINED', reason },
                              });
                              pushToast('Withdrawal declined and held points refunded atomically.', 'info');
                              loadAll();
                            },
                          })
                        }
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject &amp; Refund</span>
                      </AdminButton3D>
                    </div>
                  )}
                </AdminGlassCard>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MERCHANT UPI & QR CONFIG */}
      {subTab === 'UPI_CONFIG' && (
        <AdminGlassCard className="p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
              Paytm / Google Pay / Dynamic UPI Merchant Configuration
            </h2>
            <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
              Used automatically by the VIP Deposit Modal for instant Paytm &amp; Google Pay deep-links and dynamic QR generation.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                Merchant UPI ID (VPA)
              </label>
              <input
                value={upiId}
                disabled={!admin.isSuperAdmin}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. promatka@okhdfcbank"
                className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                Merchant Display Name
              </label>
              <input
                value={payeeName}
                disabled={!admin.isSuperAdmin}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder="PRO MATKA"
                className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                Player Deposit Instructions
              </label>
              <textarea
                rows={3}
                value={instructions}
                disabled={!admin.isSuperAdmin}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full p-3.5 rounded-xl pm-admin-input text-xs sm:text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[var(--pm-border)]">
            {(qrUploadDataUrl || qrUrl) && (
              <div className="w-28 h-28 rounded-2xl overflow-hidden bg-white p-1.5 border border-[var(--pm-border-accent)]">
                <img
                  src={qrUploadDataUrl || qrUrl || ''}
                  alt="Merchant UPI QR"
                  className="w-full h-full object-contain"
                />
              </div>
            )}

            {admin.isSuperAdmin && (
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="pm-admin-btn-glass min-h-[44px] px-4 text-xs cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>Upload Static QR Image</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setQrUploadDataUrl(String(reader.result || ''));
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>

                {qrUrl && (
                  <AdminButton3D variant="crimson" size="md" loading={savingUpi} onClick={() => handleSaveUpi(true)}>
                    <Trash2 className="w-4 h-4" />
                    <span>Remove Static QR</span>
                  </AdminButton3D>
                )}

                <AdminButton3D variant="gold" size="md" loading={savingUpi} onClick={() => handleSaveUpi(false)}>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save Merchant UPI Config</span>
                </AdminButton3D>
              </div>
            )}
          </div>
        </AdminGlassCard>
      )}

      {/* Receipt Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => {
            URL.revokeObjectURL(lightboxUrl);
            setLightboxUrl(null);
          }}
        >
          <div className="pm-admin-glass-card max-w-lg w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--pm-text)]">Payment Receipt Screenshot</span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(lightboxUrl);
                  setLightboxUrl(null);
                }}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={lightboxUrl} alt="Payment receipt" className="w-full max-h-[70vh] object-contain rounded-xl" />
          </div>
        </div>
      )}

      <AdminConfirmModal config={confirmCfg} onClose={() => setConfirmCfg(null)} />
    </div>
  );
}

/* ============================================================================
   8. WEBSITE CONTENT, SUPPORT & LEGAL CMS
   ============================================================================ */
export function AdminSettingsSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canManage = admin.isSuperAdmin || admin.permissions.includes('manage_settings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    support_url: '',
    support_label: '24/7 VIP Support',
    support_hours: '9:00 AM – 11:00 PM IST',
    support_email: '',
    whatsapp_url: '',
    telegram_url: '',
    min_bet_points: 10,
    min_deposit_points: 100,
    min_withdrawal_points: 500,
    suggested_deposits_text: '300, 500, 1000, 2000, 5000',
    home_notice: '',
    home_notice_hi: '',
    announcement_ticker: '',
    announcement_ticker_hi: '',
    terms_content: '',
    privacy_content: '',
    game_rules_content: '',
    visible_sections: {
      quick_actions: true,
      notice_banner: true,
      starline_banner: true,
      main_markets: true,
    },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ settings: Record<string, unknown> }>('/api/admin/settings', { auth: 'admin' });
      const s = res.settings || {};
      const sugg = Array.isArray(s.suggested_deposits) ? s.suggested_deposits.join(', ') : '300, 500, 1000, 2000, 5000';
      const vs = (s.visible_sections as Record<string, boolean>) || {};
      setForm({
        support_url: String(s.support_url || ''),
        support_label: String(s.support_label || '24/7 VIP Support'),
        support_hours: String(s.support_hours || '9:00 AM – 11:00 PM IST'),
        support_email: String(s.support_email || ''),
        whatsapp_url: String(s.whatsapp_url || ''),
        telegram_url: String(s.telegram_url || ''),
        min_bet_points: Number(s.min_bet_points || 10),
        min_deposit_points: Number(s.min_deposit_points || 100),
        min_withdrawal_points: Number(s.min_withdrawal_points || 500),
        suggested_deposits_text: sugg,
        home_notice: String(s.home_notice || ''),
        home_notice_hi: String(s.home_notice_hi || ''),
        announcement_ticker: String(s.announcement_ticker || ''),
        announcement_ticker_hi: String(s.announcement_ticker_hi || ''),
        terms_content: String(s.terms_content || ''),
        privacy_content: String(s.privacy_content || ''),
        game_rules_content: String(s.game_rules_content || ''),
        visible_sections: {
          quick_actions: vs.quick_actions !== false,
          notice_banner: vs.notice_banner !== false,
          starline_banner: vs.starline_banner !== false,
          main_markets: vs.main_markets !== false,
        },
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load CMS settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const suggested_deposits = form.suggested_deposits_text
        .split(',')
        .map((n) => Math.floor(Number(n.trim())))
        .filter((n) => Number.isInteger(n) && n >= 10);

      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        auth: 'admin',
        body: {
          support_url: form.support_url,
          support_label: form.support_label,
          support_hours: form.support_hours,
          support_email: form.support_email,
          whatsapp_url: form.whatsapp_url,
          telegram_url: form.telegram_url,
          min_bet_points: Number(form.min_bet_points),
          min_deposit_points: Number(form.min_deposit_points),
          min_withdrawal_points: Number(form.min_withdrawal_points),
          suggested_deposits: suggested_deposits.length > 0 ? suggested_deposits : [300, 500, 1000, 2000, 5000],
          home_notice: form.home_notice,
          home_notice_hi: form.home_notice_hi,
          announcement_ticker: form.announcement_ticker,
          announcement_ticker_hi: form.announcement_ticker_hi,
          terms_content: form.terms_content,
          privacy_content: form.privacy_content,
          game_rules_content: form.game_rules_content,
          visible_sections: form.visible_sections,
        },
      });
      pushToast('Website CMS, support links, and legal policies published live to the Player App.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save CMS settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <AdminSectionSkeleton rows={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Website Content, Support &amp; Legal CMS
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            All updates here reflect immediately in the Player App — including the Home announcement marquee, notice banner, support channels, and legal/rules text.
          </p>
        </div>

        {canManage && (
          <AdminButton3D variant="gold" size="md" loading={saving} onClick={handleSave}>
            <Settings className="w-4 h-4" />
            <span>Publish All CMS Changes</span>
          </AdminButton3D>
        )}
      </div>

      {/* Support Channels & Wallet Thresholds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <AdminGlassCard className="p-5 space-y-3.5">
          <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
            Support Channels &amp; Helpdesk
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">WhatsApp URL</label>
              <input
                value={form.whatsapp_url}
                onChange={(e) => setForm((p) => ({ ...p, whatsapp_url: e.target.value }))}
                placeholder="https://wa.me/919999999999"
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Telegram URL</label>
              <input
                value={form.telegram_url}
                onChange={(e) => setForm((p) => ({ ...p, telegram_url: e.target.value }))}
                placeholder="https://t.me/yourchannel"
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Support Email</label>
              <input
                type="email"
                value={form.support_email}
                onChange={(e) => setForm((p) => ({ ...p, support_email: e.target.value }))}
                placeholder="vip@promatka.com"
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Support Hours</label>
              <input
                value={form.support_hours}
                onChange={(e) => setForm((p) => ({ ...p, support_hours: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
                Primary Support URL (Optional)
              </label>
              <input
                value={form.support_url}
                onChange={(e) => setForm((p) => ({ ...p, support_url: e.target.value }))}
                placeholder="https://..."
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs"
              />
            </div>
          </div>
        </AdminGlassCard>

        <AdminGlassCard className="p-5 space-y-3.5">
          <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
            Global Deposit, Bet &amp; Home Visibility Controls
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Min Bet (₹)</label>
              <input
                type="number"
                min={1}
                value={form.min_bet_points}
                onChange={(e) => setForm((p) => ({ ...p, min_bet_points: Number(e.target.value) }))}
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Min Deposit (₹)</label>
              <input
                type="number"
                min={10}
                value={form.min_deposit_points}
                onChange={(e) => setForm((p) => ({ ...p, min_deposit_points: Number(e.target.value) }))}
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">Min Withdraw (₹)</label>
              <input
                type="number"
                min={10}
                value={form.min_withdrawal_points}
                onChange={(e) => setForm((p) => ({ ...p, min_withdrawal_points: Number(e.target.value) }))}
                className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Quick Suggested Deposit Amounts (comma-separated)
            </label>
            <input
              value={form.suggested_deposits_text}
              onChange={(e) => setForm((p) => ({ ...p, suggested_deposits_text: e.target.value }))}
              className="w-full h-11 px-3 rounded-xl pm-admin-input text-xs font-mono-num"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {(
              [
                { key: 'quick_actions', label: 'Quick Action Bar' },
                { key: 'notice_banner', label: 'Home Notice Banner' },
                { key: 'starline_banner', label: 'Starline Banner' },
                { key: 'main_markets', label: 'Main Markets Grid' },
              ] as const
            ).map((sec) => {
              const active = form.visible_sections[sec.key];
              return (
                <AdminButton3D
                  key={sec.key}
                  variant={active ? 'emerald' : 'glass'}
                  size="sm"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      visible_sections: { ...p.visible_sections, [sec.key]: !active },
                    }))
                  }
                >
                  {sec.label}: {active ? 'Visible' : 'Hidden'}
                </AdminButton3D>
              );
            })}
          </div>
        </AdminGlassCard>
      </div>

      {/* Home Announcement Ticker & Notice Banners */}
      <AdminGlassCard className="p-5 space-y-4">
        <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
          Live Home Announcement Ticker &amp; Notice Banners (EN / HI)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Announcement Ticker / Marquee (English)
            </label>
            <input
              value={form.announcement_ticker}
              onChange={(e) => setForm((p) => ({ ...p, announcement_ticker: e.target.value }))}
              placeholder="e.g. Instant UPI deposits active 24/7 · Fast official settlements on all markets"
              className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Announcement Ticker / Marquee (हिन्दी)
            </label>
            <input
              value={form.announcement_ticker_hi}
              onChange={(e) => setForm((p) => ({ ...p, announcement_ticker_hi: e.target.value }))}
              placeholder="जैसे: 24/7 तुरंत UPI डिपॉज़िट और ऑटोमैटिक रिजल्ट सेटलमेंट उपलब्ध है"
              className="w-full h-11 px-3.5 rounded-xl pm-admin-input text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Home Notice Banner (English)
            </label>
            <textarea
              rows={2}
              value={form.home_notice}
              onChange={(e) => setForm((p) => ({ ...p, home_notice: e.target.value }))}
              className="w-full p-3 rounded-xl pm-admin-input text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Home Notice Banner (हिन्दी)
            </label>
            <textarea
              rows={2}
              value={form.home_notice_hi}
              onChange={(e) => setForm((p) => ({ ...p, home_notice_hi: e.target.value }))}
              className="w-full p-3 rounded-xl pm-admin-input text-xs"
            />
          </div>
        </div>
      </AdminGlassCard>

      {/* Terms, Privacy & Game Rules Editor */}
      <AdminGlassCard className="p-5 space-y-4">
        <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
          Terms &amp; Conditions, Privacy Policy &amp; Game Rules Copy
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Terms &amp; Conditions (Plain Text)
            </label>
            <textarea
              rows={7}
              value={form.terms_content}
              onChange={(e) => setForm((p) => ({ ...p, terms_content: e.target.value }))}
              placeholder="Leave blank to use default built-in terms..."
              className="w-full p-3 rounded-xl pm-admin-input text-xs leading-relaxed"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Privacy Policy (Plain Text)
            </label>
            <textarea
              rows={7}
              value={form.privacy_content}
              onChange={(e) => setForm((p) => ({ ...p, privacy_content: e.target.value }))}
              placeholder="Leave blank to use default built-in privacy policy..."
              className="w-full p-3 rounded-xl pm-admin-input text-xs leading-relaxed"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--pm-text-muted)] mb-1">
              Game Rules &amp; Settlement Notes
            </label>
            <textarea
              rows={7}
              value={form.game_rules_content}
              onChange={(e) => setForm((p) => ({ ...p, game_rules_content: e.target.value }))}
              placeholder="Shown directly on the Game Rate & Rules screen for players..."
              className="w-full p-3 rounded-xl pm-admin-input text-xs leading-relaxed"
            />
          </div>
        </div>
      </AdminGlassCard>
    </div>
  );
}

/* ============================================================================
   9. STAFF & GRANULAR RBAC MANAGEMENT
   ============================================================================ */
const ALL_PERMISSIONS: Array<{ key: string; label: string }> = [
  { key: 'view_dashboard', label: 'View Dashboard' },
  { key: 'view_users', label: 'View Users & Bids' },
  { key: 'manage_users', label: 'Block / Reset Users' },
  { key: 'adjust_balances', label: 'Credit / Debit Points' },
  { key: 'manage_markets', label: 'Manage Markets' },
  { key: 'manage_rates', label: 'Manage Game Rates' },
  { key: 'manage_bets', label: 'Log Bet Audit Notes' },
  { key: 'manage_results', label: 'Declare & Correct Results' },
  { key: 'manage_payments', label: 'Approve Deposits / Withdrawals' },
  { key: 'manage_settings', label: 'CMS, Branding & Broadcasts' },
  { key: 'view_audit_logs', label: 'View Audit Logs' },
];

interface StaffRow {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  role: string;
  permissions_json: string;
  is_active: number;
  referral_code: string | null;
  created_at: string;
}

export function AdminStaffSection() {
  const { pushToast } = useAdminFeedback();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [defaultPerms, setDefaultPerms] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'FINANCE' | 'SUPPORT'>('FINANCE');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const [editingStaff, setEditingStaff] = useState<{ id: number; name: string; role: string; perms: string[] } | null>(
    null
  );
  const [savingPerms, setSavingPerms] = useState(false);
  const [confirmCfg, setConfirmCfg] = useState<AdminConfirmConfig | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ staff: StaffRow[]; defaultPermissions: Record<string, string[]> }>(
        '/api/admin/staff',
        { auth: 'admin' }
      );
      setStaff(res.staff || []);
      setDefaultPerms(res.defaultPermissions || {});
      setSelectedPerms((prev) => (prev.length ? prev : res.defaultPermissions?.FINANCE || []));
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load staff accounts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRoleSelect = (nextRole: 'ADMIN' | 'FINANCE' | 'SUPPORT') => {
    setRole(nextRole);
    setSelectedPerms(defaultPerms[nextRole] || []);
  };

  const handleCreate = async () => {
    setCreating(true);
    try {
      await apiRequest('/api/admin/staff', {
        method: 'POST',
        auth: 'admin',
        body: { name, mobile, password, role, permissions: selectedPerms },
      });
      pushToast(`Staff account ${name} created with ${role} role.`, 'success');
      setName('');
      setMobile('');
      setPassword('');
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create staff member.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveStaffPerms = async () => {
    if (!editingStaff) return;
    setSavingPerms(true);
    try {
      await apiRequest(`/api/admin/staff/${editingStaff.id}`, {
        method: 'PATCH',
        auth: 'admin',
        body: { permissions: editingStaff.perms },
      });
      pushToast(`Permissions updated for ${editingStaff.name}.`, 'success');
      setEditingStaff(null);
      load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Permission update failed.', 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
          Staff Accounts &amp; Role-Based Access Control (RBAC)
        </h1>
        <p className="text-xs text-[var(--pm-text-muted)] mt-1">
          Create sub-admins with granular server-enforced module permissions. Support accounts are strictly prevented from financial or result mutations.
        </p>
      </div>

      {/* Create Staff Card */}
      <AdminGlassCard className="p-5 space-y-4">
        <div className="flex items-center gap-2 text-[var(--pm-accent-bright)]">
          <UserPlus className="w-4 h-4" />
          <h2 className="font-display text-base font-semibold">Add Sub-Admin / Staff Member</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name"
            className="h-11 px-3.5 rounded-xl pm-admin-input text-xs sm:text-sm"
          />
          <input
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit Mobile"
            className="h-11 px-3.5 rounded-xl pm-admin-input text-xs sm:text-sm font-mono-num"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 8 chars)"
            className="h-11 px-3.5 rounded-xl pm-admin-input text-xs sm:text-sm"
          />
          <select
            value={role}
            onChange={(e) => handleRoleSelect(e.target.value as 'ADMIN' | 'FINANCE' | 'SUPPORT')}
            className="h-11 px-3.5 rounded-xl pm-admin-input text-xs sm:text-sm font-semibold"
          >
            <option value="ADMIN">ADMIN (Tenant Sub-Admin)</option>
            <option value="FINANCE">FINANCE (Payments &amp; Ledger)</option>
            <option value="SUPPORT">SUPPORT (Read-Only Helpdesk)</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          {ALL_PERMISSIONS.map((perm) => {
            const active = selectedPerms.includes(perm.key);
            return (
              <button
                key={perm.key}
                type="button"
                onClick={() =>
                  setSelectedPerms((prev) =>
                    prev.includes(perm.key) ? prev.filter((p) => p !== perm.key) : [...prev, perm.key]
                  )
                }
                className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                  active
                    ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold'
                    : 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                }`}
              >
                {perm.label}
              </button>
            );
          })}
        </div>

        <div className="flex justify-end">
          <AdminButton3D variant="gold" size="md" loading={creating} onClick={handleCreate}>
            <UserPlus className="w-4 h-4" />
            <span>Create Staff Account</span>
          </AdminButton3D>
        </div>
      </AdminGlassCard>

      {/* Staff Directory */}
      {loading && staff.length === 0 ? (
        <AdminSectionSkeleton rows={4} />
      ) : (
        <div className="space-y-3">
          {staff.map((s) => {
            let perms: string[] = [];
            try {
              perms = JSON.parse(s.permissions_json);
            } catch {
              perms = [];
            }
            const isOwner = s.role === 'OWNER' || s.role === 'SUPERADMIN';
            return (
              <AdminGlassCard key={s.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-[var(--pm-text)]">{s.name}</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]">
                      {s.role}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                        s.is_active
                          ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                          : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                      }`}
                    >
                      {s.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <div className="text-xs font-mono-num text-[var(--pm-text-muted)]">
                    {s.mobile} · {s.public_id}
                    {s.referral_code ? ` · Ref: ${s.referral_code}` : ''}
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {perms.map((p) => (
                      <span
                        key={p}
                        className="px-2 py-0.5 rounded bg-[var(--pm-input)] border border-[var(--pm-border)] text-[10px] text-[var(--pm-text-secondary)]"
                      >
                        {p.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                </div>

                {!isOwner && (
                  <div className="flex items-center gap-2 shrink-0">
                    <AdminButton3D
                      variant="glass"
                      size="sm"
                      onClick={() => setEditingStaff({ id: s.id, name: s.name, role: s.role, perms })}
                    >
                      Edit Permissions
                    </AdminButton3D>
                    <AdminButton3D
                      variant={s.is_active ? 'crimson' : 'emerald'}
                      size="sm"
                      onClick={() =>
                        setConfirmCfg({
                          title: s.is_active ? `Disable ${s.name}?` : `Re-enable ${s.name}?`,
                          description: s.is_active
                            ? 'Immediately revokes active admin sessions for this staff member.'
                            : 'Restores dashboard login access for this staff member.',
                          confirmLabel: s.is_active ? 'Disable Account' : 'Enable Account',
                          variant: s.is_active ? 'crimson' : 'emerald',
                          onConfirm: async () => {
                            await apiRequest(`/api/admin/staff/${s.id}`, {
                              method: 'PATCH',
                              auth: 'admin',
                              body: { isActive: !s.is_active },
                            });
                            pushToast(`Staff account ${s.is_active ? 'disabled' : 'enabled'}.`, 'success');
                            load();
                          },
                        })
                      }
                    >
                      {s.is_active ? 'Disable' : 'Enable'}
                    </AdminButton3D>
                  </div>
                )}
              </AdminGlassCard>
            );
          })}
        </div>
      )}

      {/* Edit Staff Permissions Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="pm-admin-glass-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-text)]">
                Permissions · {editingStaff.name} ({editingStaff.role})
              </h3>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_PERMISSIONS.map((perm) => {
                const active = editingStaff.perms.includes(perm.key);
                return (
                  <button
                    key={perm.key}
                    type="button"
                    onClick={() =>
                      setEditingStaff((prev) =>
                        prev
                          ? {
                              ...prev,
                              perms: prev.perms.includes(perm.key)
                                ? prev.perms.filter((p) => p !== perm.key)
                                : [...prev.perms, perm.key],
                            }
                          : null
                      )
                    }
                    className={`px-3 py-2.5 rounded-xl border text-left text-xs flex items-center justify-between ${
                      active
                        ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-text)] font-semibold'
                        : 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                    }`}
                  >
                    <span>{perm.label}</span>
                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--pm-success)]" />}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <AdminButton3D variant="glass" size="md" onClick={() => setEditingStaff(null)}>
                Cancel
              </AdminButton3D>
              <AdminButton3D variant="gold" size="md" loading={savingPerms} onClick={handleSaveStaffPerms}>
                Save Permissions
              </AdminButton3D>
            </div>
          </div>
        </div>
      )}

      <AdminConfirmModal config={confirmCfg} onClose={() => setConfirmCfg(null)} />
    </div>
  );
}

/* ============================================================================
   10. IMMUTABLE AUDIT LOGS & CRYPTOGRAPHIC CHAIN MONITOR
   ============================================================================ */
const AUDIT_CATEGORIES = [
  'ALL',
  'DEPOSITS',
  'WITHDRAWALS',
  'MARKETS',
  'RESULTS',
  'USERS',
  'CONTENT',
  'APPEARANCE',
  'STAFF',
] as const;

export function AdminAuditSection({ admin }: { admin: AdminUser }) {
  const { pushToast } = useAdminFeedback();
  const canPayments = admin.isSuperAdmin || admin.permissions.includes('manage_payments');
  const [category, setCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [integrity, setIntegrity] = useState<{ valid: boolean; checkedCount: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [confirmCfg, setConfirmCfg] = useState<AdminConfirmConfig | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ category });
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiRequest<{
        logs: Array<Record<string, unknown>>;
        integrity: { valid: boolean; checkedCount: number };
      }>(`/api/admin/audit-logs?${qs.toString()}`, { auth: 'admin' });
      setLogs(res.logs || []);
      setIntegrity(res.integrity || null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load audit logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [category, search, pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExportAudit = async () => {
    setExporting(true);
    await downloadAdminCsv('audit', (msg) => pushToast(msg, 'error'));
    setExporting(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
            Immutable Audit Log &amp; Chain Verification
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1">
            Append-only SHA-256 hash-chained log of every deposit UTR submission, settlement, market change, CMS publish, and staff mutation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {integrity && (
            <span
              className={`px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
                integrity.valid
                  ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                  : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
              }`}
            >
              {integrity.valid ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
              <span>
                {integrity.valid
                  ? `Chain Verified (${integrity.checkedCount} entries)`
                  : 'Chain Verification Alert'}
              </span>
            </span>
          )}

          <AdminButton3D variant="gold" size="md" loading={exporting} onClick={handleExportAudit}>
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </AdminButton3D>
        </div>
      </div>

      {/* Category Pills & Search */}
      <AdminGlassCard className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {AUDIT_CATEGORIES.map((cat) => (
            <AdminButton3D
              key={cat}
              variant={category === cat ? 'gold' : 'glass'}
              size="sm"
              onClick={() => setCategory(cat)}
            >
              {cat}
            </AdminButton3D>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[var(--pm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, actor, UTR, reference ID, mobile..."
              className="w-full h-11 pl-9 pr-3 rounded-xl pm-admin-input text-xs sm:text-sm"
            />
          </div>
          <AdminButton3D variant="glass" size="md" onClick={load} loading={loading}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </AdminButton3D>
        </div>
      </AdminGlassCard>

      {loading && logs.length === 0 ? (
        <AdminSectionSkeleton rows={6} />
      ) : logs.length === 0 ? (
        <AdminEmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No audit events found"
          description="Try switching category to ALL or clearing the search filter."
        />
      ) : (
        <div className="space-y-2.5">
          {logs.map((row) => {
            const depId = Number(row.deposit_id || 0);
            const depStatus = String(row.deposit_status || '');
            const canSwiftVerify =
              canPayments && depId > 0 && (depStatus === 'PENDING' || depStatus === 'PENDING_REVIEW');
            return (
              <AdminGlassCard key={String(row.id)} className="p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[10px] font-bold uppercase tracking-wider text-[var(--pm-accent-bright)]">
                        {String(row.action)}
                      </span>
                      <span className="text-xs font-semibold text-[var(--pm-text)]">
                        {String(row.actor_name)} ({String(row.actor_role)})
                      </span>
                      <span className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                        {String(row.target_type)} · {String(row.target_id)}
                      </span>
                    </div>

                    {Boolean(row.deposit_utr_number) && (
                      <div className="text-xs text-[var(--pm-text-secondary)]">
                        Deposit ₹{Number(row.deposit_amount_points || 0).toLocaleString('en-IN')} · UTR:{' '}
                        <strong className="font-mono-num text-[var(--pm-accent-bright)]">
                          {String(row.deposit_utr_number)}
                        </strong>{' '}
                        · Status: <strong>{depStatus}</strong>
                      </div>
                    )}

                    <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)] break-all">
                      {String(row.details_json || '')}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                      {String(row.created_at)}
                    </span>

                    {canSwiftVerify && (
                      <div className="flex items-center gap-2">
                        <AdminButton3D
                          variant="emerald"
                          size="sm"
                          onClick={() =>
                            setConfirmCfg({
                              title: `Swift Credit · ₹${Number(row.deposit_amount_points || 0).toLocaleString('en-IN')}`,
                              description: `Verify UTR ${String(row.deposit_utr_number || '')} and credit player wallet atomically.`,
                              confirmLabel: 'Verify & Credit',
                              variant: 'emerald',
                              requireReason: true,
                              minReasonLength: 4,
                              reasonPlaceholder: 'UTR verified in merchant statement',
                              onConfirm: async (reason) => {
                                await apiRequest(`/api/admin/deposits/${depId}/decision`, {
                                  method: 'POST',
                                  auth: 'admin',
                                  body: {
                                    decision: 'COMPLETED',
                                    reason,
                                    paymentRef: String(row.deposit_utr_number || ''),
                                  },
                                });
                                pushToast('UTR verified & wallet credited!', 'success');
                                load();
                              },
                            })
                          }
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verify &amp; Credit</span>
                        </AdminButton3D>
                        <AdminButton3D
                          variant="crimson"
                          size="sm"
                          onClick={() =>
                            setConfirmCfg({
                              title: `Reject Deposit UTR · ${String(row.deposit_utr_number || '')}`,
                              description: 'Declines this pending deposit without crediting wallet.',
                              confirmLabel: 'Reject Deposit',
                              variant: 'crimson',
                              requireReason: true,
                              minReasonLength: 4,
                              reasonPlaceholder: 'UTR not matched in statement',
                              onConfirm: async (reason) => {
                                await apiRequest(`/api/admin/deposits/${depId}/decision`, {
                                  method: 'POST',
                                  auth: 'admin',
                                  body: { decision: 'DECLINED', reason },
                                });
                                pushToast('Pending deposit rejected.', 'info');
                                load();
                              },
                            })
                          }
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </AdminButton3D>
                      </div>
                    )}
                  </div>
                </div>
              </AdminGlassCard>
            );
          })}
        </div>
      )}

      <AdminConfirmModal config={confirmCfg} onClose={() => setConfirmCfg(null)} />
    </div>
  );
}
