import React from 'react';
import { ArrowLeft, Download, ExternalLink, Image as ImageIcon, Info } from 'lucide-react';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';

interface StoreAsset {
  title: string;
  subtitle: string;
  filename: string;
  src: string;
  aspectClass: string;
  wide?: boolean;
}

const PLAYSTORE_ASSETS: StoreAsset[] = [
  {
    title: '1. Feature Graphic',
    subtitle: 'Play Store Banner (16:9 · 1024×500 recommended)',
    filename: 'socialindia-feature-graphic.jpg',
    src: '/playstore-assets/feature-graphic.jpg',
    aspectClass: 'aspect-[16/9]',
    wide: true,
  },
  {
    title: '2. Home Feed Screenshot',
    subtitle: 'Phone Screenshot (9:16)',
    filename: 'socialindia-home.jpg',
    src: '/playstore-assets/shot-home.jpg',
    aspectClass: 'aspect-[9/16]',
  },
  {
    title: '3. Clips Screenshot',
    subtitle: 'Phone Screenshot (9:16)',
    filename: 'socialindia-clips.jpg',
    src: '/playstore-assets/shot-clips.jpg',
    aspectClass: 'aspect-[9/16]',
  },
  {
    title: '4. Daily Missions Screenshot',
    subtitle: 'Phone Screenshot (9:16)',
    filename: 'socialindia-missions.jpg',
    src: '/playstore-assets/shot-missions.jpg',
    aspectClass: 'aspect-[9/16]',
  },
  {
    title: '5. Creator Studio Screenshot',
    subtitle: 'Phone Screenshot (9:16)',
    filename: 'socialindia-studio.jpg',
    src: '/playstore-assets/shot-studio.jpg',
    aspectClass: 'aspect-[9/16]',
  },
];

export const PlayStoreKitPage: React.FC = () => {
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] flex flex-col">
      <header className="sticky top-0 z-20 w-full border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0b0e14]/95 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isHindi ? 'होम पर वापस' : 'Back to SocialIndia'}</span>
          </button>

          <span className="text-base font-extrabold tracking-tight">
            <span className="text-slate-900 dark:text-white">Social</span>
            <span className="text-[#2563eb] dark:text-[#3b82f6]">India</span>
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-semibold">
            <ImageIcon className="w-4 h-4" />
            <span>{isHindi ? 'कॉपीराइट-फ़्री Play Store ग्राफ़िक्स' : 'Copyright-free Play Store assets'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {isHindi ? 'Play Store Screenshots और Feature Graphic' : 'Play Store Screenshots & Feature Graphic'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            {isHindi
              ? 'ये सभी 5 इमेज बिना किसी Bollywood, मूवी, ब्रांड लोगो या कॉपीराइटेड गाने के बनाई गई हैं। किसी भी इमेज को सीधे नीचे से Download या Full Size में खोल सकते हैं।'
              : 'All 5 clean visuals contain zero copyrighted songs, movie posters, or third-party brand logos. Download each asset below for your Google Play Console listing.'}
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/25 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          <span>
            {isHindi
              ? 'ध्यान दें: Feature Graphic में फोन के अंदर का छोटा टेक्स्ट और Creator Studio में ऊपर 9:41 AM स्टेटस बार दिखता है। फाइनल Play Store अपलोड से पहले आप चाहें तो असली ऐप से अपने ओरिजिनल वीडियो के स्क्रीनशॉट भी जोड़ सकते हैं।'
              : 'Tip: Double-check the small angled phone text inside the Feature Graphic and the top status bar on the Creator Studio preview. For the strongest listing, you can also mix in real screenshots from the Android app using original videos.'}
          </span>
        </div>

        {/* Feature Graphic */}
        {PLAYSTORE_ASSETS.filter((a) => a.wide).map((asset) => (
          <section
            key={asset.filename}
            className="bg-white dark:bg-[#14171f] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
          >
            <div className={`w-full ${asset.aspectClass} bg-slate-100 dark:bg-slate-900 overflow-hidden`}>
              <img
                src={asset.src}
                alt={asset.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">{asset.title}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{asset.subtitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={asset.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'देखें' : 'Open'}</span>
                </a>
                <a
                  href={asset.src}
                  download={asset.filename}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'डाउनलोड करें' : 'Download'}</span>
                </a>
              </div>
            </div>
          </section>
        ))}

        {/* 4 Phone Screenshots */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {PLAYSTORE_ASSETS.filter((a) => !a.wide).map((asset) => (
            <section
              key={asset.filename}
              className="bg-white dark:bg-[#14171f] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs flex flex-col"
            >
              <div className={`w-full ${asset.aspectClass} bg-slate-100 dark:bg-slate-900 overflow-hidden`}>
                <img
                  src={asset.src}
                  alt={asset.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{asset.title}</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{asset.subtitle}</p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={asset.src}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'देखें' : 'Open'}</span>
                  </a>
                  <a
                    href={asset.src}
                    download={asset.filename}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'डाउनलोड' : 'Save'}</span>
                  </a>
                </div>
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
};
