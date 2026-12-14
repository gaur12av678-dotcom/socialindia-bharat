import React from 'react';
import { Video, AdCampaign } from '../types';
import { VideoCard } from './VideoCard';
import { SponsoredAdCard } from './ads/SponsoredAdCard';
import { Play, Plus, MoreVertical } from 'lucide-react';
import { useRouter } from '../hooks/useRouter';
import { useApp } from '../context/AppContext';

interface VideoGridProps {
  videos: Video[];
  loading: boolean;
  activeAds?: AdCampaign[];
  onDismissAd?: () => void;
  emptyHeading?: string;
  emptyMessage?: string;
  gridColsClass?: string;
  skeletonCount?: number;
  priorityCount?: number;
  hideNotInterested?: boolean;
  showResumeBar?: boolean;
  disableResume?: boolean;
  fullBleedMobile?: boolean;
}

const VideoGridComponent: React.FC<VideoGridProps> = ({
  videos, 
  loading, 
  activeAds = [],
  onDismissAd,
  emptyHeading = 'No videos available yet',
  emptyMessage = 'Videos published on SocialIndia will appear here.',
  gridColsClass = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6',
  skeletonCount = 6,
  priorityCount = 3,
  hideNotInterested = false,
  showResumeBar = false,
  disableResume = true,
  fullBleedMobile = false
}) => {
  const { navigate } = useRouter();
  const { currentUser } = useApp();

  if (loading) {
    return (
      <div className={gridColsClass}>
        {Array.from({ length: skeletonCount }).map((_, idx) => (
          <div 
            key={idx} 
            style={{ animationDelay: `${idx * 70}ms` }}
            className="flex flex-col space-y-3 animate-pulse"
          >
            {/* Thumbnail skeleton with duration badge */}
            <div className={`aspect-video bg-[#dbe2ee] dark:bg-slate-800 ${fullBleedMobile ? 'rounded-none sm:rounded-2xl' : 'rounded-2xl'} relative overflow-hidden shadow-xs`}>
              <div className="absolute bottom-2.5 right-2.5 h-4 w-9 bg-[#bcc8dc] dark:bg-slate-700 rounded-md" />
            </div>

            {/* Avatar, title & meta lines, and 3-dots */}
            <div className={`flex items-start gap-2.5 pt-1 ${fullBleedMobile ? 'px-3.5 sm:px-0.5' : 'px-0.5'}`}>
              <div className="w-9 h-9 rounded-full bg-[#dbe2ee] dark:bg-slate-800 shrink-0" />
              <div className="flex-1 min-w-0 space-y-2 pt-0.5">
                <div className="h-3.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-full w-[88%]" />
                <div className="h-2.5 bg-[#dbe2ee] dark:bg-slate-800 rounded-full w-[55%]" />
              </div>
              <MoreVertical className="w-4 h-4 text-[#bcc8dc] dark:text-slate-600 shrink-0 mt-0.5" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (videos.length === 0) {
    return activeAds && activeAds.length > 0 ? (
      <div className={gridColsClass}>
        <SponsoredAdCard
          ad={activeAds[0]}
          layout="feed"
          fullBleedMobile={fullBleedMobile}
          onDismiss={onDismissAd}
        />
      </div>
    ) : null;
  }

  // Insert Sponsored Ad item at position 1 (between 1st and 2nd video, or 2nd and 3rd video)
  const hasAd = activeAds && activeAds.length > 0;
  const adInsertIndex = videos.length >= 2 ? 1 : 0;

  return (
    <div className={gridColsClass}>
      {videos.map((video, idx) => (
        <React.Fragment key={video.videoId}>
          {hasAd && idx === adInsertIndex && (
            <SponsoredAdCard 
              ad={activeAds[0]} 
              layout="feed" 
              fullBleedMobile={fullBleedMobile}
              onDismiss={onDismissAd} 
            />
          )}
          <VideoCard 
            video={video} 
            index={idx}
            priority={idx < priorityCount}
            hideNotInterested={hideNotInterested}
            showResumeBar={showResumeBar}
            disableResume={disableResume}
            fullBleedMobile={fullBleedMobile}
          />
        </React.Fragment>
      ))}

      {/* If videos list is shorter than insert index, append ad */}
      {hasAd && videos.length <= adInsertIndex && (
        <SponsoredAdCard 
          ad={activeAds[0]} 
          layout="feed" 
          fullBleedMobile={fullBleedMobile}
          onDismiss={onDismissAd} 
        />
      )}
    </div>
  );
};

export const VideoGrid = React.memo(VideoGridComponent);
