import { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RotateCcw,
  Image as ImageIcon,
  Check,
  Smartphone,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { DEFAULT_APPEARANCE, type PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { ASSET_URLS } from './BrandImage';
import { AdminMobilePreviewDrawer } from './AdminMobilePreviewDrawer';

interface AdminLogoResponse {
  appearance: PublicAppearanceConfig & {
    updatedBy?: string;
    updatedByAdminId?: number | null;
  };
  logoUrl: string | null;
  isCustomLogo: boolean;
  updatedAt: string | null;
  updatedBy?: string;
}

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5 MB

export function AdminLogoSection({
  appearance,
  onSavedAppearance,
}: {
  appearance?: PublicAppearanceConfig | null;
  onSavedAppearance: (saved: PublicAppearanceConfig) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [currentLogoUrl, setCurrentLogoUrl] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);

  const [pendingDataUrl, setPendingDataUrl] = useState<string | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string | null>(null);
  const [syncAllIcons, setSyncAllIcons] = useState(true);
  const [previewDrawerOpen, setPreviewDrawerOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadLogo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminLogoResponse>('/api/admin/logo', { auth: 'admin' });
      setCurrentLogoUrl(res.logoUrl || null);
      setUpdatedAt(res.updatedAt || null);
      setUpdatedBy(res.updatedBy || null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load current app logo.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogo();
  }, [loadLogo]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setFeedback({
        type: 'err',
        text: 'Invalid file type. Only PNG, JPEG, or WebP images are allowed. Existing logo was preserved.',
      });
      e.target.value = '';
      return;
    }

    if (file.size <= 0 || file.size > MAX_LOGO_BYTES) {
      setFeedback({
        type: 'err',
        text: 'Logo file must be smaller than 5 MB. Existing logo was preserved.',
      });
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingDataUrl(reader.result);
        setPendingFileName(file.name);
      }
    };
    reader.onerror = () => {
      setFeedback({
        type: 'err',
        text: 'Could not read the selected image file. Existing logo was preserved.',
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveLogo = async () => {
    if (!pendingDataUrl) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        appearance: PublicAppearanceConfig & { updatedBy?: string };
      }>('/api/admin/logo', {
        method: 'PUT',
        auth: 'admin',
        body: {
          dataUrl: pendingDataUrl,
          syncAllIcons,
        },
      });
      setCurrentLogoUrl(res.appearance.assets.inAppLogo);
      setUpdatedAt(res.appearance.updatedAt || null);
      setUpdatedBy(res.appearance.updatedBy || null);
      setPendingDataUrl(null);
      setPendingFileName(null);
      onSavedAppearance(res.appearance);
      setFeedback({
        type: 'ok',
        text: 'App logo saved permanently and synced live across all user devices.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `${err.message} Previous logo remains active.`
            : 'Logo upload failed. Previous logo remains active.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRevertDefault = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        appearance: PublicAppearanceConfig & { updatedBy?: string };
      }>('/api/admin/logo', {
        method: 'PUT',
        auth: 'admin',
        body: { revertToDefault: true },
      });
      setCurrentLogoUrl(res.appearance.assets.inAppLogo);
      setUpdatedAt(res.appearance.updatedAt || null);
      setUpdatedBy(res.appearance.updatedBy || null);
      setPendingDataUrl(null);
      setPendingFileName(null);
      onSavedAppearance(res.appearance);
      setFeedback({
        type: 'ok',
        text: 'Reverted to default PRO MATKA logo and synced live across all user devices.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not revert logo.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="luxury-card p-8 text-center text-sm text-[var(--pm-text-muted)]">
        Loading app logo configuration...
      </div>
    );
  }

  const previewUrl = pendingDataUrl || currentLogoUrl || ASSET_URLS.logo;
  const isShowingCustom = Boolean(pendingDataUrl || currentLogoUrl);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[var(--pm-text)]">App Logo Management</h1>
          <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-0.5">
            Upload a new logo to update it permanently on the server and sync it live across all users&apos; devices.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setPreviewDrawerOpen(true)}
            className="h-10 px-4 rounded-lg border border-[var(--pm-border-accent)] bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
          >
            <Smartphone className="w-4 h-4" />
            <span>Live Mobile Preview</span>
          </button>
          {updatedAt && (
            <div className="text-right text-xs text-[var(--pm-text-muted)] font-mono-num">
              <div>Last updated by {updatedBy || 'Admin'}</div>
              <div>{new Date(updatedAt).toLocaleString()}</div>
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-3 text-xs sm:text-sm border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[var(--pm-success-soft)] border-emerald-200 text-[var(--pm-success)]'
              : 'bg-[var(--pm-danger-soft)] border-red-200 text-[var(--pm-danger)]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="luxury-card p-5 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Preview Column */}
          <div className="md:col-span-5 flex flex-col items-center justify-center rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-6 space-y-3">
            <div className="w-32 h-32 rounded-xl overflow-hidden bg-white border border-[var(--pm-border)] shadow-xs flex items-center justify-center">
              <img
                src={previewUrl}
                alt="PRO MATKA Logo Preview"
                referrerPolicy="no-referrer"
                className={`w-full h-full ${isShowingCustom ? 'object-contain p-2' : 'object-cover'}`}
              />
            </div>
            <div className="text-center">
              <div className="text-xs font-semibold text-[var(--pm-text)]">
                {pendingDataUrl
                  ? 'New Logo Preview (Unsaved)'
                  : currentLogoUrl
                  ? 'Active Custom Logo'
                  : 'Default PRO MATKA Logo'}
              </div>
              {pendingFileName && (
                <div className="text-[11px] text-[var(--pm-text-muted)] mt-0.5 truncate max-w-[220px]">
                  {pendingFileName}
                </div>
              )}
            </div>
          </div>

          {/* Controls Column */}
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--pm-text)]">
                <ImageIcon className="w-4 h-4 text-[var(--pm-accent)]" />
                <span>Upload New App Logo</span>
              </div>
              <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">
                Accepted formats: <strong>PNG, JPEG, WebP</strong> · Maximum size: <strong>5 MB</strong> · Recommended: square 512 × 512 px. If an upload fails validation, your active logo remains unchanged.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[var(--pm-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncAllIcons}
                onChange={(e) => setSyncAllIcons(e.target.checked)}
                className="mt-0.5 rounded border-gray-300"
              />
              <span>
                Also update browser favicon, installed app icon, and launch splash logo with this image (recommended).
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <label className="h-10 px-4 rounded-lg border border-[var(--pm-border-accent)] bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-90 transition-opacity">
                <Upload className="w-4 h-4" />
                <span>{pendingDataUrl ? 'Choose Another File' : currentLogoUrl ? 'Choose New Logo' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {pendingDataUrl && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveLogo}
                    className="h-10 px-4 rounded-lg gold-surface-btn text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>{saving ? 'Saving & Syncing...' : 'Save & Sync Logo Live'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setPendingDataUrl(null);
                      setPendingFileName(null);
                      setFeedback(null);
                    }}
                    className="h-10 px-3.5 rounded-lg bg-white border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)] hover:bg-[var(--pm-bg-alt)] inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </>
              )}

              {currentLogoUrl && !pendingDataUrl && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRevertDefault}
                  className="h-10 px-3.5 rounded-lg bg-[var(--pm-danger-soft)] border border-red-200 text-[var(--pm-danger)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Revert to Default</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      <AdminMobilePreviewDrawer
        open={previewDrawerOpen}
        onClose={() => setPreviewDrawerOpen(false)}
        themeId={appearance?.themeId || DEFAULT_APPEARANCE.themeId}
        headingFontId={appearance?.headingFontId || DEFAULT_APPEARANCE.headingFontId}
        bodyFontId={appearance?.bodyFontId || DEFAULT_APPEARANCE.bodyFontId}
        fontScale={appearance?.fontScale || DEFAULT_APPEARANCE.fontScale}
        logoUrl={previewUrl}
        isCustomLogo={isShowingCustom}
        draftLabel={pendingDataUrl ? 'Unsaved Logo' : 'Active Logo'}
      />
    </div>
  );
}
