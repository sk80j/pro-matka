import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  Coins,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  UserCheck,
  X,
  ShieldCheck,
  History,
} from 'lucide-react';
import { apiRequest, type AdminUser } from '../lib/api';

interface SearchableUserRow {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  balance_points: number;
  held_points?: number;
  status: string;
  admin_name?: string | null;
}

interface PointCreditRecord {
  id: number;
  reference_id: string;
  user_id: number;
  user_public_id: string;
  user_name: string;
  user_mobile: string;
  admin_id: number;
  admin_name: string;
  admin_role: string;
  amount_points: number;
  balance_before: number;
  balance_after: number;
  note: string;
  created_at: string;
}

interface AdminAllocationInfo {
  allocatedPoints: number;
  usedPoints: number;
  availablePoints: number;
}

function formatPts(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString('en-IN');
}

function formatDateTime(ts: string | null | undefined): string {
  if (!ts) return '—';
  const normalized = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return ts;
  return dt.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ptc-${crypto.randomUUID()}`;
  }
  return `ptc-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

const QUICK_POINT_AMOUNTS = [100, 500, 1000, 5000];

export function AdminAddPointsSection({ admin }: { admin: AdminUser }) {
  // User search & selection
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<SearchableUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [selectedUser, setSelectedUser] = useState<SearchableUserRow | null>(null);

  // Add points form
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Confirmation modal & strict idempotency state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Credit history & tenant admin allocation
  const [historyQuery, setHistoryQuery] = useState('');
  const [credits, setCredits] = useState<PointCreditRecord[]>([]);
  const [adminAllocation, setAdminAllocation] = useState<AdminAllocationInfo | null>(null);
  const [loadingCredits, setLoadingCredits] = useState(true);

  const loadUsers = useCallback(async (searchText: string) => {
    setLoadingUsers(true);
    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set('q', searchText.trim());
      const res = await apiRequest<{ users: SearchableUserRow[] }>(
        `/api/admin/users?${params.toString()}`,
        { auth: 'admin' }
      );
      setUsers(res.users || []);
      setSelectedUser((prev) => {
        if (!prev) return null;
        const fresh = (res.users || []).find((u) => u.id === prev.id);
        return fresh ? fresh : prev;
      });
    } catch {
      // keep existing state
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const loadCredits = useCallback(async (searchText: string) => {
    setLoadingCredits(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (searchText.trim()) params.set('q', searchText.trim());
      const res = await apiRequest<{
        credits: PointCreditRecord[];
        adminAllocation: AdminAllocationInfo | null;
      }>(`/api/admin/point-credits?${params.toString()}`, { auth: 'admin' });
      setCredits(res.credits || []);
      setAdminAllocation(res.adminAllocation || null);
    } catch {
      // keep existing state
    } finally {
      setLoadingCredits(false);
    }
  }, []);

  // Debounced user search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers(userQuery);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [userQuery, loadUsers]);

  // Debounced credit history search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCredits(historyQuery);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [historyQuery, loadCredits]);

  const parsedAmount = Number(amountInput);
  const isValidAmount =
    amountInput.trim() !== '' &&
    Number.isInteger(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= 10_000_000;

  const exceedsAdminAllocation = Boolean(
    adminAllocation && isValidAmount && parsedAmount > adminAllocation.availablePoints
  );

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    if (!selectedUser) {
      setFormError('Please search and select a user first.');
      return;
    }
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setFormError('Enter a valid positive whole number of points.');
      return;
    }
    if (parsedAmount > 10_000_000) {
      setFormError('Single credit cannot exceed 1,00,00,000 points.');
      return;
    }
    if (noteInput.trim().length > 200) {
      setFormError('Optional note cannot exceed 200 characters.');
      return;
    }
    if (adminAllocation && parsedAmount > adminAllocation.availablePoints) {
      setFormError(
        `Insufficient allocated points. Available: ${formatPts(adminAllocation.availablePoints)} pts.`
      );
      return;
    }

    // Generate one idempotency key per confirmation modal session so retries/double clicks cannot double-credit
    setPendingIdempotencyKey(generateIdempotencyKey());
    setConfirmOpen(true);
  };

  const handleCloseConfirm = () => {
    if (submitting) return;
    setConfirmOpen(false);
    setPendingIdempotencyKey(null);
  };

  const handleConfirmCredit = async () => {
    if (!selectedUser || !pendingIdempotencyKey || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setFormError(null);

    try {
      const res = await apiRequest<{
        success: boolean;
        duplicatePrevented?: boolean;
        referenceId: string;
        balanceBefore: number;
        balanceAfter: number;
        credit: PointCreditRecord;
      }>(`/api/admin/users/${selectedUser.id}/add-points`, {
        method: 'POST',
        auth: 'admin',
        body: {
          amountPoints: parsedAmount,
          note: noteInput.trim(),
          idempotencyKey: pendingIdempotencyKey,
        },
      });

      setConfirmOpen(false);
      setPendingIdempotencyKey(null);
      setAmountInput('');
      setNoteInput('');
      setSelectedUser((prev) =>
        prev && prev.id === selectedUser.id
          ? { ...prev, balance_points: res.balanceAfter }
          : prev
      );

      setFeedback({
        type: 'success',
        text: res.duplicatePrevented
          ? `Credit already processed (${res.referenceId}). No duplicate points were added. Current balance: ${formatPts(res.balanceAfter)} pts.`
          : `Successfully added +${formatPts(parsedAmount)} pts to ${selectedUser.name} (${selectedUser.public_id}). Balance: ${formatPts(res.balanceBefore)} → ${formatPts(res.balanceAfter)} pts · Ref: ${res.referenceId}`,
      });

      await Promise.all([loadUsers(userQuery), loadCredits(historyQuery)]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add points.';
      setFormError(message);
      setFeedback({ type: 'error', text: message });
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const handleQuickAdd = (delta: number) => {
    setFormError(null);
    const current = Number.isInteger(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
    const next = Math.min(10_000_000, current + delta);
    setAmountInput(String(next));
  };

  const handleRefreshAll = () => {
    void loadUsers(userQuery);
    void loadCredits(historyQuery);
  };

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Coins className="w-5 h-5 text-[var(--pm-accent)] shrink-0" />
            <span>Add Points to User</span>
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Search and select a player, verify the credit details in confirmation, and record every point addition securely.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {adminAllocation && (
            <div className="px-3 py-1.5 rounded-lg bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-xs font-medium text-[var(--pm-accent-bright)] font-mono-num">
              Available Allocation: <strong>{formatPts(adminAllocation.availablePoints)} pts</strong>{' '}
              <span className="text-gray-500">/ {formatPts(adminAllocation.allocatedPoints)}</span>
            </div>
          )}
          <button
            type="button"
            onClick={handleRefreshAll}
            className="h-9 px-3 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs border flex items-start justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
            )}
            <span className="leading-relaxed font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-gray-400 hover:text-gray-700 shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Workspace: User Picker + Credit Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Search & Select User */}
        <div className="lg:col-span-7 bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-gray-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">1. Search & Select User</h3>
              <span className="text-xs text-gray-500 font-mono-num">
                {loadingUsers ? 'Searching...' : `${users.length} user${users.length === 1 ? '' : 's'}`}
              </span>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search by name, mobile number, or User ID (e.g. PM-1001)..."
                className="w-full h-10 pl-9 pr-9 rounded-lg pm-input text-sm"
              />
              {userQuery && (
                <button
                  type="button"
                  onClick={() => setUserQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                  aria-label="Clear user search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-gray-100 max-h-[420px] overflow-y-auto">
            {loadingUsers && users.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">Loading users...</div>
            ) : users.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">
                No matching users found. Try searching by name, mobile number, or User ID.
              </div>
            ) : (
              users.map((u) => {
                const isSelected = selectedUser?.id === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setSelectedUser(u);
                      setFormError(null);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-[var(--pm-accent-soft)] border-l-4 border-l-[var(--pm-accent)]'
                        : 'hover:bg-gray-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-gray-900 truncate">{u.name}</span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            u.status === 'BLOCKED'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {u.status}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 font-mono-num mt-0.5 truncate">
                        {u.public_id} · {u.mobile}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-num text-gray-900">
                        {formatPts(u.balance_points)} pts
                      </div>
                      <div className="text-[11px] font-medium text-[var(--pm-accent)]">
                        {isSelected ? 'Selected' : 'Select'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Enter Points & Optional Note */}
        <div className="lg:col-span-5 bg-white border border-gray-200 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <form onSubmit={handleOpenConfirm} className="space-y-4">
            <h3 className="text-sm font-semibold text-gray-900">2. Enter Points & Note</h3>

            {selectedUser ? (
              <div className="rounded-lg bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <UserCheck className="w-4 h-4 text-[var(--pm-accent)] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-gray-900 truncate">{selectedUser.name}</div>
                    <div className="text-xs text-gray-600 font-mono-num">
                      {selectedUser.public_id} · {selectedUser.mobile}
                    </div>
                    <div className="text-xs text-gray-700 mt-1 font-mono-num">
                      Current Balance: <strong>{formatPts(selectedUser.balance_points)} pts</strong>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded border border-gray-200 bg-white shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="rounded-lg bg-gray-50 border border-dashed border-gray-300 p-4 text-center text-xs text-gray-500">
                Select a user from the left list to add points.
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="admin-add-points-amount" className="block text-xs font-medium text-gray-700">
                Points Quantity
              </label>
              <input
                id="admin-add-points-amount"
                type="number"
                inputMode="numeric"
                min={1}
                max={10000000}
                step={1}
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value.replace(/[^0-9]/g, ''));
                  setFormError(null);
                }}
                placeholder="Enter whole points (e.g. 500)"
                className="w-full h-11 px-3.5 rounded-lg pm-input font-mono-num text-sm"
                disabled={!selectedUser}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_POINT_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={!selectedUser}
                    onClick={() => handleQuickAdd(amt)}
                    className="px-2.5 py-1 rounded-md bg-gray-100 hover:bg-gray-200 text-xs font-mono-num font-medium text-gray-700 disabled:opacity-40 transition-colors"
                  >
                    +{formatPts(amt)}
                  </button>
                ))}
                {amountInput && (
                  <button
                    type="button"
                    onClick={() => setAmountInput('')}
                    className="px-2.5 py-1 rounded-md bg-white border border-gray-200 hover:bg-gray-50 text-xs text-gray-500"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {selectedUser && isValidAmount && (
              <div className="rounded-lg bg-gray-50 border border-gray-200 px-3.5 py-2.5 flex items-center justify-between text-xs font-mono-num">
                <span className="text-gray-600">Updated Balance Preview</span>
                <span className="font-semibold text-emerald-700">
                  {formatPts(selectedUser.balance_points)} → {formatPts(selectedUser.balance_points + parsedAmount)} pts
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="admin-add-points-note" className="block text-xs font-medium text-gray-700">
                  Note <span className="text-gray-400 font-normal">(Optional)</span>
                </label>
                <span className="text-[11px] text-gray-400 font-mono-num">{noteInput.length}/200</span>
              </div>
              <input
                id="admin-add-points-note"
                type="text"
                maxLength={200}
                value={noteInput}
                onChange={(e) => {
                  setNoteInput(e.target.value);
                  setFormError(null);
                }}
                placeholder="Optional note (e.g. Cash received, Bonus, Manual deposit)"
                className="w-full h-10 px-3.5 rounded-lg pm-input text-sm"
                disabled={!selectedUser}
              />
            </div>

            {(formError || exceedsAdminAllocation) && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {formError ||
                  `Amount exceeds your available allocation (${formatPts(adminAllocation?.availablePoints)} pts).`}
              </div>
            )}

            <button
              type="submit"
              disabled={!selectedUser || !isValidAmount || exceedsAdminAllocation}
              className="w-full h-11 rounded-lg gold-surface-btn text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Review & Add Points</span>
            </button>
          </form>

          <p className="text-[11px] text-gray-500 mt-4 pt-3 border-t border-gray-100">
            Crediting as <strong className="text-gray-700">{admin.name}</strong> ({admin.role}). Every credit is verified on the server, recorded in credit history, and visible immediately in the user&apos;s wallet & passbook.
          </p>
        </div>
      </div>

      {/* Credit History Table */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--pm-accent)]" />
            <h3 className="text-sm font-semibold text-gray-900">Point Credit History</h3>
            <span className="text-xs text-gray-500 font-mono-num">({credits.length})</span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Filter by user, mobile, ref, admin, note..."
              className="w-full h-9 pl-8 pr-8 rounded-lg pm-input text-xs"
            />
            {historyQuery && (
              <button
                type="button"
                onClick={() => setHistoryQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                aria-label="Clear history search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {loadingCredits && credits.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">Loading credit history...</div>
        ) : credits.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-500">
            No point credit records found yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold">
                  <th className="py-2.5 px-4">Date & Time</th>
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4 text-right">Points Added</th>
                  <th className="py-2.5 px-4">Admin</th>
                  <th className="py-2.5 px-4">Note</th>
                  <th className="py-2.5 px-4">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {credits.map((c) => (
                  <tr key={c.id} className="hover:bg-gray-50/70">
                    <td className="py-3 px-4 font-mono-num text-gray-600 whitespace-nowrap">
                      {formatDateTime(c.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-gray-900">{c.user_name}</div>
                      <div className="text-[11px] text-gray-500 font-mono-num">
                        {c.user_public_id} · {c.user_mobile}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                      <div className="font-bold text-emerald-700">+{formatPts(c.amount_points)} pts</div>
                      <div className="text-[11px] text-gray-500">
                        {formatPts(c.balance_before)} → {formatPts(c.balance_after)}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-gray-900">{c.admin_name}</div>
                      <div className="text-[11px] text-gray-500">{c.admin_role}</div>
                    </td>
                    <td className="py-3 px-4 text-gray-700 max-w-[240px]">
                      {c.note ? c.note : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[11px] text-gray-500 whitespace-nowrap">
                      {c.reference_id}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={handleCloseConfirm}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-add-points-title"
            className="bg-white border border-gray-200 rounded-2xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="confirm-add-points-title" className="text-base font-bold text-gray-900">
                  Confirm Point Credit
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Please verify these details before adding points to the user&apos;s wallet.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCloseConfirm}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                aria-label="Close confirmation dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-gray-50 border border-gray-200 divide-y divide-gray-200 text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-gray-500">User</span>
                <span className="font-semibold text-gray-900 text-right">
                  {selectedUser.name} ({selectedUser.public_id})
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-gray-500">Mobile</span>
                <span className="font-mono-num text-gray-800">{selectedUser.mobile}</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-gray-500">Points to Add</span>
                <span className="font-mono-num text-base font-bold text-emerald-700">
                  +{formatPts(parsedAmount)} pts
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-gray-500">Balance After Credit</span>
                <span className="font-mono-num font-semibold text-gray-900">
                  {formatPts(selectedUser.balance_points)} → {formatPts(selectedUser.balance_points + parsedAmount)} pts
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                <span className="text-gray-500 shrink-0">Note</span>
                <span className="text-gray-800 text-right break-words">
                  {noteInput.trim() || <span className="text-gray-400">No note</span>}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-gray-500">Authorized Admin</span>
                <span className="font-medium text-gray-800 text-right">
                  {admin.name} ({admin.role})
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={handleCloseConfirm}
                className="h-10 px-4 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmCredit}
                className="h-10 px-4 rounded-lg gold-surface-btn text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Adding Points...' : 'Confirm & Add Points'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
