import React, { useMemo, useState } from 'react';
import { useRouter } from '../hooks/useRouter';
import { useTranslation } from '../i18n';
import {
  ArrowLeft,
  Ban,
  Check,
  ChevronDown,
  Copyright,
  Flag,
  Lock,
  Mail,
  MessageSquareWarning,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';

interface PolicyRule {
  id: string;
  category: 'spam' | 'sensitive' | 'violent' | 'copyright' | 'misinfo';
  icon: React.FC<{ className?: string }>;
  titleEn: string;
  titleHi: string;
  summaryEn: string;
  summaryHi: string;
  doNotEn: string[];
  doNotHi: string[];
  allowedEn: string[];
  allowedHi: string[];
}

const POLICY_RULES: PolicyRule[] = [
  {
    id: 'spam-scams',
    category: 'spam',
    icon: Ban,
    titleEn: 'Spam & Fake Engagement',
    titleHi: 'स्पैम और फर्जी एंगेजमेंट',
    summaryEn: 'Do not artificially inflate views, followers, likes, or comments.',
    summaryHi: 'व्यूज, फॉलोअर्स, लाइक्स या कमेंट्स को कृत्रिम रूप से न बढ़ाएं।',
    doNotEn: [
      'Bots, auto-clickers, view farms, or fake accounts to boost watch time or followers.',
      'Repetitive copy-paste links, phishing URLs, malware, or misleading clickbait.',
      'Fake giveaways, pyramid schemes, or unauthorized money/UPI requests in comments.',
    ],
    doNotHi: [
      'वॉच टाइम या फॉलोअर्स बढ़ाने के लिए बॉट्स, व्यू फार्म या फर्जी खातों का उपयोग।',
      'कमेंट्स में बार-बार स्पैम लिंक, फ़िशिंग URL, मैलवेयर या भ्रामक क्लिकबेट।',
      'फर्जी गिवअवे, पिरामिड स्कीम या बिना अनुमति पैसे/UPI की मांग।',
    ],
    allowedEn: [
      'Clearly disclosed sponsorships, creator links, and honest requests to subscribe.',
      'Tutorials, product reviews, and genuine discussions.',
    ],
    allowedHi: [
      'स्पष्ट रूप से बताई गई स्पॉन्सरशिप, क्रिएटर लिंक और सब्सक्राइब करने का ईमानदार अनुरोध।',
      'ट्यूटोरियल, उत्पाद समीक्षाएं और स्वाभाविक चर्चाएं।',
    ],
  },
  {
    id: 'sensitive-safety',
    category: 'sensitive',
    icon: Lock,
    titleEn: 'Child Safety & Explicit Content',
    titleHi: 'बाल सुरक्षा और अश्लील सामग्री',
    summaryEn: 'Zero tolerance for child exploitation, nudity, or self-harm content.',
    summaryHi: 'बाल शोषण, अश्लीलता या आत्म-नुकसान सामग्री की सख्त मनाही है।',
    doNotEn: [
      'Child sexual abuse material (CSAM) or any exploitation of minors.',
      'Pornography, sexually explicit videos, Clips, thumbnails, or non-consensual private imagery.',
      'Content encouraging suicide, self-harm, or dangerous stunts involving minors.',
    ],
    doNotHi: [
      'बाल यौन शोषण सामग्री (CSAM) या नाबालिगों का किसी भी तरह का शोषण।',
      'पोर्नोग्राफी, अश्लील वीडियो/क्लिप्स/थंबनेल या बिना सहमति की निजी तस्वीरें।',
      'आत्महत्या, आत्म-नुकसान या नाबालिगों के साथ खतरनाक स्टंट को बढ़ावा देना।',
    ],
    allowedEn: [
      'Certified medical, health-awareness, and online-safety education.',
      'Age-appropriate documentary or informational coverage.',
    ],
    allowedHi: [
      'प्रमाणित स्वास्थ्य जागरूकता और ऑनलाइन सुरक्षा शिक्षा।',
      'उम्र के अनुसार उपयुक्त जानकारीपूर्ण या डॉक्यूमेंट्री सामग्री।',
    ],
  },
  {
    id: 'hate-harassment',
    category: 'violent',
    icon: MessageSquareWarning,
    titleEn: 'Hate Speech, Harassment & Violence',
    titleHi: 'नफरत, उत्पीड़न और हिंसा',
    summaryEn: 'Do not attack, threaten, dox, or incite violence against any person or group.',
    summaryHi: 'किसी व्यक्ति या समूह पर हमला, धमकी, निजी जानकारी लीक या हिंसा न फैलाएं।',
    doNotEn: [
      'Slurs or hate speech targeting caste, religion, region, gender, or ethnicity.',
      'Harassment, bullying, brigading, or sharing private info (phone numbers, addresses, Aadhaar/UPI).',
      'Graphic violence, terrorism promotion, or content threatening public order.',
    ],
    doNotHi: [
      'जाति, धर्म, क्षेत्र, लिंग या भाषा के आधार पर अपमान या नफरत भरे भाषण।',
      'उत्पीड़न, धमकी या किसी की निजी जानकारी (नंबर, पता, आधार/UPI) साझा करना।',
      'क्रूर हिंसा, आतंकवाद का समर्थन या सार्वजनिक व्यवस्था को खतरा।',
    ],
    allowedEn: [
      'Respectful debate, constructive criticism, news reporting, and satire without personal attacks.',
      'Educational or historical documentaries with clear context.',
    ],
    allowedHi: [
      'सम्मानजनक बहस, रचनात्मक आलोचना, समाचार रिपोर्टिंग और बिना व्यक्तिगत हमले के व्यंग्य।',
      'सही संदर्भ के साथ शैक्षणिक या ऐतिहासिक डॉक्यूमेंट्री।',
    ],
  },
  {
    id: 'copyright-impersonation',
    category: 'copyright',
    icon: Copyright,
    titleEn: 'Copyright & Impersonation',
    titleHi: 'कॉपीराइट और नकली पहचान',
    summaryEn: 'Upload only content you created or have rights to use. Do not impersonate others.',
    summaryHi: 'केवल अपनी मूल या लाइसेंस प्राप्त सामग्री अपलोड करें। किसी की नकल न करें।',
    doNotEn: [
      'Re-uploading movies, TV shows, copyrighted music, or another creator’s videos without permission.',
      'Pretending to be another creator, public figure, government office, or SocialIndia staff.',
      'Using fake verification graphics or misleading handles to deceive viewers.',
    ],
    doNotHi: [
      'बिना अनुमति फिल्में, टीवी शो, कॉपीराइट गाने या किसी और के वीडियो दोबारा डालना।',
      'किसी क्रिएटर, प्रसिद्ध व्यक्ति, सरकारी संस्था या सोशलइंडिया टीम की नकल करना।',
      'धोखा देने के लिए नकली वेरिफाइड बैज या भ्रामक हैंडल इस्तेमाल करना।',
    ],
    allowedEn: [
      'Original videos, licensed tracks, and transformative reviews or commentary.',
      'Clearly labeled fan or parody channels stated in both the name and bio.',
    ],
    allowedHi: [
      'आपकी मूल रचनाएं, लाइसेंस प्राप्त संगीत और समीक्षा/टिप्पणी वीडियो।',
      'नाम और बायो में स्पष्ट रूप से अनौपचारिक बताए गए फैन या पैरोडी चैनल।',
    ],
  },
  {
    id: 'misinfo-harm',
    category: 'misinfo',
    icon: ShieldAlert,
    titleEn: 'Misinformation & Illegal Goods',
    titleHi: 'भ्रामक सूचना और अवैध सामग्री',
    summaryEn: 'Do not spread harmful falsehoods, deceptive deepfakes, or illegal products.',
    summaryHi: 'खतरनाक झूठी खबरें, धोखाधड़ी वाले डीपफेक या अवैध उत्पाद साझा न करें।',
    doNotEn: [
      'Fabricated breaking news, dangerous medical claims, or election misinformation.',
      'Undisclosed AI voice clones or deepfakes impersonating real people.',
      'Promoting illegal drugs, weapons, unregulated betting apps, or pirated software.',
    ],
    doNotHi: [
      'मनगढ़ंत खबरें, नुकसानदायक चिकित्सा दावे या चुनाव से जुड़ी झूठी जानकारी।',
      'बिना स्पष्ट जानकारी के किसी असली व्यक्ति के AI वॉइस क्लोन या डीपफेक।',
      'अवैध हथियार, नशीले पदार्थ, अनियंत्रित सट्टेबाजी ऐप या पायरेटेड सॉफ्टवेयर।',
    ],
    allowedEn: [
      'Creative AI videos clearly disclosed as AI-generated.',
      'Fact-checking content and verified public-interest updates.',
    ],
    allowedHi: [
      'मनोरंजन के लिए बनाए गए AI वीडियो जिन्हें स्पष्ट रूप से AI-निर्मित बताया गया हो।',
      'फैक्ट-चेकिंग वीडियो और सत्यापित जनहित की जानकारी।',
    ],
  },
];

export const CommunityGuidelinesPage: React.FC = () => {
  const { navigate } = useRouter();
  const { isHindi } = useTranslation();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | PolicyRule['category']>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'spam-scams': true,
  });

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return POLICY_RULES.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.titleEn.toLowerCase().includes(q) ||
        item.titleHi.toLowerCase().includes(q) ||
        item.summaryEn.toLowerCase().includes(q) ||
        item.summaryHi.toLowerCase().includes(q) ||
        item.doNotEn.some((d) => d.toLowerCase().includes(q)) ||
        item.doNotHi.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedCategory]);

  const categories: { id: 'all' | PolicyRule['category']; labelEn: string; labelHi: string }[] = [
    { id: 'all', labelEn: 'All', labelHi: 'सभी' },
    { id: 'spam', labelEn: 'Spam', labelHi: 'स्पैम' },
    { id: 'sensitive', labelEn: 'Child Safety', labelHi: 'बाल सुरक्षा' },
    { id: 'violent', labelEn: 'Hate & Safety', labelHi: 'नफरत व सुरक्षा' },
    { id: 'copyright', labelEn: 'Copyright', labelHi: 'कॉपीराइट' },
    { id: 'misinfo', labelEn: 'Misinformation', labelHi: 'भ्रामक सूचना' },
  ];

  const enforcementSteps = [
    {
      step: '01',
      title: isHindi ? 'चेतावनी' : 'Warning',
      desc: isHindi
        ? 'पहली बार के छोटे उल्लंघन पर सूचना दी जा सकती है।'
        : 'Issued for minor first-time issues to explain the rule.',
    },
    {
      step: '02',
      title: isHindi ? 'सामग्री हटाना' : 'Content removal',
      desc: isHindi
        ? 'नियम तोड़ने वाले वीडियो, क्लिप्स या कमेंट हटा दिए जाते हैं।'
        : 'Violating videos, Clips, or comments are taken down.',
    },
    {
      step: '03',
      title: isHindi ? 'सुविधा प्रतिबंध' : 'Feature restrictions',
      desc: isHindi
        ? 'अपलोड, कमेंट या मोनेटाइजेशन पर अस्थायी रोक लग सकती है।'
        : 'Temporary limits on uploads, comments, or monetization.',
    },
    {
      step: '04',
      title: isHindi ? 'खाता निलंबन' : 'Account suspension',
      desc: isHindi
        ? 'गंभीर या बार-बार उल्लंघन पर खाता बंद किया जा सकता है।'
        : 'Accounts may be suspended for severe or repeated violations.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0f0f0f] text-slate-900 dark:text-slate-100">
      {/* Minimal Header */}
      <header className="sticky top-0 z-30 bg-[#fafafa]/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.08]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isHindi ? 'वापस' : 'Home'}</span>
          </button>

          <nav className="flex items-center gap-4 text-xs font-medium text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => navigate('terms')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {isHindi ? 'शर्तें' : 'Terms'}
            </button>
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {isHindi ? 'गोपनीयता' : 'Privacy'}
            </button>
            <button
              type="button"
              onClick={() => navigate('help')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {isHindi ? 'सहायता' : 'Help'}
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-20 space-y-10">
        {/* Clean Editorial Title + Search */}
        <section className="space-y-5">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isHindi ? 'कम्युनिटी दिशानिर्देश' : 'Community Guidelines'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {isHindi
                ? 'सोशलइंडिया पर वीडियो, क्लिप्स, कमेंट्स और पोस्ट के लिए सुरक्षा नियम।'
                : 'Clear standards for what is allowed across videos, Clips, comments, and live chat on SocialIndia.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isHindi ? 'नियम खोजें...' : 'Search guidelines...'}
                className="w-full h-10 pl-10 pr-8 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#16171a] text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {categories.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`si-chip-active px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/25'
                  }`}
                >
                  {isHindi ? cat.labelHi : cat.labelEn}
                </button>
              );
            })}
          </div>
        </section>

        {/* Core Rules Accordion */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isHindi ? 'मुख्य नियम' : 'Core rules'}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredRules.length} {isHindi ? 'विषय' : 'topics'}
            </span>
          </div>

          {filteredRules.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141519] p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {isHindi ? 'कोई नियम नहीं मिला।' : 'No matching guidelines found.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {isHindi ? 'सभी दिखाएं' : 'Show all rules'}
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141519] divide-y divide-slate-200 dark:divide-white/[0.08] overflow-hidden">
              {filteredRules.map((rule) => {
                const Icon = rule.icon;
                const isOpen = !!expandedIds[rule.id] || searchQuery.trim().length > 0;
                const doNots = isHindi ? rule.doNotHi : rule.doNotEn;
                const alloweds = isHindi ? rule.allowedHi : rule.allowedEn;

                return (
                  <div key={rule.id}>
                    <button
                      type="button"
                      onClick={() => toggleExpand(rule.id)}
                      aria-expanded={isOpen}
                      className="w-full px-4 sm:px-5 py-4 flex items-start justify-between gap-4 text-left hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <h3 className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white leading-snug">
                            {isHindi ? rule.titleHi : rule.titleEn}
                          </h3>
                          <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {isHindi ? rule.summaryHi : rule.summaryEn}
                          </p>
                        </div>
                      </div>

                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 mt-2 transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-slate-700 dark:text-slate-200' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="px-4 sm:px-5 pb-5 pt-2 sm:pl-[66px] grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-slate-100 dark:border-white/[0.05]">
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                            {isHindi ? 'अनुमति नहीं है' : 'Not allowed'}
                          </p>
                          <ul className="space-y-1.5">
                            {doNots.map((line, i) => (
                              <li
                                key={i}
                                className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2"
                              >
                                <X className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-1" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            {isHindi ? 'अनुमति है' : 'Allowed'}
                          </p>
                          <ul className="space-y-1.5">
                            {alloweds.map((line, i) => (
                              <li
                                key={i}
                                className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2"
                              >
                                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-1" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Enforcement */}
        <section className="space-y-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isHindi ? 'उल्लंघन पर कार्रवाई' : 'Enforcement'}
            </h2>
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
              {isHindi
                ? 'उल्लंघन की गंभीरता के आधार पर निम्न कार्रवाई की जा सकती है:'
                : 'Depending on severity and repeat history, we may take one of these actions:'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {enforcementSteps.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141519] p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-semibold text-slate-400">
                    {item.step}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Reporting & Appeals */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141519] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Flag className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>{isHindi ? 'रिपोर्ट कैसे करें' : 'Report a violation'}</span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {isHindi
                  ? 'किसी वीडियो, क्लिप या कमेंट पर रिपोर्ट विकल्प का उपयोग करें, या सीधे सुरक्षा रिपोर्ट भेजें।'
                  : 'Use the Report button on any video, Clip, or comment, or send details directly to our safety team.'}
              </p>
            </div>

            <div>
              <button
                type="button"
                onClick={() => navigate('feedback')}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/25 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
              >
                {isHindi ? 'सुरक्षा रिपोर्ट भेजें' : 'Submit a report'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141519] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Mail className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>{isHindi ? 'अपील और शिकायत' : 'Appeals & grievances'}</span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {isHindi
                  ? 'किसी निर्णय की समीक्षा के लिए socialindia.ib@gmail.com पर लिखें या शिकायत निवारण पेज खोलें।'
                  : 'If you believe an action was a mistake, email socialindia.ib@gmail.com or file a formal grievance.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('grievance')}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer transition-colors"
              >
                {isHindi ? 'शिकायत निवारण' : 'Grievance Redressal'}
              </button>
              <a
                href="mailto:socialindia.ib@gmail.com"
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/25 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
              >
                socialindia.ib@gmail.com
              </a>
            </div>
          </div>
        </section>

        {/* Minimal Footer */}
        <footer className="pt-6 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>SocialIndia</span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => navigate('terms')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {isHindi ? 'उपयोग की शर्तें' : 'Terms of Use'}
            </button>
            <button type="button" onClick={() => navigate('privacy')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {isHindi ? 'गोपनीयता नीति' : 'Privacy Policy'}
            </button>
            <button type="button" onClick={() => navigate('contact')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {isHindi ? 'संपर्क' : 'Contact'}
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
};
