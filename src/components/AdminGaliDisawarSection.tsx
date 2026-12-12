import { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Edit3,
  CheckCircle2,
  XCircle,
  Clock,
  History,
  Award,
  AlertTriangle,
  RefreshCw,
  X,
  Power,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatHHMM12 } from '../shared/matkaRules';

interface GldsGameItem {
  id: number;
  slug: string;
  name: string;
  nameHi: string;
  openTime: string;
  closeTime: string;
  resultTime: string;
  hasTimingSet?: boolean;
  isEnabled: boolean;
  manualStatus: 'AUTO' | 'OPEN' | 'CLOSED' | string;
  displayOrder: number;
  selectedDateResult: {
    date: string;
    status: 'PENDING' | 'PUBLISHED';
    resultValue: string | null;
    updatedBy: string | null;
    updatedAt: string | null;
    publishedAt: string | null;
    hasRecord: boolean;
  };
  latestPublishedResult: {
    date: string;
    resultValue: string | null;
    updatedBy: string | null;
    updatedAt: string | null;
    publishedAt: string | null;
  } | null;
}

interface GldsResultRow {
  id: number;
  marketId: number;
  marketName: string;
  resultDate: string;
  status: 'PENDING' | 'PUBLISHED';
  resultValue: string | null;
  leftDigit: string | null;
  rightDigit: string | null;
  updatedBy: string;
  updatedAt: string;
  publishedAt: string | null;
}

interface GldsHistoryRow {
  id: number;
  market_id: number;
  market_name: string;
  result_date: string;
  action: 'SET_PENDING' | 'PUBLISH' | 'CORRECTION' | string;
  previous_status: string | null;
  new_status: string;
  previous_result: string | null;
  new_result: string | null;
  note: string | null;
  admin_id: number;
  admin_name: string;
  admin_role: string;
  created_at: string;
}

interface GldsResultPreview {
  marketId: number;
  marketName: string;
  resultDate: string;
  action: 'SET_PENDING' | 'PUBLISH' | 'CORRECTION';
  previousStatus: 'PENDING' | 'PUBLISHED' | null;
  previousResult: string | null;
  newStatus: 'PENDING' | 'PUBLISHED';
  newResult: string | null;
  leftDigit: string | null;
  rightDigit: string | null;
  affectedBetCount: number;
  winningBetCount: number;
  totalPayoutPoints: number;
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

export function AdminGaliDisawarSection() {
  const [subTab, setSubTab] = useState<'GAMES' | 'RESULTS'>('GAMES');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [serverDate, setServerDate] = useState<string>('');
  const [games, setGames] = useState<GldsGameItem[]>([]);
  const [results, setResults] = useState<GldsResultRow[]>([]);
  const [history, setHistory] = useState<GldsHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit Game form state
  const [showGameForm, setShowGameForm] = useState(false);
  const [editingGameId, setEditingGameId] = useState<number | null>(null);
  const [gameName, setGameName] = useState('');
  const [gameNameHi, setGameNameHi] = useState('');
  const [openTime, setOpenTime] = useState('');
  const [closeTime, setCloseTime] = useState('');
  const [resultTime, setResultTime] = useState('');
  const [manualStatus, setManualStatus] = useState<'AUTO' | 'OPEN' | 'CLOSED'>('AUTO');
  const [isEnabled, setIsEnabled] = useState(true);
  const [savingGame, setSavingGame] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Result management state
  const [resultMarketId, setResultMarketId] = useState<string>('');
  const [resultDate, setResultDate] = useState<string>('');
  const [resultStatus, setResultStatus] = useState<'PENDING' | 'PUBLISHED'>('PUBLISHED');
  const [resultValue, setResultValue] = useState('');
  const [resultNote, setResultNote] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<GldsResultPreview | null>(null);
  const [savingResult, setSavingResult] = useState(false);

  const loadOverview = useCallback(async (dateOverride?: string) => {
    setLoading(true);
    try {
      const q = dateOverride ? `?date=${encodeURIComponent(dateOverride)}` : selectedDate ? `?date=${encodeURIComponent(selectedDate)}` : '';
      const data = await apiRequest<{
        serverDate: string;
        selectedDate: string;
        games: GldsGameItem[];
        results: GldsResultRow[];
        history: GldsHistoryRow[];
      }>(`/api/admin/gali-disawar/overview${q}`, { auth: 'admin' });

      setServerDate(data.serverDate);
      if (!selectedDate && !dateOverride) {
        setSelectedDate(data.selectedDate);
      }
      if (!resultDate) {
        setResultDate(data.serverDate);
      }
      setGames(data.games);
      setResults(data.results);
      setHistory(data.history);

      if (!resultMarketId && data.games.length > 0) {
        setResultMarketId(String(data.games[0].id));
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Gali Disawar management data.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedDate, resultDate, resultMarketId]);

  useEffect(() => {
    loadOverview();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreateForm = () => {
    setEditingGameId(null);
    setGameName('');
    setGameNameHi('');
    setOpenTime('');
    setCloseTime('');
    setResultTime('');
    setManualStatus('AUTO');
    setIsEnabled(true);
    setShowGameForm(true);
    setFeedback(null);
  };

  const openEditForm = (g: GldsGameItem) => {
    setEditingGameId(g.id);
    setGameName(g.name);
    setGameNameHi(g.nameHi || g.name);
    setOpenTime(g.openTime || '');
    setCloseTime(g.closeTime || '');
    setResultTime(g.resultTime || '');
    setManualStatus((g.manualStatus as 'AUTO' | 'OPEN' | 'CLOSED') || 'AUTO');
    setIsEnabled(g.isEnabled);
    setShowGameForm(true);
    setFeedback(null);
  };

  const handleSaveGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmed = gameName.trim();
    if (trimmed.length < 2) {
      setFeedback({ type: 'error', text: 'Game name must be at least 2 characters.' });
      return;
    }

    setSavingGame(true);
    try {
      const payload = {
        name: trimmed,
        nameHi: gameNameHi.trim() || trimmed,
        openTime,
        closeTime,
        resultTime: resultTime || closeTime,
        manualStatus,
        isEnabled,
      };
      if (editingGameId) {
        const res = await apiRequest<{ message: string }>(`/api/admin/gali-disawar/games/${editingGameId}`, {
          method: 'PATCH',
          auth: 'admin',
          body: payload,
        });
        setFeedback({ type: 'success', text: res.message || 'GL-DS game updated.' });
      } else {
        const res = await apiRequest<{ message: string; gameId: number }>('/api/admin/gali-disawar/games', {
          method: 'POST',
          auth: 'admin',
          body: payload,
        });
        setFeedback({ type: 'success', text: res.message || 'GL-DS game added.' });
        if (res.gameId && !resultMarketId) {
          setResultMarketId(String(res.gameId));
        }
      }
      setShowGameForm(false);
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save GL-DS game.',
      });
    } finally {
      setSavingGame(false);
    }
  };

  const handleToggleEnabled = async (g: GldsGameItem) => {
    setTogglingId(g.id);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/gali-disawar/games/${g.id}`, {
        method: 'PATCH',
        auth: 'admin',
        body: { isEnabled: !g.isEnabled },
      });
      setFeedback({ type: 'success', text: res.message });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update game status.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const jumpToManageResult = (marketId: number, date?: string, currentVal?: string | null) => {
    setResultMarketId(String(marketId));
    setResultDate(date || serverDate || new Date().toISOString().slice(0, 10));
    if (currentVal && /^\d{2}$/.test(currentVal)) {
      setResultStatus('PUBLISHED');
      setResultValue(currentVal);
    } else {
      setResultStatus('PUBLISHED');
      setResultValue('');
    }
    setResultNote('');
    setSubTab('RESULTS');
    setFeedback(null);
  };

  const handlePreviewResult = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!resultMarketId) {
      setFeedback({ type: 'error', text: 'Please select a GL-DS game first.' });
      return;
    }
    if (resultStatus === 'PUBLISHED' && !/^\d{2}$/.test(resultValue.trim())) {
      setFeedback({
        type: 'error',
        text: 'Enter an exact 2-digit final result (00 to 99, e.g. 41).',
      });
      return;
    }

    setPreviewLoading(true);
    try {
      const data = await apiRequest<GldsResultPreview>('/api/admin/gali-disawar/results/preview', {
        method: 'POST',
        auth: 'admin',
        body: {
          marketId: Number(resultMarketId),
          resultDate: resultDate || serverDate,
          status: resultStatus,
          resultValue: resultStatus === 'PUBLISHED' ? resultValue.trim() : null,
          note: resultNote.trim(),
        },
      });
      setPreviewData(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Validation failed for GL-DS result.',
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmSaveResult = async () => {
    if (!previewData) return;
    setSavingResult(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        message: string;
        settledBets: number;
        totalPayoutPoints: number;
      }>('/api/admin/gali-disawar/results', {
        method: 'POST',
        auth: 'admin',
        body: {
          marketId: previewData.marketId,
          resultDate: previewData.resultDate,
          status: previewData.newStatus,
          resultValue: previewData.newResult,
          note: resultNote.trim(),
          confirmed: true,
        },
      });
      const extra =
        res.settledBets > 0
          ? ` Settled ${res.settledBets} bet(s) (Total Payout: ₹${res.totalPayoutPoints.toLocaleString('en-IN')}).`
          : '';
      setFeedback({ type: 'success', text: `${res.message}${extra}` });
      setPreviewData(null);
      setResultNote('');
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save GL-DS result.',
      });
    } finally {
      setSavingResult(false);
    }
  };

  const cleanResultDigits = resultValue.replace(/\D/g, '').slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Header & Rules Summary Banner */}
      <div className="luxury-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold text-[var(--pm-text)]">
            Gali Disawar (GL-DS) Management
          </h1>
          <p className="text-xs text-[var(--pm-text-muted)]">
            Manage GL-DS games, schedules, results (Loading/Pending → Final 2-digit), and audit history.
            Main markets remain completely separate.
          </p>
          <div className="pt-1 flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="px-2.5 py-1 rounded-lg bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]">
              Jodi (00–99) · Configured Rate · Min ₹10
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]">
              Left Digit (0–9) · 9x · Min ₹50
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]">
              Right Digit (0–9) · 9x · Min ₹50
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => loadOverview()}
            disabled={loading}
            className="h-10 px-3.5 pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text)] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('GAMES');
              openCreateForm();
            }}
            className="h-10 px-4 pm-themed-btn gold-surface-btn text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add GL-DS Game</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-[var(--pm-success)]/10 border-[var(--pm-success)]/35 text-[var(--pm-success)]'
              : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notice"
            className="shrink-0 opacity-80 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--pm-border)] pb-3">
        <button
          type="button"
          onClick={() => setSubTab('GAMES')}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors ${
            subTab === 'GAMES'
              ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]'
              : 'bg-[var(--pm-bg-alt)] text-[var(--pm-text-secondary)] border border-[var(--pm-border)] hover:text-[var(--pm-text)]'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>GL-DS Games &amp; Schedule ({games.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('RESULTS')}
          className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors ${
            subTab === 'RESULTS'
              ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]'
              : 'bg-[var(--pm-bg-alt)] text-[var(--pm-text-secondary)] border border-[var(--pm-border)] hover:text-[var(--pm-text)]'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Results &amp; Audit History ({results.length})</span>
        </button>
      </div>

      {/* TAB 1: GAMES & SCHEDULE MANAGEMENT */}
      {subTab === 'GAMES' && (
        <div className="space-y-5">
          {showGameForm && (
            <form
              onSubmit={handleSaveGame}
              className="luxury-card rounded-2xl p-5 space-y-4 border border-[var(--pm-border-accent)]"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[var(--pm-accent-bright)]">
                  {editingGameId ? 'Edit GL-DS Game' : 'Add New Gali Disawar (GL-DS) Game'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowGameForm(false)}
                  className="w-8 h-8 rounded-lg bg-[var(--pm-bg-alt)] flex items-center justify-center text-[var(--pm-text-muted)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Game Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={gameName}
                    onChange={(e) => setGameName(e.target.value)}
                    placeholder="e.g. GALI, DISAWAR, FARIDABAD"
                    className="w-full h-11 px-3.5 rounded-xl pm-input text-sm uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Hindi Name (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={gameNameHi}
                    onChange={(e) => setGameNameHi(e.target.value)}
                    placeholder="e.g. गली, दिसावर"
                    className="w-full h-11 px-3.5 rounded-xl pm-input text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Availability Mode
                  </label>
                  <select
                    value={manualStatus}
                    onChange={(e) => setManualStatus(e.target.value as 'AUTO' | 'OPEN' | 'CLOSED')}
                    className="w-full h-11 px-3.5 rounded-xl pm-input text-sm"
                  >
                    <option value="AUTO">AUTO (By Schedule)</option>
                    <option value="OPEN">OPEN (Force Open)</option>
                    <option value="CLOSED">CLOSED (Force Closed)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Open Time (IST)
                  </label>
                  <input
                    type="time"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl pm-input font-mono-num text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Close Time (IST)
                  </label>
                  <input
                    type="time"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl pm-input font-mono-num text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                    Result Time (IST)
                  </label>
                  <input
                    type="time"
                    value={resultTime}
                    onChange={(e) => setResultTime(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl pm-input font-mono-num text-sm"
                  />
                </div>
              </div>

              <div className="text-[11px] text-[var(--pm-text-muted)] space-y-1">
                <div>
                  Allowed game options are strictly locked to{' '}
                  <span className="font-semibold text-[var(--pm-text)]">Jodi (00–99)</span>,{' '}
                  <span className="font-semibold text-[var(--pm-text)]">Left Digit (0–9)</span>, and{' '}
                  <span className="font-semibold text-[var(--pm-text)]">Right Digit (0–9)</span>. Extra regular Matka games are never auto-added.
                </div>
                <div>
                  Set and save both Open and Close times to activate the schedule. Until both times are saved, this game
                  displays <span className="font-semibold text-[var(--pm-accent-bright)]">Timing not set</span> and
                  will not accept bets.
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--pm-border)]">
                <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--pm-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    onChange={(e) => setIsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[var(--pm-accent)]"
                  />
                  <span>Enabled (visible to players in Gali Disawar section)</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGameForm(false)}
                    className="h-10 px-4 pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingGame}
                    className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-bold disabled:opacity-60"
                  >
                    {savingGame ? 'Saving...' : editingGameId ? 'Update Game' : 'Create GL-DS Game'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {loading && games.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center text-xs text-[var(--pm-text-muted)]">
              Loading GL-DS games...
            </div>
          ) : games.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center space-y-3">
              <div className="font-display text-base font-bold text-[var(--pm-text)]">
                No Dedicated GL-DS Games Added Yet
              </div>
              <p className="text-xs text-[var(--pm-text-muted)] max-w-md mx-auto">
                Add Gali Disawar games (e.g., GALI, DISAWAR, FARIDABAD, GHAZIABAD) with their schedules to manage
                them and publish 2-digit results directly to the GL-DS section.
              </p>
              <button
                type="button"
                onClick={openCreateForm}
                className="h-10 px-5 pm-themed-btn gold-surface-btn text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add First GL-DS Game</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {games.map((g) => {
                const todayRes = g.selectedDateResult;
                return (
                  <div
                    key={g.id}
                    className={`luxury-card rounded-2xl p-4 sm:p-5 space-y-3.5 border ${
                      g.isEnabled ? 'border-[var(--pm-border)]' : 'border-[var(--pm-danger)]/35 opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display text-base font-extrabold text-[var(--pm-accent)] uppercase truncate">
                            {g.name}
                          </h3>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              g.isEnabled
                                ? 'bg-[var(--pm-success)]/15 text-[var(--pm-success)]'
                                : 'bg-[var(--pm-danger-soft)] text-[var(--pm-danger)]'
                            }`}
                          >
                            {g.isEnabled ? 'ENABLED' : 'DISABLED'}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)]">
                            {g.manualStatus}
                          </span>
                          {!(g.hasTimingSet ?? Boolean(g.openTime && g.closeTime)) && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]">
                              TIMING NOT SET
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-[var(--pm-text-muted)] font-mono-num">
                          {g.hasTimingSet ?? Boolean(g.openTime && g.closeTime) ? (
                            <>
                              Open: {formatHHMM12(g.openTime)} · Close: {formatHHMM12(g.closeTime)} · Result:{' '}
                              {formatHHMM12(g.resultTime || g.closeTime)}
                            </>
                          ) : (
                            <span className="font-sans font-semibold text-[var(--pm-accent-bright)]">
                              Timing not set — save both Open and Close times to start
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--pm-text-muted)]">
                          Today ({todayRes.date})
                        </div>
                        {todayRes.status === 'PUBLISHED' && todayRes.resultValue ? (
                          <div className="mt-0.5">
                            <span className="font-mono-num text-xl font-extrabold text-[var(--pm-text)]">
                              {todayRes.resultValue}
                            </span>
                            <div className="text-[10px] font-mono-num text-[var(--pm-text-muted)]">
                              L: {todayRes.resultValue[0]} · R: {todayRes.resultValue[1]}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1 text-xs font-bold text-[var(--pm-accent-bright)]">
                            Loading / Pending
                          </div>
                        )}
                      </div>
                    </div>

                    {todayRes.updatedBy && (
                      <div className="text-[11px] text-[var(--pm-text-muted)] bg-[var(--pm-bg-alt)] rounded-lg px-3 py-1.5">
                        Last updated by <strong className="text-[var(--pm-text)]">{todayRes.updatedBy}</strong> ·{' '}
                        {formatDateTime(todayRes.updatedAt)}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--pm-border)]">
                      <button
                        type="button"
                        onClick={() =>
                          jumpToManageResult(g.id, todayRes.date, todayRes.resultValue)
                        }
                        className="h-9 px-3.5 pm-themed-btn gold-surface-btn text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>{todayRes.status === 'PUBLISHED' ? 'Update Result' : 'Set / Publish Result'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditForm(g)}
                        className="h-9 px-3 pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text)] inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={togglingId === g.id}
                        onClick={() => handleToggleEnabled(g)}
                        className={`h-9 px-3 pm-themed-btn border text-xs font-semibold inline-flex items-center gap-1.5 ${
                          g.isEnabled
                            ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                            : 'bg-[var(--pm-success)]/15 border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{g.isEnabled ? 'Disable' : 'Enable'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RESULT MANAGEMENT & IMMUTABLE AUDIT HISTORY */}
      {subTab === 'RESULTS' && (
        <div className="space-y-6">
          {/* Publish / Update Result Form */}
          <form onSubmit={handlePreviewResult} className="luxury-card rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--pm-text)]">
                Set / Publish / Correct GL-DS Result
              </h2>
              <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
                Set status to <strong>Loading / Pending</strong> or publish the final 2-digit result (e.g.{' '}
                <span className="font-mono-num">41</span> → Left Digit <span className="font-mono-num">4</span>, Right
                Digit <span className="font-mono-num">1</span>, Jodi <span className="font-mono-num">41</span>).
                Confirmation is required before saving.
              </p>
            </div>

            {games.length === 0 ? (
              <div className="rounded-xl bg-[var(--pm-bg-alt)] p-4 text-xs text-[var(--pm-text-muted)]">
                Add at least one GL-DS game first from the <strong>GL-DS Games &amp; Schedule</strong> tab.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                      GL-DS Game *
                    </label>
                    <select
                      required
                      value={resultMarketId}
                      onChange={(e) => setResultMarketId(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl pm-input text-sm"
                    >
                      <option value="">Select GL-DS Game</option>
                      {games.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} {!g.isEnabled ? '(Disabled)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                      Result Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={resultDate || serverDate}
                      onChange={(e) => setResultDate(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl pm-input font-mono-num text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                      Result Status *
                    </label>
                    <select
                      value={resultStatus}
                      onChange={(e) => setResultStatus(e.target.value as 'PENDING' | 'PUBLISHED')}
                      className="w-full h-11 px-3.5 rounded-xl pm-input text-sm"
                    >
                      <option value="PENDING">Loading / Pending</option>
                      <option value="PUBLISHED">Final Result (2-Digit)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                      Final 2-Digit Result {resultStatus === 'PUBLISHED' ? '*' : '(Disabled in Pending)'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      disabled={resultStatus === 'PENDING'}
                      value={resultStatus === 'PENDING' ? '' : cleanResultDigits}
                      onChange={(e) => setResultValue(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      placeholder={resultStatus === 'PENDING' ? 'Loading / Pending' : '00 – 99 (e.g. 41)'}
                      className="w-full h-11 px-3.5 rounded-xl pm-input font-mono-num text-base font-bold tracking-widest disabled:opacity-50"
                    />
                  </div>
                </div>

                {resultStatus === 'PUBLISHED' && cleanResultDigits.length === 2 && (
                  <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] px-4 py-2.5 flex flex-wrap items-center gap-4 text-xs font-bold text-[var(--pm-accent-bright)]">
                    <span>
                      Left Digit: <span className="font-mono-num text-sm">{cleanResultDigits[0]}</span>
                    </span>
                    <span>
                      Right Digit: <span className="font-mono-num text-sm">{cleanResultDigits[1]}</span>
                    </span>
                    <span>
                      Jodi: <span className="font-mono-num text-sm">{cleanResultDigits}</span>
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                      Audit / Correction Note (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={resultNote}
                      onChange={(e) => setResultNote(e.target.value)}
                      placeholder="e.g. Official result declared / Corrected typo from 41 to 42"
                      className="w-full h-11 px-3.5 rounded-xl pm-input text-xs sm:text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={previewLoading}
                    className="h-11 px-6 pm-themed-btn gold-surface-btn text-xs sm:text-sm font-bold shrink-0 disabled:opacity-60"
                  >
                    {previewLoading ? 'Validating...' : 'Review & Confirm Result'}
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Current GL-DS Results Table */}
          <div className="luxury-card rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[var(--pm-text)]">
              GL-DS Results ({results.length})
            </h3>
            {results.length === 0 ? (
              <div className="text-xs text-[var(--pm-text-muted)] py-4">No GL-DS results recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--pm-border)] text-[var(--pm-text-muted)]">
                      <th className="py-2.5 pr-3">Game</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Result</th>
                      <th className="py-2.5 px-3">Updated By</th>
                      <th className="py-2.5 px-3">Updated Time</th>
                      <th className="py-2.5 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]/60">
                    {results.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-3 font-bold text-[var(--pm-text)] whitespace-nowrap">
                          {r.marketName}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[var(--pm-text-secondary)] whitespace-nowrap">
                          {r.resultDate}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              r.status === 'PUBLISHED'
                                ? 'bg-[var(--pm-success)]/15 text-[var(--pm-success)]'
                                : 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                            }`}
                          >
                            {r.status === 'PUBLISHED' ? 'FINAL' : 'LOADING / PENDING'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num font-extrabold text-sm text-[var(--pm-text)] whitespace-nowrap">
                          {r.status === 'PUBLISHED' && r.resultValue ? (
                            <>
                              {r.resultValue}{' '}
                              <span className="text-[11px] font-normal text-[var(--pm-text-muted)]">
                                (L:{r.resultValue[0]} R:{r.resultValue[1]})
                              </span>
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-[var(--pm-accent-bright)]">Loading...</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--pm-text-secondary)] whitespace-nowrap">
                          {r.updatedBy}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--pm-text-muted)] whitespace-nowrap">
                          {formatDateTime(r.updatedAt)}
                        </td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => jumpToManageResult(r.marketId, r.resultDate, r.resultValue)}
                            className="h-8 px-2.5 rounded-lg bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-[11px] font-semibold text-[var(--pm-accent-bright)] hover:border-[var(--pm-border-accent)]"
                          >
                            Update / Correct
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Immutable Audit & Correction History Table */}
          <div className="luxury-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--pm-accent-bright)]" />
              <h3 className="font-display text-base font-bold text-[var(--pm-text)]">
                Result Audit &amp; Correction History ({history.length})
              </h3>
            </div>
            <p className="text-xs text-[var(--pm-text-muted)]">
              Previous result entries are never deleted. Every status change, publication, and correction is permanently
              recorded below.
            </p>
            {history.length === 0 ? (
              <div className="text-xs text-[var(--pm-text-muted)] py-3">No GL-DS audit history recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--pm-border)] text-[var(--pm-text-muted)]">
                      <th className="py-2.5 pr-3">Time</th>
                      <th className="py-2.5 px-3">Game &amp; Date</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Change</th>
                      <th className="py-2.5 px-3">Admin</th>
                      <th className="py-2.5 pl-3">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pm-border)]/60">
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5 pr-3 text-[var(--pm-text-muted)] whitespace-nowrap">
                          {formatDateTime(h.created_at)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-bold text-[var(--pm-text)]">{h.market_name}</span>{' '}
                          <span className="font-mono-num text-[var(--pm-text-muted)]">({h.result_date})</span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              h.action === 'CORRECTION'
                                ? 'bg-amber-500/15 text-amber-400'
                                : h.action === 'PUBLISH'
                                ? 'bg-[var(--pm-success)]/15 text-[var(--pm-success)]'
                                : 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                            }`}
                          >
                            {h.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                          <span className="text-[var(--pm-text-muted)]">
                            {h.previous_result || (h.previous_status === 'PENDING' ? 'Pending' : 'None')}
                          </span>{' '}
                          →{' '}
                          <strong className="text-[var(--pm-text)]">
                            {h.new_result || 'Loading / Pending'}
                          </strong>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--pm-text-secondary)] whitespace-nowrap">
                          {h.admin_name} <span className="text-[var(--pm-text-muted)]">({h.admin_role})</span>
                        </td>
                        <td className="py-2.5 pl-3 text-[var(--pm-text-muted)] max-w-[240px] truncate">
                          {h.note || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal Before Saving Result */}
      {previewData && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !savingResult && setPreviewData(null)}
        >
          <div
            className="w-full max-w-md luxury-card rounded-3xl p-6 space-y-4 border border-[var(--pm-border-accent)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {previewData.action === 'CORRECTION' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-[var(--pm-accent-bright)] shrink-0" />
                )}
                <h3 className="font-display text-base font-bold text-[var(--pm-text)]">
                  {previewData.action === 'CORRECTION'
                    ? 'Confirm GL-DS Result Correction'
                    : previewData.newStatus === 'PUBLISHED'
                    ? 'Confirm GL-DS Final Result'
                    : 'Confirm Loading / Pending Status'}
                </h3>
              </div>
              <button
                type="button"
                disabled={savingResult}
                onClick={() => setPreviewData(null)}
                className="w-8 h-8 rounded-lg bg-[var(--pm-bg-alt)] flex items-center justify-center text-[var(--pm-text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--pm-text-muted)]">GL-DS Game</span>
                <span className="font-bold text-[var(--pm-text)]">{previewData.marketName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--pm-text-muted)]">Date</span>
                <span className="font-mono-num font-bold text-[var(--pm-text)]">{previewData.resultDate}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--pm-text-muted)]">Previous Value</span>
                <span className="font-mono-num text-[var(--pm-text-secondary)]">
                  {previewData.previousResult ||
                    (previewData.previousStatus === 'PENDING' ? 'Loading / Pending' : 'None')}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[var(--pm-border)]">
                <span className="text-[var(--pm-text-muted)]">New Value</span>
                <span className="font-mono-num text-base font-extrabold text-[var(--pm-accent-bright)]">
                  {previewData.newStatus === 'PUBLISHED' && previewData.newResult
                    ? `${previewData.newResult} (L: ${previewData.leftDigit} · R: ${previewData.rightDigit})`
                    : 'Loading / Pending'}
                </span>
              </div>
            </div>

            {previewData.newStatus === 'PUBLISHED' && (
              <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] p-3 text-xs space-y-1">
                <div className="font-bold text-[var(--pm-accent-bright)]">Settlement Preview</div>
                <div className="text-[var(--pm-text-secondary)]">
                  Pending bets to settle: <strong className="font-mono-num">{previewData.affectedBetCount}</strong> ·
                  Winners: <strong className="font-mono-num">{previewData.winningBetCount}</strong> · Auto Wallet
                  Payout:{' '}
                  <strong className="font-mono-num">
                    ₹{previewData.totalPayoutPoints.toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>
            )}

            {previewData.action === 'CORRECTION' && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-300">
                Previous result record will be preserved in the Audit &amp; Correction History along with your Admin ID
                and timestamp.
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={savingResult}
                onClick={() => setPreviewData(null)}
                className="flex-1 h-11 pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)] inline-flex items-center justify-center gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={savingResult}
                onClick={handleConfirmSaveResult}
                className="flex-1 h-11 pm-themed-btn gold-surface-btn text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{savingResult ? 'Saving...' : 'Confirm & Save'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
