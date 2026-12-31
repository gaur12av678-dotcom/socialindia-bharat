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
            style={{ animationDelay: `${idx * 65}ms` }}
            className="flex flex-col animate-pulse"
          >
            {/* Thumbnail skeleton */}
            <div className={`aspect-video bg-[#e5e5e5] dark:bg-[#272727] ${fullBleedMobile ? 'rounded-none sm:rounded-xl' : 'rounded-xl'} relative overflow-hidden`} />

            {/* Avatar, title & meta lines */}
            <div className={`flex items-start gap-3 pt-3 ${fullBleedMobile ? 'px-3 sm:px-0' : 'px-0'}`}>
              <div className="w-9 h-9 rounded-full bg-[#e5e5e5] dark:bg-[#272727] shrink-0" />
              <div className="flex-1 min-w-0 space-y-2 pt-0.5">
                <div className="h-4 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[88%]" />
                <div className="h-3 bg-[#e5e5e5] dark:bg-[#272727] rounded-md w-[60%]" />
              </div>
              <div className="w-5 h-5 rounded-full bg-transparent shrink-0 mt-0.5" />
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
