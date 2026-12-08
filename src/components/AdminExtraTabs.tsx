import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CreditCard,
  Film,
  Globe2,
  Sparkles,
  Trash2
} from 'lucide-react';
import { adminService } from '../services/adminService';
import { VideoAdsConfig, WithdrawalRequest } from '../types';

interface ExtraTabsProps {
  activeSection: string;
  users: any[];
  withdrawalRequests?: WithdrawalRequest[];
  onApproveWithdrawal?: (req: WithdrawalRequest) => void;
  onRejectWithdrawal?: (req: WithdrawalRequest) => void;
  onDeleteWithdrawal?: (req: WithdrawalRequest) => void;
  onNavigateSection?: (section: any) => void;
  addToast: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminExtraTabs: React.FC<ExtraTabsProps> = ({
  activeSection,
  users,
  withdrawalRequests = [],
  onApproveWithdrawal,
  onRejectWithdrawal,
  onDeleteWithdrawal,
  onNavigateSection,
  addToast
}) => {
  const [payPerView, setPayPerView] = useState('0.50');
  const [goproPrice, setGoProPrice] = useState('199.00');
  const [payoutUpiVpa, setPayoutUpiVpa] = useState('finance@socialindia.upi');
  const [isSavingMonetization, setIsSavingMonetization] = useState(false);
  const [videoAdsConfig, setVideoAdsConfig] = useState<VideoAdsConfig>(() =>
    adminService.getDefaultVideoAdsConfig()
  );
  const [isSavingVideoAds, setIsSavingVideoAds] = useState(false);
  const [withdrawalFilter, setWithdrawalFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all');

  useEffect(() => {
    adminService.getMonetizationConfig().then(config => {
      if (config) {
        setPayPerView(config.payPerView);
        setGoProPrice(config.goproPrice);
        setPayoutUpiVpa(config.payoutUpiVpa);
      }
    }).catch(() => {});

    adminService.getVideoAdsConfig().then(config => {
      if (config) {
        setVideoAdsConfig(config);
      }
    }).catch(() => {});
  }, []);

  if (activeSection !== 'payments_ads') return null;

  const filteredWithdrawals = withdrawalRequests.filter(request =>
    withdrawalFilter === 'all' || request.status === withdrawalFilter
  );

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Registered users</p>
          <p className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{users.length.toLocaleString()}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Database profiles</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Creator balances</p>
          <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-emerald-600 dark:text-emerald-400">
            ₹{users.reduce((total, user) => total + (Number(user.mainBalance ?? user.walletBalance) || 0), 0).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Across creator accounts</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending payouts</p>
          <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-amber-600 dark:text-amber-400">
            ₹{withdrawalRequests.filter(request => request.status === 'pending').reduce((total, request) => total + (request.amount || 0), 0).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {withdrawalRequests.filter(request => request.status === 'pending').length} request(s) awaiting review
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Settled payouts</p>
          <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-emerald-600 dark:text-emerald-400">
            ₹{withdrawalRequests.filter(request => request.status === 'completed').reduce((total, request) => total + (request.amount || 0), 0).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {withdrawalRequests.filter(request => request.status === 'completed').length} completed
          </p>
        </div>
      </section>

      <section className="space-y-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-5 sm:p-6">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <CreditCard className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
            Monetization configuration
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Stored in Firestore and used across platform monetization.</p>
        </div>

        <form
          onSubmit={async event => {
            event.preventDefault();
            setIsSavingMonetization(true);
            try {
              await adminService.saveMonetizationConfig({
                payPerView: payPerView.trim() || '0.50',
                goproPrice: goproPrice.trim() || '199.00',
                payoutUpiVpa: payoutUpiVpa.trim() || 'finance@socialindia.upi'
              });
              addToast('Platform monetization rates saved to database!', 'success');
            } catch (error: any) {
              addToast(`Failed to save settings: ${error.message}`, 'error');
            } finally {
              setIsSavingMonetization(false);
            }
          }}
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
            <span>Ad cost per view (₹ INR)</span>
            <input
              type="text"
              value={payPerView}
              onChange={event => setPayPerView(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </label>
          <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
            <span>GoPro upgrade (₹ INR)</span>
            <input
              type="text"
              value={goproPrice}
              onChange={event => setGoProPrice(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </label>
          <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
            <span>UPI merchant settlement VPA</span>
            <input
              type="text"
              value={payoutUpiVpa}
              onChange={event => setPayoutUpiVpa(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </label>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={isSavingMonetization}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              {isSavingMonetization ? 'Saving…' : 'Save monetization settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Platform-Wide YouTube-Style Video Ads & External Ad Network Integration */}
      <section className="space-y-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Film className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" />
              Platform Video Ads &amp; External Ad Networks
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Run skippable Pre-Roll / Mid-Roll ads via VAST XML tags, Google AdSense display units, or direct sponsor videos across SocialIndia.
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-extrabold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer">
            <input
              type="checkbox"
              checked={videoAdsConfig.enabled}
              onChange={(e) => setVideoAdsConfig(prev => ({ ...prev, enabled: e.target.checked }))}
              className="h-4 w-4 accent-blue-600 rounded"
            />
            <span>{videoAdsConfig.enabled ? 'Video Ads Enabled' : 'Video Ads Paused'}</span>
          </label>
        </div>

        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setIsSavingVideoAds(true);
            try {
              await adminService.saveVideoAdsConfig(videoAdsConfig);
              addToast('Video Ads & Ad Network configuration saved!', 'success');
            } catch (error: any) {
              addToast(`Failed to save video ads config: ${error.message}`, 'error');
            } finally {
              setIsSavingVideoAds(false);
            }
          }}
          className="space-y-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer">
              <span>Pre-Roll Ads (Start of video)</span>
              <input
                type="checkbox"
                checked={videoAdsConfig.preRollEnabled}
                onChange={(e) => setVideoAdsConfig(prev => ({ ...prev, preRollEnabled: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer">
              <span>Mid-Roll Ads (Long videos)</span>
              <input
                type="checkbox"
                checked={videoAdsConfig.midRollEnabled}
                onChange={(e) => setVideoAdsConfig(prev => ({ ...prev, midRollEnabled: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer">
              <span>Ad-Free for GoPro Members</span>
              <input
                type="checkbox"
                checked={videoAdsConfig.skipForGoPro}
                onChange={(e) => setVideoAdsConfig(prev => ({ ...prev, skipForGoPro: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>Ad Priority Mode</span>
              <select
                value={videoAdsConfig.adNetworkMode}
                onChange={(e) =>
                  setVideoAdsConfig(prev => ({
                    ...prev,
                    adNetworkMode: e.target.value as VideoAdsConfig['adNetworkMode'],
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="vast_first">VAST Tag First → Sponsor Campaigns</option>
                <option value="campaigns_only">Sponsor Campaigns Only</option>
                <option value="adsense_display">Google AdSense Display + Campaigns</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
              <span>Skip Ad After (Seconds)</span>
              <input
                type="number"
                min={3}
                max={30}
                value={videoAdsConfig.skipAfterSeconds}
                onChange={(e) =>
                  setVideoAdsConfig(prev => ({
                    ...prev,
                    skipAfterSeconds: Math.max(3, Math.min(30, Number(e.target.value) || 5)),
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
              <span>Mid-Roll Interval (Minutes)</span>
              <input
                type="number"
                min={2}
                max={60}
                value={Math.round((videoAdsConfig.midRollIntervalSeconds || 420) / 60)}
                onChange={(e) =>
                  setVideoAdsConfig(prev => ({
                    ...prev,
                    midRollIntervalSeconds: Math.max(120, (Number(e.target.value) || 7) * 60),
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
              <span>Creator Revenue Share (%)</span>
              <input
                type="number"
                min={0}
                max={90}
                value={videoAdsConfig.creatorSharePercent}
                onChange={(e) =>
                  setVideoAdsConfig(prev => ({
                    ...prev,
                    creatorSharePercent: Math.max(0, Math.min(90, Number(e.target.value) || 55)),
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300 md:col-span-3">
              <span className="flex items-center gap-1.5">
                <Globe2 className="h-4 w-4 text-blue-500" />
                External VAST 2.0 / 3.0 Video Ad Tag URL (Google Ad Manager / Adsterra / VDO.ai)
              </span>
              <input
                type="url"
                placeholder="https://pubads.g.doubleclick.net/gampad/ads?..."
                value={videoAdsConfig.vastTagUrl || ''}
                onChange={(e) => setVideoAdsConfig(prev => ({ ...prev, vastTagUrl: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
              <span>Google AdSense Publisher ID</span>
              <input
                type="text"
                placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                value={videoAdsConfig.adsensePublisherId || ''}
                onChange={(e) =>
                  setVideoAdsConfig(prev => ({ ...prev, adsensePublisherId: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300 md:col-span-2">
              <span>Google AdSense Watch Sidebar Slot ID</span>
              <input
                type="text"
                placeholder="1234567890"
                value={videoAdsConfig.adsenseBannerSlotId || ''}
                onChange={(e) =>
                  setVideoAdsConfig(prev => ({ ...prev, adsenseBannerSlotId: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="flex items-center gap-1.5 text-sm font-black text-slate-900 dark:text-white">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  Direct Platform Sponsor / House Pre-Roll Ad (Fallback)
                </h4>
                <p className="text-xs text-slate-500">
                  Plays before videos when no VAST tag or paid sponsor campaign matches.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(videoAdsConfig.platformFallbackSponsor?.enabled)}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...(prev.platformFallbackSponsor || {
                          enabled: false,
                          sponsorName: 'SocialIndia Brand Studio',
                          headline: 'Promote your business across India on SocialIndia',
                          description: '',
                          ctaText: 'Advertise Now',
                          ctaUrl: '#/advertising',
                          mediaUrl: '',
                          mediaType: 'video',
                        }),
                        enabled: e.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Enable House Sponsor Ad</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Sponsor Name</span>
                <input
                  type="text"
                  value={videoAdsConfig.platformFallbackSponsor?.sponsorName || ''}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...prev.platformFallbackSponsor!,
                        sponsorName: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300 md:col-span-2">
                <span>Ad Headline</span>
                <input
                  type="text"
                  value={videoAdsConfig.platformFallbackSponsor?.headline || ''}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...prev.platformFallbackSponsor!,
                        headline: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Media Type</span>
                <select
                  value={videoAdsConfig.platformFallbackSponsor?.mediaType || 'video'}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...prev.platformFallbackSponsor!,
                        mediaType: e.target.value as 'video' | 'image',
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="video">MP4 Video URL</option>
                  <option value="image">Banner Image URL</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300 md:col-span-2">
                <span>Sponsor Ad Media URL (MP4 / JPG / PNG)</span>
                <input
                  type="url"
                  placeholder="https://res.cloudinary.com/.../ad.mp4"
                  value={videoAdsConfig.platformFallbackSponsor?.mediaUrl || ''}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...prev.platformFallbackSponsor!,
                        mediaUrl: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>CTA Button Label</span>
                <input
                  type="text"
                  value={videoAdsConfig.platformFallbackSponsor?.ctaText || ''}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...prev.platformFallbackSponsor!,
                        ctaText: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300 md:col-span-2">
                <span>CTA Destination URL</span>
                <input
                  type="text"
                  placeholder="https://... or #/advertising"
                  value={videoAdsConfig.platformFallbackSponsor?.ctaUrl || ''}
                  onChange={(e) =>
                    setVideoAdsConfig(prev => ({
                      ...prev,
                      platformFallbackSponsor: {
                        ...prev.platformFallbackSponsor!,
                        ctaUrl: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-blue-200/70 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
            <strong>Monetization Note:</strong> Uploaded direct MP4/Cloudinary videos support full custom Pre-Roll, Mid-Roll, and VAST XML ads. Embedded external YouTube links display YouTube&apos;s own player policies, while AdSense display slots earn alongside Watch pages when approved on your domain.
          </div>

          <div>
            <button
              type="submit"
              disabled={isSavingVideoAds}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              {isSavingVideoAds ? 'Saving Video Ads Config…' : 'Save Video Ads Settings'}
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111318] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Creator payout requests</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Review live creator requests and their settlement status.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              {(['all', 'pending', 'completed', 'rejected'] as const).map(status => (
                <button
                  type="button"
                  key={status}
                  onClick={() => setWithdrawalFilter(status)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize cursor-pointer transition-colors ${
                    withdrawalFilter === status
                      ? 'bg-white text-slate-900 dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            {onNavigateSection && (
              <button
                type="button"
                onClick={() => onNavigateSection('withdrawals')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 cursor-pointer"
              >
                Full queue <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredWithdrawals.length === 0 ? (
            <p className="py-10 text-center text-xs font-medium text-slate-500">No payout requests in this status.</p>
          ) : filteredWithdrawals.map(request => (
            <div key={request.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {request.displayName} <span className="font-normal text-slate-500">(@{request.username})</span>
                  </p>
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${
                    request.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : request.status === 'rejected'
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                  }`}>
                    {request.status === 'completed' ? 'Paid' : request.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  UPI: <strong className="select-all font-mono text-slate-700 dark:text-slate-300">{request.upiId}</strong>
                  {' · '}{new Date(request.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  ₹{request.amount.toFixed(2)}
                </span>
                {request.status === 'pending' && onApproveWithdrawal && (
                  <button
                    type="button"
                    onClick={() => onApproveWithdrawal(request)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                )}
                {request.status === 'pending' && onRejectWithdrawal && (
                  <button
                    type="button"
                    onClick={() => onRejectWithdrawal(request)}
                    className="h-8 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                  >
                    Reject
                  </button>
                )}
                {onDeleteWithdrawal && (
                  <button
                    type="button"
                    onClick={() => onDeleteWithdrawal(request)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 cursor-pointer"
                    title="Delete payout request"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
