import React, { useEffect, useState } from 'react';
import {
  Smartphone,
  Save,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import { adminConfigService } from '../../services/adminConfigService';
import {
  AndroidAppUpdateConfig,
  DEFAULT_RELEASE_APK_URL,
  clearDismissedUpdatePrompt,
  fetchLatestApkReleaseInfo,
} from '../../services/appUpdateService';

interface AppUpdateManagerProps {
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function bumpSemanticVersion(version: string): string {
  const parts = version.trim().split('.').map((p) => Number(p));
  if (parts.length >= 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    const major = parts[0] || 2;
    const minor = (parts[1] || 0) + 1;
    return `${major}.${minor}.0`;
  }
  return '2.1.0';
}

export const AppUpdateManager: React.FC<AppUpdateManagerProps> = ({ addToast }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [latestVersionCode, setLatestVersionCode] = useState(10);
  const [latestVersionName, setLatestVersionName] = useState('2.0.0');
  const [minSupportedVersionCode, setMinSupportedVersionCode] = useState(1);
  const [forceUpdate, setForceUpdate] = useState(false);
  const [apkUrl, setApkUrl] = useState(DEFAULT_RELEASE_APK_URL);
  const [releaseNotes, setReleaseNotes] = useState(
    'YouTube-style offline playback, real in-app APK updater, and performance improvements.'
  );
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(null);
  const [staticBuildInfo, setStaticBuildInfo] = useState<{
    code: number;
    name: string;
  } | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const [siteCfg, resolved] = await Promise.all([
        adminConfigService.load(),
        fetchLatestApkReleaseInfo(),
      ]);

      setStaticBuildInfo({
        code: resolved.latestVersionCode,
        name: resolved.latestVersionName,
      });

      const saved = siteCfg?.androidAppUpdate as Partial<AndroidAppUpdateConfig> | undefined;
      const source = saved && saved.latestVersionCode ? saved : resolved;

      setEnabled(source.enabled !== false);
      setLatestVersionCode(Number(source.latestVersionCode) || resolved.latestVersionCode || 10);
      setLatestVersionName(
        (source.latestVersionName || resolved.latestVersionName || '2.0.0').trim()
      );
      setMinSupportedVersionCode(Number(source.minSupportedVersionCode) || 1);
      setForceUpdate(Boolean(source.forceUpdate));
      setApkUrl((source.apkUrl || siteCfg?.customApkUrl || DEFAULT_RELEASE_APK_URL).trim());
      setReleaseNotes((source.releaseNotes || resolved.releaseNotes || '').trim());
      setLastPublishedAt(saved?.updatedAt || siteCfg?.updatedAt || null);
    } catch {
      addToast('Failed to load Android update configuration.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBumpVersion = () => {
    setLatestVersionCode((prev) => Math.max(1, Number(prev) || 10) + 1);
    setLatestVersionName((prev) => bumpSemanticVersion(prev));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = Math.max(1, Math.round(Number(latestVersionCode) || 1));
    const cleanMin = Math.max(1, Math.round(Number(minSupportedVersionCode) || 1));
    const cleanName = latestVersionName.trim() || `2.${cleanCode}.0`;
    const cleanUrl = apkUrl.trim() || DEFAULT_RELEASE_APK_URL;

    if (!/^https?:\/\//i.test(cleanUrl)) {
      addToast('Please enter a valid HTTPS APK download URL.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const payload: AndroidAppUpdateConfig = {
        enabled,
        latestVersionCode: cleanCode,
        latestVersionName: cleanName,
        minSupportedVersionCode: cleanMin,
        forceUpdate,
        releaseNotes: releaseNotes.trim(),
        apkUrl: cleanUrl,
        updatedAt: nowIso,
      };

      const savedOk = await adminConfigService.save({
        androidAppUpdate: payload,
        customApkUrl: cleanUrl,
      });

      clearDismissedUpdatePrompt();
      setLastPublishedAt(nowIso);

      if (savedOk) {
        addToast(
          `App update v${cleanName} (Build ${cleanCode}) published to all Android users!`,
          'success'
        );
      } else {
        addToast('Saved locally, but Firestore sync failed. Check permissions.', 'error');
      }
    } catch (err: unknown) {
      addToast(
        err instanceof Error ? err.message : 'Failed to publish app update.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const describeImpactForBuild = (userBuildCode: number) => {
    if (!enabled) return 'Prompt Disabled';
    if (latestVersionCode <= userBuildCode) return 'Up to Date';
    if (forceUpdate || userBuildCode < minSupportedVersionCode) {
      return 'Mandatory Update Screen (Blocking)';
    }
    return 'Optional Update Sheet (Dismissible)';
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span>Loading mobile APK update configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Overview Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] flex items-center gap-3.5">
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400 border border-blue-200/70 dark:border-blue-900">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Target Release
            </p>
            <p className="text-lg font-semibold text-slate-900 dark:text-white">
              v{latestVersionName}{' '}
              <span className="text-xs font-medium text-slate-500">
                (Build {latestVersionCode})
              </span>
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] flex items-center gap-3.5">
          <div
            className={`p-2.5 rounded-lg border ${
              forceUpdate
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 border-rose-200/70 dark:border-rose-900'
                : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-900'
            }`}
          >
            {forceUpdate ? (
              <ShieldAlert className="w-5 h-5" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Rollout Mode
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {!enabled
                ? 'Prompts Paused'
                : forceUpdate
                  ? 'Mandatory (Screen Block)'
                  : `Recommended (Min Build ${minSupportedVersionCode})`}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
              CI / Hosted Build
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {staticBuildInfo
                ? `v${staticBuildInfo.name} (Build ${staticBuildInfo.code})`
                : 'v2.0.0 (Build 10)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadConfig()}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            title="Reload from Firestore & release manifest"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Rollout Editor Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#111318] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Android APK In-App Update Rollout
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Users running older APK builds automatically get an on-screen YouTube-style update prompt.
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Enable Update Prompt
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Latest Version Code (Build #)
              </label>
              <button
                type="button"
                onClick={handleBumpVersion}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <ArrowUpRight className="w-3 h-3" />
                Bump +1
              </button>
            </div>
            <input
              type="number"
              min={1}
              required
              value={latestVersionCode}
              onChange={(e) => setLatestVersionCode(Number(e.target.value) || 1)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Old v1.0.0 APK is Build 1. Current Gradle baseline is Build 10+.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Latest Version Name
            </label>
            <input
              type="text"
              required
              placeholder="2.0.0"
              value={latestVersionName}
              onChange={(e) => setLatestVersionName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Displayed as v{latestVersionName || '2.0.0'} on update sheets.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Min Supported Build Code
            </label>
            <input
              type="number"
              min={1}
              required
              value={minSupportedVersionCode}
              onChange={(e) => setMinSupportedVersionCode(Number(e.target.value) || 1)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Any build below this cannot dismiss the update screen.
            </p>
          </div>
        </div>

        {/* Force Update Checkbox Box */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 flex items-start gap-3">
          <input
            id="force-update-toggle"
            type="checkbox"
            checked={forceUpdate}
            onChange={(e) => setForceUpdate(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
          />
          <label htmlFor="force-update-toggle" className="cursor-pointer space-y-0.5">
            <span className="block text-xs font-semibold text-slate-900 dark:text-white">
              Require Mandatory Update for all older APKs (Screen Block)
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              When checked, users with build &lt; {latestVersionCode} must tap Update before continuing.
              Leave unchecked to show a YouTube-style dismissible update sheet instead.
            </span>
          </label>
        </div>

        {/* APK URL */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Direct Release APK Download URL (HTTPS)
            </label>
            <a
              href={apkUrl || DEFAULT_RELEASE_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Test Link</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <input
            type="url"
            required
            value={apkUrl}
            onChange={(e) => setApkUrl(e.target.value)}
            placeholder={DEFAULT_RELEASE_APK_URL}
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>

        {/* Release Notes */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Release Notes ("What&apos;s new")
          </label>
          <textarea
            rows={3}
            value={releaseNotes}
            onChange={(e) => setReleaseNotes(e.target.value)}
            placeholder="Describe bug fixes, new features, or required improvements..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>

        {/* Live Behavior Preview */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Live User Behavior Preview
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900">
              <span className="text-slate-600 dark:text-slate-400">Legacy v1.0.0 (Build 1):</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {describeImpactForBuild(1)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900">
              <span className="text-slate-600 dark:text-slate-400">Current v2.0.0 (Build 10):</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {describeImpactForBuild(10)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>
              {lastPublishedAt
                ? `Last saved: ${new Date(lastPublishedAt).toLocaleString()}`
                : 'Synced with Firestore adminSettings/site'}
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Publish App Update</span>
          </button>
        </div>
      </form>
    </div>
  );
};
