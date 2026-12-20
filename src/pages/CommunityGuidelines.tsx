import React, { useMemo, useState } from 'react';
import { ArrowLeft, Search, ShieldCheck, AlertTriangle, Copyright, Users, Ban, Mail } from 'lucide-react';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';

interface GuidelineSection {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  titleEn: string;
  titleHi: string;
  summaryEn: string;
  summaryHi: string;
  pointsEn: string[];
  pointsHi: string[];
}

const GUIDELINE_SECTIONS: GuidelineSection[] = [
  {
    id: 'respect',
    icon: Users,
    titleEn: '1. Respect and Anti-Harassment',
    titleHi: '1. सम्मान और उत्पीड़न-विरोधी नीति',
    summaryEn:
      'Keep conversations constructive across videos, Clips, comments, community posts, and direct messages.',
    summaryHi:
      'वीडियो, क्लिप्स, कमेंट्स, कम्युनिटी पोस्ट और डायरेक्ट मैसेज में सम्मानजनक और सकारात्मक संवाद बनाए रखें।',
    pointsEn: [
      'Hate speech, caste or religious slurs, dehumanizing language, and targeted abuse are not allowed.',
      'Do not bully, threaten, intimidate, or encourage others to harass a creator or viewer.',
      'Do not publish private personal data (doxxing), phone numbers, addresses, or credentials without consent.',
    ],
    pointsHi: [
      'नफ़रत फैलाने वाले भाषण, जाति या धर्म आधारित अपमान और लक्षित दुर्व्यवहार की अनुमति नहीं है।',
      'किसी भी क्रिएटर या दर्शक को धमकाना, डराना या उत्पीड़न के लिए उकसाना वर्जित है।',
      'बिना सहमति किसी की निजी जानकारी (फ़ोन नंबर, पता, पासवर्ड आदि) साझा न करें।',
    ],
  },
  {
    id: 'copyright',
    icon: Copyright,
    titleEn: '2. Copyright and Originality',
    titleHi: '2. कॉपीराइट और मौलिकता',
    summaryEn:
      'Only upload videos, Clips, audio tracks, thumbnails, and posts that you created or have permission to share.',
    summaryHi:
      'केवल वही वीडियो, क्लिप्स, ऑडियो, थंबनेल और पोस्ट अपलोड करें जिन्हें आपने बनाया है या जिनके उपयोग की आपके पास अनुमति है।',
    pointsEn: [
      'Do not re-upload movies, music, creator videos, or copyrighted artwork without valid authorization.',
      'Credit collaborators clearly when using licensed or permitted third-party media.',
      'Copyright owners can request review using the Grievance Redressal page or by emailing socialindia.ib@gmail.com.',
    ],
    pointsHi: [
      'बिना अनुमति फ़िल्में, संगीत, अन्य क्रिएटर्स के वीडियो या कॉपीराइट सामग्री पुनः अपलोड न करें।',
      'लाइसेंसशुदा या अनुमत सामग्री का उपयोग करते समय स्पष्ट श्रेय दें।',
      'कॉपीराइट शिकायतें शिकायत निवारण (Grievance Redressal) पेज या socialindia.ib@gmail.com पर भेजें।',
    ],
  },
  {
    id: 'safety',
    icon: ShieldCheck,
    titleEn: '3. Child Safety and Harmful Content',
    titleHi: '3. बाल सुरक्षा और हानिकारक सामग्री',
    summaryEn:
      'SocialIndia maintains zero tolerance for content that endangers minors or promotes severe real-world harm.',
    summaryHi:
      'सोशलइंडिया नाबालिगों को नुकसान पहुँचाने या गंभीर हिंसा को बढ़ावा देने वाली सामग्री के प्रति शून्य-सहिष्णुता रखता है।',
    pointsEn: [
      'Child sexual exploitation or abuse material (CSAM/CSAE) is strictly prohibited and results in immediate removal and permanent ban.',
      'Graphic violence, gore, self-harm encouragement, and dangerous illegal challenges are not permitted.',
      'Non-consensual intimate imagery and sexual exploitation are strictly prohibited.',
    ],
    pointsHi: [
      'बाल शोषण या दुर्व्यवहार सामग्री (CSAM/CSAE) पूरी तरह प्रतिबंधित है और तुरंत हटा दी जाएगी।',
      'भीषण हिंसा, आत्म-नुकसान के लिए उकसाना और खतरनाक अवैध चुनौतियों की अनुमति नहीं है।',
      'बिना सहमति की निजी या आपत्तिजनक तस्वीरें/वीडियो साझा करना सख्त वर्जित है।',
    ],
  },
  {
    id: 'spam',
    icon: Ban,
    titleEn: '4. Spam, Scams and Impersonation',
    titleHi: '4. स्पैम, धोखाधड़ी और प्रतिरूपण',
    summaryEn:
      'Keep discovery fair and trustworthy by avoiding deceptive links, fake accounts, and artificial engagement.',
    summaryHi:
      'भ्रामक लिंक, फ़र्ज़ी खातों और नकली एंगेजमेंट से बचकर प्लेटफ़ॉर्म को सुरक्षित और विश्वसनीय रखें।',
    pointsEn: [
      'Phishing links, malware, financial scams, and misleading giveaway claims are prohibited.',
      'Do not impersonate another person, creator, brand, or official SocialIndia account.',
      'Artificial view, like, comment, or follower manipulation can lead to content removal or monetization restrictions.',
    ],
    pointsHi: [
      'फ़िशिंग लिंक, मैलवेयर, वित्तीय धोखाधड़ी और भ्रामक दावों की अनुमति नहीं है।',
      'किसी अन्य व्यक्ति, क्रिएटर, ब्रांड या आधिकारिक सोशलइंडिया खाते का रूप न धारण करें।',
      'नकली व्यूज़, लाइक, कमेंट या फ़ॉलोअर्स बढ़ाने की कोशिश पर सामग्री हटाई या मोनेटाइज़ेशन रोका जा सकता है।',
    ],
  },
  {
    id: 'enforcement',
    icon: AlertTriangle,
    titleEn: '5. Reporting, Review and Enforcement',
    titleHi: '5. रिपोर्टिंग, समीक्षा और कार्रवाई',
    summaryEn:
      'Reports help protect the community. Actions depend on context, severity, and repeat history.',
    summaryHi:
      'रिपोर्ट्स समुदाय को सुरक्षित रखने में मदद करती हैं। कार्रवाई संदर्भ, गंभीरता और पुनरावृत्ति के आधार पर की जाती है।',
    pointsEn: [
      'Use the in-app report menu on any video, Clip, comment, or post to flag suspected violations.',
      'Violations may result in content removal, feature limits, warnings, temporary suspension, or permanent account bans.',
      'To request a reconsideration of an action, contact socialindia.ib@gmail.com with your username and relevant context.',
    ],
    pointsHi: [
      'संदिग्ध उल्लंघन की रिपोर्ट करने के लिए किसी भी वीडियो, क्लिप, कमेंट या पोस्ट के रिपोर्ट मेन्यू का उपयोग करें।',
      'उल्लंघन होने पर सामग्री हटाने, चेतावनी देने, सुविधाएँ सीमित करने या खाता निलंबित/बंद करने की कार्रवाई हो सकती है।',
      'किसी निर्णय की पुनर्विचार अपील के लिए अपने यूज़रनेम और संदर्भ के साथ socialindia.ib@gmail.com पर संपर्क करें।',
    ],
  },
];

export const CommunityGuidelinesPage: React.FC = () => {
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();
  const [query, setQuery] = useState('');

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GUIDELINE_SECTIONS;
    return GUIDELINE_SECTIONS.filter((sec) => {
      const text = [
        sec.titleEn,
        sec.titleHi,
        sec.summaryEn,
        sec.summaryHi,
        ...sec.pointsEn,
        ...sec.pointsHi,
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }, [query]);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#0f0f0f] dark:text-slate-100">
      <main className="mx-auto max-w-4xl px-4 py-8 pb-16 sm:px-6 md:py-12 space-y-8">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isHindi ? 'होम पर वापस जाएं' : 'Back to Home'}</span>
        </button>

        <header className="space-y-3 border-b border-slate-200 pb-6 dark:border-white/[0.08]">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <ShieldCheck className="w-4 h-4" />
            <span>{isHindi ? 'सुरक्षा एवं मानक' : 'Safety & Standards'}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
            {isHindi ? 'कम्युनिटी दिशानिर्देश' : 'Community Guidelines'}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
            {isHindi
              ? 'ये दिशानिर्देश सोशलइंडिया पर सभी वीडियो, क्लिप्स, थंबनेल, कमेंट्स, कम्युनिटी पोस्ट और डायरेक्ट मैसेज पर लागू होते हैं ताकि प्लेटफ़ॉर्म सभी के लिए सुरक्षित रहे।'
              : 'These guidelines apply to all videos, Clips, thumbnails, titles, comments, community posts, and direct messages on SocialIndia so the platform stays safe and respectful for everyone.'}
          </p>

          <div className="pt-2 max-w-md">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isHindi ? 'नियम खोजें...' : 'Search guidelines...'}
                className="w-full h-10 pl-10 pr-4 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#161618] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 dark:focus:border-blue-400 transition-colors"
              />
            </div>
          </div>
        </header>

        <section className="space-y-4">
          {filteredSections.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {isHindi ? 'कोई नियम नहीं मिला।' : 'No matching guidelines found.'}
            </div>
          ) : (
            filteredSections.map((section) => {
              const Icon = section.icon;
              const points = isHindi ? section.pointsHi : section.pointsEn;
              return (
                <article
                  key={section.id}
                  className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#141416] p-5 sm:p-6 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                        {isHindi ? section.titleHi : section.titleEn}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {isHindi ? section.summaryHi : section.summaryEn}
                      </p>
                    </div>
                  </div>
                  <ul className="pl-12 space-y-2 text-sm text-slate-700 dark:text-slate-300 list-disc leading-relaxed">
                    {points.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                </article>
              );
            })
          )}
        </section>

        <footer className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-[#141416] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isHindi ? 'कोई उल्लंघन रिपोर्ट करना चाहते हैं?' : 'Need to report a violation?'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isHindi
                ? 'औपचारिक शिकायत दर्ज करने के लिए शिकायत निवारण पेज या ईमेल का उपयोग करें।'
                : 'Submit a formal complaint through Grievance Redressal or reach our team by email.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('grievance')}
              className="px-4 h-9 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              {isHindi ? 'शिकायत निवारण' : 'Grievance Redressal'}
            </button>
            <a
              href="mailto:socialindia.ib@gmail.com"
              className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>socialindia.ib@gmail.com</span>
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
};
