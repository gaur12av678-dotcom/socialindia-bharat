import React, { useEffect, useState, useCallback } from 'react';
import {
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Film,
  Heart,
  Loader2,
  MessageSquare,
  PlayCircle,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  DAILY_MISSIONS_UPDATED_EVENT,
  DailyMissionId,
  DailyMissionSnapshot,
  POINTS_MIN_CONVERSION,
  dailyMissionService,
  getHoursUntilDailyReset,
} from '../../services/dailyMissionService';

interface DailyMissionsPanelProps {
  uid?: string | null;
  points: number;
  isHindi: boolean;
  convertPointsInput: number;
  setConvertPointsInput: (val: number) => void;
  isConverting: boolean;
  pointsConvertMsg: string;
  onConvertPoints: () => void;
  onOpenWallet: () => void;
  onNavigate: (route: 'home' | 'clips' | 'upload') => void;
  onPointsUpdated: (newPoints: number) => void;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const MISSION_ICONS: Record<DailyMissionId, React.ComponentType<{ className?: string }>> = {
  check_in: CalendarCheck,
  watch_videos: PlayCircle,
  like_videos: Heart,
  watch_clips: Film,
  comment_videos: MessageSquare,
  publish_video: Upload,
};

export const DailyMissionsPanel: React.FC<DailyMissionsPanelProps> = ({
  uid,
  points,
  isHindi,
  convertPointsInput,
  setConvertPointsInput,
  isConverting,
  pointsConvertMsg,
  onConvertPoints,
  onOpenWallet,
  onNavigate,
  onPointsUpdated,
  onToast,
}) => {
  const [snapshot, setSnapshot] = useState<DailyMissionSnapshot>(() =>
    dailyMissionService.getSnapshot(uid)
  );
  const [claimingId, setClaimingId] = useState<DailyMissionId | null>(null);
  const [resetClock, setResetClock] = useState(() => getHoursUntilDailyReset());

  const refreshLocalSnapshot = useCallback(() => {
    setSnapshot(dailyMissionService.getSnapshot(uid));
  }, [uid]);

  useEffect(() => {
    refreshLocalSnapshot();
    if (!uid) return;
    let active = true;
    dailyMissionService
      .syncFromServer(uid)
      .then((fresh) => {
        if (active) setSnapshot(fresh);
      })
      .catch(() => {});

    const handleUpdated = (e: Event) => {
      const targetUid = (e as CustomEvent<{ uid?: string }>).detail?.uid;
      if (!targetUid || targetUid === uid) {
        refreshLocalSnapshot();
      }
    };
    window.addEventListener(DAILY_MISSIONS_UPDATED_EVENT, handleUpdated);
    const intervalId = window.setInterval(() => {
      setResetClock(getHoursUntilDailyReset());
    }, 60000);

    return () => {
      active = false;
      window.removeEventListener(DAILY_MISSIONS_UPDATED_EVENT, handleUpdated);
      window.clearInterval(intervalId);
    };
  }, [uid, refreshLocalSnapshot]);

  const overallPercent =
    snapshot.totalPoolPoints > 0
      ? Math.min(100, Math.round((snapshot.claimedPointsToday / snapshot.totalPoolPoints) * 100))
      : 0;

  const canConvert =
    !isConverting &&
    points >= POINTS_MIN_CONVERSION &&
    convertPointsInput >= POINTS_MIN_CONVERSION &&
    convertPointsInput <= points;

  const handleClaim = async (missionId: DailyMissionId) => {
    if (!uid || claimingId) return;
    setClaimingId(missionId);
    try {
      const res = await dailyMissionService.claimMission(uid, missionId);
      if (res.alreadyClaimed) {
        onToast(
          isHindi
            ? 'यह मिशन आज पहले ही क्लेम किया जा चुका है।'
            : 'Already claimed today.',
          'info'
        );
      } else if (res.capped) {
        onToast(
          isHindi ? 'आज की लिमिट पूरी हो चुकी है।' : 'Daily limit reached.',
          'info'
        );
      } else if (res.awarded > 0) {
        onPointsUpdated(res.newPoints);
        onToast(
          isHindi ? `+${res.awarded} पॉइंट्स मिल गए!` : `+${res.awarded} points claimed!`,
          'success'
        );
      }
      refreshLocalSnapshot();
    } catch (err: any) {
      onToast(
        err?.message || (isHindi ? 'क्लेम नहीं हो सका।' : 'Could not claim reward.'),
        'error'
      );
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      {/* Clean Header + Balance */}
      <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isHindi ? 'आपके पॉइंट्स' : 'Reward points'}
          </p>
          <div className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums tracking-tight leading-none">
            {points.toLocaleString()}{' '}
            <span className="text-sm font-medium text-slate-400">pts</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 pt-1 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>
              {isHindi
                ? `${resetClock.hours}घं ${resetClock.minutes}मि में रीसेट`
                : `Resets in ${resetClock.hours}h ${resetClock.minutes}m`}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenWallet}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-500 dark:hover:border-red-500 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
        >
          <Wallet className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
          <span>{isHindi ? 'वॉलेट' : 'Wallet'}</span>
        </button>
      </div>

      {/* Daily Missions List (clean, airy, single-column hairline dividers) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {isHindi ? 'दैनिक मिशन' : 'Daily missions'}
          </h3>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {snapshot.claimedCount}/{snapshot.totalMissions}
          </span>
        </div>

        {/* Slim red overall progress bar */}
        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-red-600 dark:bg-red-500 transition-all duration-300"
            style={{ width: `${overallPercent}%` }}
          />
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden bg-white dark:bg-[#14161a]">
          {snapshot.missions.map((mission) => {
            const Icon = MISSION_ICONS[mission.id];
            const pct = Math.min(100, Math.round((mission.progress / mission.target) * 100));
            const isClaiming = claimingId === mission.id;

            return (
              <div
                key={mission.id}
                className={`px-4 py-3.5 flex items-center gap-3 transition-colors ${
                  mission.claimable ? 'bg-red-50/50 dark:bg-red-950/15' : ''
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    mission.claimed || mission.claimable
                      ? 'bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-medium truncate ${
                        mission.claimed
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {isHindi ? mission.titleHi : mission.titleEn}
                    </span>
                    <span
                      className={`text-xs font-bold tabular-nums shrink-0 ${
                        mission.claimed
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      +{mission.reward} pts
                    </span>
                  </div>

                  {!mission.claimed && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-red-600 dark:bg-red-500 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {mission.progress}/{mission.target}
                      </span>
                    </div>
                  )}
                </div>

                <div className="shrink-0 pl-1">
                  {mission.claimed ? (
                    <CheckCircle2
                      className="w-5 h-5 text-red-600 dark:text-red-500"
                      aria-label={isHindi ? 'क्लेम हो गया' : 'Claimed'}
                    />
                  ) : mission.claimable ? (
                    <button
                      type="button"
                      onClick={() => handleClaim(mission.id)}
                      disabled={isClaiming}
                      className="h-8 px-3.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors inline-flex items-center gap-1"
                    >
                      {isClaiming ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>{isHindi ? 'क्लेम' : 'Claim'}</span>
                    </button>
                  ) : mission.actionRoute ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(mission.actionRoute!)}
                      className="h-8 pl-2.5 pr-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors inline-flex items-center gap-0.5"
                    >
                      <span>{isHindi ? 'जाएं' : 'Go'}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          {isHindi
            ? 'सिर्फ़ अलग-अलग वीडियो व क्लिप्स गिने जाते हैं · हर मिशन दिन में एक बार'
            : 'Unique videos & clips only · Each mission once per day'}
        </p>
      </div>

      {/* Minimal Convert to Wallet */}
      <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {isHindi ? 'वॉलेट में बदलें' : 'Convert to wallet'}
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {isHindi ? `न्यूनतम ${POINTS_MIN_CONVERSION} pts` : `Min ${POINTS_MIN_CONVERSION} pts`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="number"
              min={POINTS_MIN_CONVERSION}
              step={10}
              max={points}
              value={convertPointsInput}
              onChange={(e) =>
                setConvertPointsInput(Math.max(0, Math.floor(Number(e.target.value))))
              }
              placeholder="100"
              className="w-full h-10 pl-3 pr-10 bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-red-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
              pts
            </span>
          </div>

          <button
            type="button"
            onClick={onConvertPoints}
            disabled={!canConvert}
            className="h-10 px-4 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0 transition-colors"
          >
            {isConverting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isHindi ? (
              'कन्वर्ट'
            ) : (
              'Convert'
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {[100, 250, 500].map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => setConvertPointsInput(amt)}
              disabled={points < amt}
              className="h-8 px-3 border border-slate-200 dark:border-slate-700 disabled:opacity-40 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-red-500 cursor-pointer tabular-nums"
            >
              {amt}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setConvertPointsInput(points)}
            disabled={points < POINTS_MIN_CONVERSION}
            className="h-8 px-3 border border-slate-200 dark:border-slate-700 disabled:opacity-40 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:border-red-500 cursor-pointer"
          >
            {isHindi ? 'सभी' : 'Max'}
          </button>
        </div>

        {pointsConvertMsg && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">
            {pointsConvertMsg}
          </p>
        )}
      </div>
    </div>
  );
};
