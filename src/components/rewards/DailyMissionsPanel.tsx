import React, { useEffect, useState, useCallback } from 'react';
import { Check, Clock, Loader2 } from 'lucide-react';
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
  const [inputText, setInputText] = useState('');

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

  // Clear local text after a successful conversion resets input or points drop below entered value
  useEffect(() => {
    if (convertPointsInput === 0 && inputText !== '') {
      setInputText('');
    }
  }, [convertPointsInput, inputText]);

  const overallPercent =
    snapshot.totalMissions > 0
      ? Math.min(100, Math.round((snapshot.claimedCount / snapshot.totalMissions) * 100))
      : 0;

  const parsedInput = inputText.trim() === '' ? 0 : Math.max(0, Math.floor(Number(inputText)));

  const handleConvertClick = () => {
    if (isConverting) return;
    if (points < POINTS_MIN_CONVERSION) {
      onToast(
        isHindi
          ? `वॉलेट में बदलने के लिए कम से कम ${POINTS_MIN_CONVERSION} pts चाहिए।`
          : `You need at least ${POINTS_MIN_CONVERSION} pts to convert to wallet.`,
        'info'
      );
      return;
    }
    if (parsedInput < POINTS_MIN_CONVERSION) {
      onToast(
        isHindi
          ? `कृपया कम से कम ${POINTS_MIN_CONVERSION} pts डालें।`
          : `Please enter at least ${POINTS_MIN_CONVERSION} pts.`,
        'info'
      );
      return;
    }
    if (parsedInput > points) {
      onToast(
        isHindi
          ? `आपके पास केवल ${points} pts उपलब्ध हैं।`
          : `You only have ${points} pts available.`,
        'error'
      );
      return;
    }
    setConvertPointsInput(parsedInput);
    onConvertPoints();
  };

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
    <div className="w-full max-w-md sm:max-w-lg mx-auto bg-white dark:bg-[#111318] rounded-[28px] border border-slate-100 dark:border-white/[0.08] shadow-[0_12px_40px_-24px_rgba(15,23,42,0.18)] dark:shadow-none overflow-hidden flex flex-col">
      {/* Main Content */}
      <div className="px-6 pt-7 pb-4 space-y-6">
        {/* Top Points Balance Row */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[15px] font-medium text-slate-900 dark:text-slate-200 leading-tight">
              {isHindi ? 'रिवॉर्ड पॉइंट्स' : 'Reward points'}
            </p>
            <div className="text-[40px] sm:text-[44px] font-extrabold text-slate-950 dark:text-white tracking-tight leading-none tabular-nums">
              {points.toLocaleString()} pts
            </div>
            <p className="pt-1 flex items-center gap-1.5 text-[14px] font-medium text-slate-800 dark:text-slate-300 tabular-nums">
              <Clock className="w-4 h-4 text-slate-900 dark:text-slate-300 shrink-0" strokeWidth={1.9} />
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
            className="mt-4 h-10 px-4 rounded-xl border-[1.75px] border-slate-900 dark:border-slate-200 bg-white dark:bg-transparent hover:bg-slate-50 dark:hover:bg-white/[0.06] text-[14px] font-bold text-slate-950 dark:text-white cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            {isHindi ? 'वॉलेट' : 'Wallet'}
          </button>
        </div>

        {/* Daily Missions Header + Slim Red Progress Bar */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[22px] font-bold text-slate-950 dark:text-white tracking-tight leading-none">
              {isHindi ? 'दैनिक मिशन' : 'Daily missions'}
            </h3>
            <span className="text-[14px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              {snapshot.claimedCount}/{snapshot.totalMissions}
            </span>
          </div>

          <div className="w-full h-[7px] rounded-full bg-[#ececef] dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#dc2626] dark:bg-red-500 transition-all duration-300"
              style={{ width: `${overallPercent}%` }}
            />
          </div>
        </div>

        {/* Mission Rows (clean hairline dividers, no icon boxes) */}
        <div className="divide-y divide-[#e5e7eb] dark:divide-white/[0.08]">
          {snapshot.missions.map((mission) => {
            const pct = Math.min(100, Math.round((mission.progress / mission.target) * 100));
            const isClaiming = claimingId === mission.id;

            if (mission.claimed) {
              return (
                <div
                  key={mission.id}
                  className="py-4 flex items-center justify-between gap-3"
                >
                  <span className="text-[15px] font-medium text-slate-950 dark:text-slate-100 truncate">
                    {isHindi ? mission.titleHi : mission.titleEn}
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-[15px] font-medium text-slate-950 dark:text-slate-100 tabular-nums">
                      +{mission.reward} pts
                    </span>
                    <Check
                      className="w-5 h-5 text-[#dc2626] dark:text-red-500"
                      strokeWidth={2.75}
                      aria-label={isHindi ? 'क्लेम हो गया' : 'Claimed'}
                    />
                  </div>
                </div>
              );
            }

            return (
              <div
                key={mission.id}
                className="py-4 flex items-center gap-3.5"
              >
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] font-medium text-slate-950 dark:text-slate-100 truncate">
                      {isHindi ? mission.titleHi : mission.titleEn}
                    </span>
                    <span className="text-[15px] font-medium text-slate-950 dark:text-slate-100 tabular-nums shrink-0">
                      +{mission.reward} pts
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 h-[7px] rounded-full bg-[#ececef] dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#dc2626] dark:bg-red-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[13px] font-medium text-slate-900 dark:text-slate-300 tabular-nums shrink-0 leading-none">
                      {mission.progress}/{mission.target}
                    </span>
                  </div>
                </div>

                <div className="shrink-0">
                  {mission.claimable ? (
                    <button
                      type="button"
                      onClick={() => handleClaim(mission.id)}
                      disabled={isClaiming}
                      className="h-10 min-w-[74px] px-4 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] disabled:opacity-65 text-white text-[14px] font-semibold cursor-pointer transition-colors inline-flex items-center justify-center"
                    >
                      {isClaiming ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isHindi ? (
                        'क्लेम'
                      ) : (
                        'Claim'
                      )}
                    </button>
                  ) : mission.actionRoute ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(mission.actionRoute!)}
                      className="h-10 min-w-[74px] px-4 rounded-xl border-[1.75px] border-slate-900 dark:border-slate-200 bg-white dark:bg-transparent hover:bg-slate-50 dark:hover:bg-white/[0.06] text-[14px] font-bold text-slate-950 dark:text-white cursor-pointer transition-colors inline-flex items-center justify-center"
                    >
                      {isHindi ? 'जाएं' : 'Go'}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Convert Bar */}
      <div className="px-5 py-4 border-t border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#111318] space-y-2">
        <div className="flex items-center gap-2.5">
          <input
            type="number"
            inputMode="numeric"
            min={POINTS_MIN_CONVERSION}
            max={points}
            value={inputText}
            onChange={(e) => {
              const raw = e.target.value;
              setInputText(raw);
              const num = raw.trim() === '' ? 0 : Math.max(0, Math.floor(Number(raw)));
              setConvertPointsInput(num);
            }}
            placeholder={isHindi ? 'वॉलेट में बदलें' : 'Convert to wallet'}
            aria-label={isHindi ? 'वॉलेट में बदलें' : 'Convert to wallet'}
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-white dark:bg-[#191c24] border border-slate-300 dark:border-white/15 text-[14px] font-medium text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 tabular-nums focus:outline-none focus:border-slate-900 dark:focus:border-red-500"
          />

          <button
            type="button"
            onClick={handleConvertClick}
            disabled={isConverting}
            className="h-11 px-5 rounded-xl bg-[#dc2626] hover:bg-[#b91c1c] disabled:opacity-65 text-white text-[14px] font-semibold cursor-pointer shrink-0 transition-colors inline-flex items-center justify-center min-w-[92px]"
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

        {(pointsConvertMsg || (points >= POINTS_MIN_CONVERSION && inputText === '')) && (
          <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
            <span className={pointsConvertMsg ? 'font-medium text-[#dc2626] dark:text-red-400' : 'text-slate-400 dark:text-slate-500 tabular-nums'}>
              {pointsConvertMsg || (isHindi ? `न्यूनतम ${POINTS_MIN_CONVERSION} pts` : `Min ${POINTS_MIN_CONVERSION} pts`)}
            </span>
            {points >= POINTS_MIN_CONVERSION && !pointsConvertMsg && (
              <button
                type="button"
                onClick={() => {
                  setInputText(String(points));
                  setConvertPointsInput(points);
                }}
                className="font-semibold text-[#dc2626] dark:text-red-400 hover:underline cursor-pointer tabular-nums"
              >
                {isHindi ? `सभी (${points})` : `Max (${points})`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
