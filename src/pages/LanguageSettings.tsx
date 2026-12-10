import React from 'react';
import { useRouter } from '../hooks/useRouter';
import { ArrowLeft, Globe, Check, Languages } from 'lucide-react';
import { useTranslation, LanguageCode } from '../i18n';
import { useApp } from '../context/AppContext';

export const LanguageSettingsPage: React.FC = () => {
  const { navigate } = useRouter();
  const { language, setLanguage, t, isHindi } = useTranslation();
  const { addToast } = useApp();

  const handleSelectLanguage = (code: LanguageCode) => {
    setLanguage(code);
    if (code === 'hi') {
      addToast('वेबसाइट की भाषा बदलकर हिन्दी कर दी गई!', 'success');
    } else {
      addToast('Language switched to English!', 'success');
    }
  };

  const supportedLanguages: {
    code: LanguageCode;
    nativeName: string;
    englishName: string;
    description: string;
    shortCode: string;
  }[] = [
    {
      code: 'hi',
      nativeName: 'हिन्दी',
      englishName: 'Hindi',
      description: 'संपूर्ण वेबसाइट का मूल भारतीय हिन्दी संस्करण (मेनू, वीडियो प्लेयर, खोज, क्लिप्स और नेविगेशन)',
      shortCode: 'HI',
    },
    {
      code: 'en',
      nativeName: 'English',
      englishName: 'English (US/UK/IN)',
      description: 'Default international language for UI, navigation, player controls, and menus',
      shortCode: 'EN',
    },
  ];

  return (
    <div className="bg-slate-50/70 dark:bg-[#0b0d10] text-slate-900 dark:text-slate-100 min-h-screen">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-28">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#065fd4] dark:hover:text-blue-400 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}</span>
        </button>

        <header className="space-y-1.5 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#065fd4] dark:text-blue-400">
            <Globe className="w-3.5 h-3.5" />
            <span>{t('lang_badge_native', '100% Native Indian Translation')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('lang_page_title', 'Language Settings')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
            {t('lang_page_subtitle', 'Experience SocialIndia in your preferred native regional language.')}
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {supportedLanguages.map((lang) => {
            const isSelected = language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleSelectLanguage(lang.code)}
                className={`text-left p-5 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-white dark:bg-[#14161a] border-[#065fd4] dark:border-blue-500 ring-1 ring-[#065fd4]/20'
                    : 'bg-white dark:bg-[#14161a] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums border ${
                        isSelected
                          ? 'bg-[#065fd4] text-white border-[#065fd4]'
                          : 'bg-slate-50 dark:bg-[#0f1115] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                      }`}>
                        {lang.shortCode}
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                          {lang.nativeName}
                        </h2>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {lang.englishName}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                        isSelected
                          ? 'bg-[#065fd4] text-white'
                          : 'border border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {lang.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    {isSelected ? (isHindi ? 'वर्तमान में सक्रिय' : 'Currently active') : (isHindi ? 'चुनने के लिए क्लिक करें' : 'Click to select')}
                  </span>
                  {isSelected && (
                    <span className="font-semibold text-[#065fd4] dark:text-blue-400">
                      {isHindi ? 'सक्रिय' : 'Active'}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <section className="bg-white dark:bg-[#14161a] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Languages className="w-4 h-4 text-[#065fd4] dark:text-blue-400" />
            <span>{isHindi ? 'हिन्दी इंटरफ़ेस पूर्वावलोकन (Preview)' : 'Localization Preview'}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">नेविगेशन</span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('nav_home')} • {t('nav_shorts')}</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">वीडियो एक्शन</span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('action_subscribe')}</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">प्लेयर मेनू</span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('player_quality')} • {t('player_speed')}</span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-[#0f1115] border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">खोज बार</span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">{t('search_button')}</span>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {t('lang_hint', 'Menus, buttons, player controls, notifications, and navigation will be presented in your chosen language.')}
          </p>
        </section>
      </div>
    </div>
  );
};
