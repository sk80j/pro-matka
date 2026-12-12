import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BarChart3,
  Calendar,
  Clock,
  RefreshCw,
  Search,
  X,
  Filter,
  Star,
  Moon,
  LayoutGrid,
} from 'lucide-react';
import { apiRequest, type ResultHistoryRecord } from '../lib/api';

interface HistoryMarketOption {
  id: number;
  name: string;
  name_hi: string | null;
  category: 'MAIN' | 'STARLINE' | 'GALI_DISAWAR';
}

interface ResultHistoryViewProps {
  lang: string;
  initialMarketId?: number | null;
  onClearInitialMarket?: () => void;
}

function formatDateHeading(dateStr: string, lang: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

function formatPublishedTime(isoOrSql: string | null | undefined): string {
  if (!isoOrSql) return '';
  try {
    const normalized = isoOrSql.includes('T') ? isoOrSql : `${isoOrSql.replace(' ', 'T')}Z`;
    const dt = new Date(normalized);
    if (Number.isNaN(dt.getTime())) return isoOrSql;
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(dt);
  } catch {
    return isoOrSql;
  }
}

export function ResultHistoryView({
  lang,
  initialMarketId = null,
  onClearInitialMarket,
}: ResultHistoryViewProps) {
  const isHi = lang === 'hi';
  const [category, setCategory] = useState<'ALL' | 'MAIN' | 'STARLINE' | 'GALI_DISAWAR'>('ALL');
  const [selectedMarketId, setSelectedMarketId] = useState<string>(
    initialMarketId ? String(initialMarketId) : ''
  );
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [records, setRecords] = useState<ResultHistoryRecord[]>([]);
  const [marketOptions, setMarketOptions] = useState<HistoryMarketOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialMarketId) {
      setSelectedMarketId(String(initialMarketId));
      setCategory('ALL');
    }
  }, [initialMarketId]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedMarketId) params.set('marketId', selectedMarketId);
      if (category !== 'ALL') params.set('category', category);
      if (selectedDate) params.set('date', selectedDate);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      params.set('limit', '200');

      const data = await apiRequest<{
        history: ResultHistoryRecord[];
        markets: HistoryMarketOption[];
      }>(`/api/results/history?${params.toString()}`);

      setRecords(data.history || []);
      setMarketOptions(data.markets || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load result history.');
    } finally {
      setLoading(false);
    }
  }, [selectedMarketId, category, selectedDate, searchQuery]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filteredMarketDropdown = useMemo(() => {
    if (category === 'ALL') return marketOptions;
    return marketOptions.filter((m) => m.category === category);
  }, [marketOptions, category]);

  const hasActiveFilters = Boolean(
    selectedMarketId || selectedDate || category !== 'ALL' || searchQuery.trim()
  );

  const resetFilters = () => {
    setCategory('ALL');
    setSelectedMarketId('');
    setSelectedDate('');
    setSearchQuery('');
    onClearInitialMarket?.();
  };

  const categoryLabel = (cat: ResultHistoryRecord['market_category']) => {
    if (cat === 'STARLINE') return isHi ? 'स्टारलाइन' : 'Starline';
    if (cat === 'GALI_DISAWAR') return isHi ? 'गली दिसावर' : 'Gali Disawar';
    return isHi ? 'मेन मार्केट' : 'Main Market';
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <section className="pm-quick-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-[var(--pm-text)] leading-normal truncate">
              {isHi ? 'रिज़ल्ट इतिहास व मार्केट चार्ट' : 'Result History & Market Chart'}
            </h1>
            <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">
              {isHi
                ? 'किसी भी तारीख और मार्केट के सभी आधिकारिक घोषित परिणामों का स्थायी रिकॉर्ड।'
                : 'Permanent date-wise archive of every official published market result.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadHistory()}
          className="pm-glass-icon-btn min-h-[44px] px-3.5 text-xs font-semibold text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isHi ? 'रिफ्रेश' : 'Refresh'}</span>
        </button>
      </section>

      {/* Filters Card */}
      <section className="pm-quick-card p-4 space-y-3">
        {/* Category Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'ALL', label: isHi ? 'सभी' : 'All Markets', icon: Filter },
              { id: 'MAIN', label: isHi ? 'मेन मार्केट' : 'Main', icon: LayoutGrid },
              { id: 'STARLINE', label: isHi ? 'स्टारलाइन' : 'Starline', icon: Star },
              { id: 'GALI_DISAWAR', label: isHi ? 'गली दिसावर' : 'Gali Disawar', icon: Moon },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategory(tab.id);
                  if (tab.id !== 'ALL' && selectedMarketId) {
                    const match = marketOptions.find((m) => String(m.id) === selectedMarketId);
                    if (match && match.category !== tab.id) {
                      setSelectedMarketId('');
                      onClearInitialMarket?.();
                    }
                  }
                }}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-all ${
                  active
                    ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                    : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Market, Date, and Search Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            aria-label="Filter by market"
            value={selectedMarketId}
            onChange={(e) => {
              setSelectedMarketId(e.target.value);
              if (!e.target.value) onClearInitialMarket?.();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-[var(--pm-input)] border border-[var(--pm-border)] text-xs sm:text-sm font-medium text-[var(--pm-text)]"
          >
            <option value="">{isHi ? 'सभी मार्केट चुनें' : 'All Markets'}</option>
            {filteredMarketDropdown.map((m) => (
              <option key={m.id} value={m.id}>
                {isHi && m.name_hi ? m.name_hi : m.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Calendar className="pointer-events-none w-4 h-4 text-[var(--pm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="date"
              aria-label="Filter by date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[var(--pm-input)] border border-[var(--pm-border)] text-xs sm:text-sm font-mono-num text-[var(--pm-text)]"
            />
          </div>

          <div className="relative">
            <Search className="pointer-events-none w-4 h-4 text-[var(--pm-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isHi ? 'मार्केट या नंबर खोजें...' : 'Search market or result...'}
              className="w-full min-h-[44px] pl-9 pr-9 rounded-xl bg-[var(--pm-input)] border border-[var(--pm-border)] text-xs sm:text-sm text-[var(--pm-text)] placeholder:text-[var(--pm-text-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="w-9 h-9 flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <span className="text-[var(--pm-text-muted)] font-mono-num">
              {isHi ? `${records.length} परिणाम मिले` : `${records.length} record(s) found`}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[var(--pm-accent-bright)] font-semibold hover:underline inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isHi ? 'फ़िल्टर साफ़ करें' : 'Clear Filters'}</span>
            </button>
          </div>
        )}
      </section>

      {/* Error State */}
      {error && (
        <div className="pm-quick-card p-4 border-[var(--pm-danger)]/40 bg-[var(--pm-danger-soft)] text-xs text-[var(--pm-danger)] font-medium">
          {error}
        </div>
      )}

      {/* Results Archive List */}
      <section className="pm-markets-sheet -mx-3.5 sm:-mx-6 lg:mx-0 px-3.5 sm:px-6 pt-4 pb-6 lg:rounded-3xl space-y-3">
        {loading && records.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-24 rounded-2xl bg-[var(--pm-surface)]/60 border border-[var(--pm-border)] animate-pulse"
              />
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="pm-market-card pm-glass-market-card py-10 px-5 text-center space-y-2">
            <BarChart3 className="w-8 h-8 text-[var(--pm-text-muted)] mx-auto opacity-60" />
            <div className="font-display text-base font-bold text-[var(--pm-text)]">
              {isHi ? 'कोई रिज़ल्ट रिकॉर्ड नहीं मिला' : 'No Result History Found'}
            </div>
            <p className="text-xs text-[var(--pm-text-muted)] max-w-sm mx-auto">
              {isHi
                ? 'चुने गए फ़िल्टर के लिए कोई घोषित परिणाम उपलब्ध नहीं है। अन्य तारीख या मार्केट चुनकर देखें।'
                : 'No published results match your current filter. Try choosing another date or clearing filters.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {records.map((rec) => {
              const isGali = rec.market_category === 'GALI_DISAWAR';
              const isStarline = rec.market_category === 'STARLINE';
              const displayName = isHi && rec.market_name_hi ? rec.market_name_hi : rec.market_name;

              return (
                <article
                  key={`${rec.market_id}-${rec.market_date}-${rec.id}`}
                  className="pm-market-card pm-glass-market-card p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display text-sm sm:text-base font-extrabold text-[var(--pm-accent-bright)] uppercase tracking-wide truncate">
                          {displayName}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-[var(--pm-text-secondary)]">
                          {categoryLabel(rec.market_category)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--pm-text)]">
                        <Calendar className="w-3.5 h-3.5 text-[var(--pm-accent)] shrink-0" />
                        <span className="font-mono-num tabular-nums">{rec.market_date}</span>
                        <span className="text-[var(--pm-text-muted)]">·</span>
                        <span className="text-[var(--pm-text-secondary)] truncate">
                          {formatDateHeading(rec.market_date, lang)}
                        </span>
                      </div>
                    </div>

                    {/* 3D Numeric Result Display */}
                    <div className="pm-result-strip shrink-0">
                      {isGali ? (
                        <span className="pm-result-tile !px-3.5" data-slot="jodi" data-state="declared">
                          {rec.jodi || rec.full_result}
                        </span>
                      ) : isStarline ? (
                        <>
                          <span className="pm-result-tile" data-state={rec.open_pana ? 'declared' : 'pending'}>
                            {rec.open_pana || '***'}
                          </span>
                          <span className="pm-result-sep" aria-hidden="true">–</span>
                          <span className="pm-result-tile" data-slot="jodi" data-state={rec.open_digit ? 'declared' : 'pending'}>
                            {rec.open_digit || '*'}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="pm-result-tile" data-state={rec.open_pana ? 'declared' : 'pending'}>
                            {rec.open_pana || '***'}
                          </span>
                          <span className="pm-result-sep" aria-hidden="true">–</span>
                          <span className="pm-result-tile" data-slot="jodi" data-state={rec.jodi ? 'declared' : 'pending'}>
                            {rec.jodi || (rec.open_digit ? `${rec.open_digit}*` : '**')}
                          </span>
                          <span className="pm-result-sep" aria-hidden="true">–</span>
                          <span className="pm-result-tile" data-state={rec.close_pana ? 'declared' : 'pending'}>
                            {rec.close_pana || '***'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="pm-card-glass-footer flex items-center justify-between gap-2 text-[11px] text-[var(--pm-text-muted)]">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Clock className="w-3 h-3 text-[var(--pm-accent)] shrink-0" />
                      <span className="font-mono-num tabular-nums truncate">
                        {formatPublishedTime(rec.published_at)}
                      </span>
                    </span>
                    <span className="truncate text-right font-medium text-[var(--pm-text-secondary)]">
                      {rec.source_actor}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
