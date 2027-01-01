const fs = require('fs');
const path = require('path');

const SITE_URL = 'https://socialindia.web.app';
const DEFAULT_IMAGE = `${SITE_URL}/socialindia-logo.png`;
const HOME_TITLE = 'SocialIndia – India’s Own Social Media & Video Platform';
const HOME_DESCRIPTION =
  'SocialIndia is India’s own social media platform. Watch videos, explore Clips, discover creators, share photos and videos, and connect and chat with people.';

const distDir = path.join(__dirname, '../dist');
const templatePath = path.join(distDir, 'index.html');

if (!fs.existsSync(templatePath)) {
  console.error('dist/index.html not found! Run vite build first.');
  process.exit(1);
}

const templateHtml = fs.readFileSync(templatePath, 'utf8');

let seedVideos = [];
const seedPath = path.join(__dirname, 'videos_seed.json');
if (fs.existsSync(seedPath)) {
  try {
    seedVideos = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  } catch (e) {
    console.warn('Could not read videos_seed.json for prerender:', e);
  }
}

function escapeHtml(str) {
  const s = typeof String.prototype.toWellFormed === 'function'
    ? String(str || '').toWellFormed()
    : String(str || '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanText(str) {
  const s = typeof String.prototype.toWellFormed === 'function'
    ? String(str || '').toWellFormed()
    : String(str || '');
  return s.replace(/\s+/g, ' ').trim();
}

function truncateDescription(raw, fallback) {
  const cleaned = cleanText(raw);
  if (!cleaned || /^watch on socialindia\.?$/i.test(cleaned)) return fallback;
  if (cleaned.length <= 158) return cleaned;
  return `${cleaned.slice(0, 155).trimEnd()}...`;
}

function toIsoDuration(seconds) {
  const s = Math.max(1, Math.round(Number(seconds) || 30));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  let out = 'PT';
  if (h > 0) out += `${h}H`;
  if (m > 0) out += `${m}M`;
  if (rem > 0 || (h === 0 && m === 0)) out += `${rem}S`;
  return out;
}

function toIsoUploadDate(dateStr) {
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
  } catch (_) {}
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const sharedNavHtml = `
  <header style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-bottom:16px;margin-bottom:24px;border-bottom:1px solid #e2e8f0;">
    <a href="/" style="font-size:20px;font-weight:800;color:#2563eb;text-decoration:none;">SocialIndia</a>
    <nav aria-label="Primary navigation" style="display:flex;flex-wrap:wrap;gap:14px;font-size:14px;font-weight:600;">
      <a href="/" style="color:#0f172a;text-decoration:none;">Home</a>
      <a href="/trending" style="color:#0f172a;text-decoration:none;">Trending</a>
      <a href="/clips" style="color:#0f172a;text-decoration:none;">Clips</a>
      <a href="/explore" style="color:#0f172a;text-decoration:none;">Community</a>
      <a href="/about" style="color:#0f172a;text-decoration:none;">About</a>
      <a href="/faq" style="color:#0f172a;text-decoration:none;">FAQ</a>
      <a href="/downloads" style="color:#0f172a;text-decoration:none;">Downloads</a>
    </nav>
  </header>
`;

const sharedFooterHtml = `
  <footer style="margin-top:44px;padding-top:24px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;">
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:20px;margin-bottom:20px;">
      <div>
        <strong style="display:block;margin-bottom:8px;color:#0f172a;">Platform</strong>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <a href="/" style="color:#2563eb;text-decoration:none;">Home</a>
          <a href="/trending" style="color:#2563eb;text-decoration:none;">Trending Videos</a>
          <a href="/clips" style="color:#2563eb;text-decoration:none;">Clips &amp; Shorts</a>
          <a href="/explore" style="color:#2563eb;text-decoration:none;">Community</a>
          <a href="/search" style="color:#2563eb;text-decoration:none;">Search</a>
          <a href="/studio" style="color:#2563eb;text-decoration:none;">Creator Studio</a>
        </div>
      </div>
      <div>
        <strong style="display:block;margin-bottom:8px;color:#0f172a;">Library</strong>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <a href="/downloads" style="color:#2563eb;text-decoration:none;">Offline Downloads</a>
        </div>
      </div>
      <div>
        <strong style="display:block;margin-bottom:8px;color:#0f172a;">Support &amp; Company</strong>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <a href="/about" style="color:#2563eb;text-decoration:none;">About SocialIndia</a>
          <a href="/faq" style="color:#2563eb;text-decoration:none;">FAQ</a>
          <a href="/help" style="color:#2563eb;text-decoration:none;">Help Center</a>
          <a href="/contact" style="color:#2563eb;text-decoration:none;">Contact Us</a>
          <a href="/grievance" style="color:#2563eb;text-decoration:none;">Grievance Redressal</a>
        </div>
      </div>
      <div>
        <strong style="display:block;margin-bottom:8px;color:#0f172a;">Legal &amp; Safety</strong>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <a href="/privacy" style="color:#2563eb;text-decoration:none;">Privacy Policy</a>
          <a href="/terms" style="color:#2563eb;text-decoration:none;">Terms of Service</a>
          <a href="/guidelines" style="color:#2563eb;text-decoration:none;">Community Guidelines</a>
          <a href="/delete-account" style="color:#2563eb;text-decoration:none;">Delete Account</a>
        </div>
      </div>
    </div>
    <p>&copy; ${new Date().getFullYear()} SocialIndia. Built by Bharat. Contact: socialindia.ib@gmail.com</p>
  </footer>
`;

const isQualitySeedVideo = (v) => {
  if (!v || !v.videoId || !v.title) return false;
  const t = cleanText(v.title);
  if (t.length < 6) return false;
  if (/^\d+$/.test(t)) return false;
  if (/^(check|test|testing|demo|sample)$/i.test(t)) return false;
  if (/64ce2ae8e3535d266be88a/i.test(t)) return false;
  return true;
};

const qualitySeedVideos = seedVideos.filter(isQualitySeedVideo);

function renderVideoLinkItems(list) {
  return list
    .map(v => {
      const url = v.isShort ? `/clips/${v.videoId}` : `/watch/${v.videoId}`;
      return `<li><a href="${escapeHtml(url)}" style="color:#2563eb;text-decoration:none;font-weight:600;">${escapeHtml(cleanText(v.title))}</a></li>`;
    })
    .join('\n');
}

const featuredVideosHtml = renderVideoLinkItems(qualitySeedVideos.slice(0, 24));
const allLongVideosHtml = renderVideoLinkItems(qualitySeedVideos.filter(v => !v.isShort));
const allClipsHtml = renderVideoLinkItems(qualitySeedVideos.filter(v => v.isShort));

const pages = [
  {
    path: 'about',
    title: 'About SocialIndia – India’s Own Social Platform',
    description: 'Learn about SocialIndia, built by Bharat for Indian creators and communities to watch videos, explore Clips, share photos, and connect.',
    schema: {
      '@type': 'AboutPage',
      'name': 'About SocialIndia',
      'url': `${SITE_URL}/about`,
      'description': 'Learn about SocialIndia, built by Bharat for Indian creators and communities.'
    },
    heading: 'About SocialIndia · Built by Bharat.',
    content: `
      <p>SocialIndia is India’s own social media and video platform where people watch videos, explore Clips, discover creators, share photos and videos, and connect and chat with people across Bharat.</p>
      <p>Our goal is to provide an independent, fast, and creator-first digital platform built for Indian users, regional languages, and local communities.</p>
      <h2>What You Can Do on SocialIndia</h2>
      <ul>
        <li>Watch long-form videos and explore vertical <a href="/clips">SocialIndia Clips</a> in high definition.</li>
        <li>Share photos, updates, and polls in the <a href="/explore">Community Feed</a>.</li>
        <li>Build your channel and track earnings in <a href="/studio">Creator Studio</a>.</li>
        <li>Save videos to watch offline anytime in <a href="/downloads">Downloads</a>.</li>
      </ul>
      <h2>Founder &amp; Contact</h2>
      <p>Gaurav Saini, Founder – SocialIndia.</p>
      <p>General inquiries &amp; support: socialindia.ib@gmail.com · India</p>
    `
  },
  {
    path: 'explore',
    title: 'Explore – Posts, Photos & Polls – SocialIndia',
    description: 'Explore photos, updates, videos, and polls on SocialIndia. Follow creators, join discussions, and connect with people across India.',
    schema: {
      '@type': 'CollectionPage',
      'name': 'SocialIndia Explore Feed',
      'url': `${SITE_URL}/explore`,
      'description': 'Explore photos, posts, creator updates, and interactive discussions on SocialIndia.'
    },
    heading: 'Explore SocialIndia Posts, Photos & Discussions',
    content: `
      <p>Connect with creators, educators, artists, and communities across India. Explore photos, status updates, video previews, and interactive polls on SocialIndia.</p>
      <h2>What Happens on SocialIndia Explore</h2>
      <ul>
        <li><strong>Creator Announcements:</strong> Get early previews of upcoming videos, live broadcasts, and behind-the-scenes photos directly from channels you follow.</li>
        <li><strong>Interactive Polls &amp; Discussions:</strong> Vote on community polls, share feedback in comment threads, and connect with viewers who share your interests.</li>
        <li><strong>Regional &amp; Cultural Conversations:</strong> Discover trending topics across Indian cities, languages, entertainment, technology, and cricket.</li>
      </ul>
      <h2>Safe &amp; Welcoming Community Standards</h2>
      <p>Every member contributes to making SocialIndia respectful and constructive. Visit <a href="/trending">Trending Videos</a> and <a href="/clips">SocialIndia Clips</a>.</p>
    `
  },
  {
    path: 'trending',
    title: 'Trending Videos & Clips in India – SocialIndia',
    description: 'Watch trending videos, viral Clips, music, entertainment, and top Indian creators across SocialIndia today.',
    schema: {
      '@type': 'CollectionPage',
      'name': 'Trending Videos & Clips – SocialIndia',
      'url': `${SITE_URL}/trending`,
      'description': 'Watch trending videos and viral Clips across India on SocialIndia.'
    },
    heading: 'Trending Videos & Viral Creators in India',
    content: `
      <p>Watch what India is watching right now. Explore trending videos and Clips across entertainment, music, comedy, technology, news commentary, and regional culture.</p>
      ${allLongVideosHtml ? `<h2>All Trending &amp; Featured Videos on SocialIndia</h2><ul>${allLongVideosHtml}</ul>` : ''}
      <p>Looking for fast vertical clips? Explore <a href="/clips">SocialIndia Clips</a> or <a href="/search">search all channels and videos</a>.</p>
    `
  },
  {
    path: 'clips',
    aliases: ['shorts'],
    title: 'Explore Clips & Short Videos – SocialIndia',
    description: 'Explore fast, entertaining Clips and short videos on SocialIndia. Watch Indian creators, like, comment, and share moments across Bharat.',
    schema: {
      '@type': 'CollectionPage',
      'name': 'SocialIndia Clips & Shorts',
      'url': `${SITE_URL}/clips`,
      'description': 'Explore viral Clips and short videos from Indian creators on SocialIndia.'
    },
    heading: 'SocialIndia Clips – Explore Short Videos',
    content: `
      <p>Explore vertical Clips and short videos from Indian creators. Watch comedy skits, news explainers, music clips, devotionals, sports highlights, and daily moments in a fast swipeable player built for Bharat.</p>
      ${allClipsHtml ? `<h2>Popular &amp; Recent Clips on SocialIndia</h2><ul>${allClipsHtml}</ul>` : ''}
      <h2>Why Watch &amp; Create Clips on SocialIndia</h2>
      <ul>
        <li><strong>Fast Adaptive Playback:</strong> Smooth vertical streaming engineered for Indian mobile data networks as well as desktop browsers.</li>
        <li><strong>Full Creator Engagement:</strong> Like, comment, save for offline viewing, share links, and follow your favorite creators in one tap.</li>
        <li><strong>Built-In Sounds &amp; Creator Studio:</strong> Upload vertical Clips with background tracks via <a href="/studio">Creator Studio</a> and grow your audience organically.</li>
        <li><strong>Reward Points &amp; Milestones:</strong> Active creators and viewers earn engagement points and can unlock monetization as their channel grows.</li>
      </ul>
      <p>Want to watch full-length uploads? Visit <a href="/trending">Trending Videos</a> or view saved videos in <a href="/downloads">Downloads</a>.</p>
    `
  },
  {
    path: 'faq',
    title: 'Frequently Asked Questions (FAQ) – SocialIndia',
    description: 'Find answers about SocialIndia reward points, wallet balance, creator monetization, video and Clip uploads, and account safety.',
    schema: {
      '@type': 'FAQPage',
      'mainEntity': [
        {
          '@type': 'Question',
          'name': 'How do I earn points on SocialIndia?',
          'acceptedAnswer': {
            '@type': 'Answer',
            'text': 'You earn points organically by engaging: watching videos (+2 points), liking videos and Clips (+5 points), commenting (+10 points), and uploading new videos (+20 points).'
          }
        },
        {
          '@type': 'Question',
          'name': 'How do I convert points into wallet balance?',
          'acceptedAnswer': {
            '@type': 'Answer',
            'text': 'You can convert accumulated points directly into wallet cash balance (INR) from the Wallet or Reward Points section in your profile settings.'
          }
        },
        {
          '@type': 'Question',
          'name': 'How do I unlock monetization on SocialIndia?',
          'acceptedAnswer': {
            '@type': 'Answer',
            'text': 'Monetization unlocks when your channel reaches 500 followers plus either 1,000 valid watch hours in the last 12 months or 1,000,000 valid Clips views in the last 90 days (subject to original content and platform review).'
          }
        },
        {
          '@type': 'Question',
          'name': 'Is SocialIndia free to use?',
          'acceptedAnswer': {
            '@type': 'Answer',
            'text': 'Yes! Watching videos, exploring Clips, sharing photos and videos, and chatting with people on SocialIndia is completely free for all users.'
          }
        }
      ]
    },
    heading: 'Frequently Asked Questions (FAQ)',
    content: `
      <p>Find clear answers about using SocialIndia, creator monetization, reward points, mobile downloads, and account safety.</p>
      <h2>How do I earn points on SocialIndia?</h2>
      <p>You earn points organically by engaging with the platform: watching videos, liking videos and Clips, commenting on creator posts, and publishing new videos.</p>
      <h2>How do I convert points into wallet balance?</h2>
      <p>You can convert accumulated reward points into wallet balance directly from the Wallet or Reward Points section inside your account settings.</p>
      <h2>How do I unlock creator monetization?</h2>
      <p>Monetization unlocks when your channel reaches 500 followers plus either 1,000 valid watch hours in the last 12 months or 1,000,000 valid Clips views in the last 90 days (subject to original content and platform review). Manage your channel in <a href="/studio">Creator Studio</a>.</p>
      <h2>Is SocialIndia free to use?</h2>
      <p>Yes. Watching videos, exploring Clips, sharing photos and videos, and chatting with people are completely free for all users.</p>
      <p>Need more assistance? Visit the <a href="/help">Help Center</a> or <a href="/contact">Contact Us</a>.</p>
    `
  },
  {
    path: 'contact',
    title: 'Contact Us – SocialIndia Support',
    description: 'Contact SocialIndia for general support, creator questions, feedback, partnerships, and platform inquiries.',
    schema: {
      '@type': 'ContactPage',
      'name': 'Contact SocialIndia',
      'url': `${SITE_URL}/contact`,
      'description': 'Contact SocialIndia for general support and inquiries.'
    },
    heading: 'Contact SocialIndia',
    content: `
      <p>Reach out to SocialIndia for general customer support, creator channel questions, brand sponsorships, technical feedback, and platform partnership inquiries across India.</p>
      <h2>Direct Email Support</h2>
      <p>Official Support Email: <a href="mailto:socialindia.ib@gmail.com">socialindia.ib@gmail.com</a>. Please include your registered username or channel handle so our support team can assist you faster.</p>
      <h2>Specialized Support &amp; Policy Channels</h2>
      <ul>
        <li><strong>Common Questions:</strong> Browse answers about uploads, points, monetization, and accounts in our <a href="/faq">FAQ</a> and <a href="/help">Help Center</a>.</li>
        <li><strong>Formal Grievances &amp; Takedowns:</strong> For copyright notices, privacy requests, or safety complaints, submit the <a href="/grievance">Grievance Redressal</a> form to generate a complaint tracking ID.</li>
      </ul>
    `
  },
  {
    path: 'grievance',
    title: 'Grievance Redressal & Support – SocialIndia',
    description: 'Submit a formal content, privacy, or safety grievance to the SocialIndia Grievance & Support Team and receive a tracking ID.',
    schema: {
      '@type': 'ContactPage',
      'name': 'Grievance Redressal & Support – SocialIndia',
      'url': `${SITE_URL}/grievance`
    },
    heading: 'Grievance Redressal & Support',
    content: `
      <p>SocialIndia provides a structured Grievance Redressal mechanism for users, creators, and copyright holders to report content violations, impersonation, privacy concerns, or account disputes.</p>
      <h2>How Grievance Tracking Works</h2>
      <p>When you submit a formal report through the Grievance Redressal form, the system records your complaint in our moderation queue and generates a unique tracking ID on screen. Save your tracking ID for follow-up communication with the SocialIndia Grievance &amp; Support Team at <a href="mailto:socialindia.ib@gmail.com">socialindia.ib@gmail.com</a>.</p>
      <h2>Categories Covered Under Grievance Redressal</h2>
      <ul>
        <li>Copyright and intellectual property infringement claims with original proof of ownership.</li>
        <li>Harassment, impersonation, privacy leaks, or non-consensual content reports.</li>
        <li>Account suspension appeals and monetization or payout review requests.</li>
      </ul>
      <p>Before submitting, please review our <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms of Service</a>.</p>
    `
  },
  {
    path: 'downloads',
    title: 'Offline Downloads – SocialIndia',
    description: 'Access your saved videos and Clips offline anytime in the SocialIndia Downloads library.',
    schema: {
      '@type': 'WebPage',
      'name': 'SocialIndia Offline Downloads',
      'url': `${SITE_URL}/downloads`
    },
    heading: 'Offline Downloads Library',
    content: `
      <p>Access your personal offline Downloads library to watch saved videos and Clips anytime, even without an active internet connection.</p>
      <h2>Offline Library Features</h2>
      <ul>
        <li><strong>Offline Video &amp; Clips Vault:</strong> Save videos locally on your device so you can watch them smoothly while traveling or on low connectivity.</li>
        <li><strong>Create &amp; Connect:</strong> Upload Clips, post in the <a href="/explore">Community Feed</a>, and message creators or friends directly.</li>
      </ul>
      <p>Need help managing offline downloads? Visit our <a href="/help">Help Center</a>, read our <a href="/faq">FAQ</a>, or explore <a href="/trending">Trending Videos</a>.</p>
    `
  },
  {
    path: 'guidelines',
    title: 'Community Guidelines & Safety – SocialIndia',
    description: 'Read SocialIndia Community Guidelines on respectful conduct, copyright, originality, and keeping the platform safe for everyone.',
    schema: {
      '@type': 'WebPage',
      'name': 'SocialIndia Community Guidelines',
      'url': `${SITE_URL}/guidelines`
    },
    heading: 'SocialIndia Community Guidelines & Content Safety',
    content: `
      <p>SocialIndia is built for creators and viewers across Bharat to share knowledge, entertainment, culture, and discussions safely. These Community Guidelines apply to all videos, Clips, thumbnails, titles, comments, community posts, and direct messages on the platform.</p>
      <h2>Core Safety &amp; Content Pillars</h2>
      <ul>
        <li><strong>Respect &amp; Anti-Harassment:</strong> Hate speech, caste or religious slurs, bullying, threats, doxxing, and targeted harassment are strictly prohibited.</li>
        <li><strong>Copyright &amp; Originality:</strong> Only upload videos, audio tracks, images, and thumbnails that you created or hold valid rights to distribute.</li>
        <li><strong>Zero Tolerance for Harmful Content:</strong> Child exploitation, graphic violence, self-harm promotion, and illegal activities result in immediate removal and permanent account bans.</li>
        <li><strong>No Spam, Scams, or Fake Engagement:</strong> Deceptive metadata, phishing links, impersonation, and artificial view/follower manipulation are not permitted.</li>
      </ul>
      <h2>Reporting &amp; Enforcement</h2>
      <p>Use the report option on any video, comment, or profile, or file a formal complaint via <a href="/grievance">Grievance Redressal</a>. Also review our <a href="/terms">Terms of Service</a> and <a href="/privacy">Privacy Policy</a>.</p>
    `
  },
  {
    path: 'help',
    title: 'Help Center & Guides – SocialIndia',
    description: 'Get help with your SocialIndia account, video and Clip uploads, community posts, Creator Studio, and monetization.',
    schema: {
      '@type': 'WebPage',
      'name': 'SocialIndia Help Center',
      'url': `${SITE_URL}/help`
    },
    heading: 'SocialIndia Help Center & Guides',
    content: `
      <p>Welcome to the SocialIndia Help Center. Find step-by-step guidance for uploading videos and Clips, customizing your channel, saving offline downloads, earning reward points, and enabling creator monetization.</p>
      <h2>Popular Help Topics</h2>
      <ul>
        <li><strong>Uploading Videos &amp; Clips:</strong> Upload MP4 or WebM videos, set custom thumbnails, write clear titles and descriptions, and publish from <a href="/studio">Creator Studio</a>.</li>
        <li><strong>Monetization &amp; Reward Points:</strong> Learn how views, likes, comments, and follower milestones unlock wallet conversion and UPI payouts in our <a href="/faq">FAQ</a>.</li>
        <li><strong>Channel Verification (Blue Tick):</strong> Submit your creator details from account settings to request official channel verification.</li>
        <li><strong>Account Safety &amp; Privacy:</strong> Understand how your account credentials and personal data are protected in our <a href="/privacy">Privacy Policy</a>.</li>
      </ul>
      <p>Still need help? Reach out directly via <a href="/contact">Contact Us</a> or file a formal ticket through <a href="/grievance">Grievance Redressal</a>.</p>
    `
  },
  {
    path: 'privacy',
    title: 'Privacy Policy – SocialIndia',
    description: 'Read the SocialIndia Privacy Policy to learn how account, video, community, and messaging data is processed and protected.',
    schema: {
      '@type': 'WebPage',
      'name': 'SocialIndia Privacy Policy',
      'url': `${SITE_URL}/privacy`
    },
    heading: 'SocialIndia Privacy Policy',
    content: `
      <p>This Privacy Policy explains what information SocialIndia collects, how it is used to operate video streaming, Clips, community discussions, messaging, and creator accounts, and how you can control your personal data.</p>
      <h2>Information We Process</h2>
      <ul>
        <li><strong>Account &amp; Profile Details:</strong> Display name, handle, email address, profile photo, and channel preferences stored securely via Firebase Authentication and Cloud Firestore.</li>
        <li><strong>Creator Content &amp; Interactions:</strong> Videos, Clips, thumbnails, community posts, comments, likes, and subscriptions published on the platform.</li>
        <li><strong>Device &amp; Offline Storage:</strong> Offline downloads and playback preferences saved locally in your browser so features work reliably on slow or offline connections.</li>
      </ul>
      <h2>Data Security &amp; Your Rights</h2>
      <p>We never sell personal data to third-party brokers. You can manage profile details from your settings or contact <a href="mailto:socialindia.ib@gmail.com">socialindia.ib@gmail.com</a> for data access, correction, or account deletion requests. Formal privacy complaints may also be raised through <a href="/grievance">Grievance Redressal</a>.</p>
    `
  },
  {
    path: 'terms',
    title: 'Terms of Service – SocialIndia',
    description: 'Review the SocialIndia Terms of Service covering user content, creator responsibilities, prohibited conduct, and account rules.',
    schema: {
      '@type': 'WebPage',
      'name': 'SocialIndia Terms of Service',
      'url': `${SITE_URL}/terms`
    },
    heading: 'SocialIndia Terms of Service',
    content: `
      <p>Welcome to SocialIndia. By creating an account or accessing our website and mobile application, you agree to these Terms of Service alongside our <a href="/privacy">Privacy Policy</a>.</p>
      <h2>User Content &amp; Intellectual Property</h2>
      <p>You retain full ownership of the original videos, Clips, photos, captions, and posts you upload to SocialIndia. By publishing content publicly, you grant SocialIndia a non-exclusive license to host, stream, format thumbnails, and display your content to viewers across the platform.</p>
      <h2>Creator Accounts, Monetization &amp; Conduct</h2>
      <ul>
        <li>You are responsible for safeguarding your login credentials and ensuring uploaded content complies with applicable Indian laws and copyright rules.</li>
        <li>Monetization rewards and UPI payouts require authentic engagement; artificial clicks, bot traffic, or spam violate these terms.</li>
        <li>SocialIndia reserves the right to remove policy-violating content or restrict accounts involved in abuse or fraud.</li>
      </ul>
      <p>Appeals and formal notices can be filed through <a href="/grievance">Grievance Redressal</a> or by emailing <a href="mailto:socialindia.ib@gmail.com">socialindia.ib@gmail.com</a>.</p>
    `
  },
  {
    path: 'search',
    title: 'Search Videos, Clips & Creators – SocialIndia',
    description: 'Search videos, viral Clips, creator channels, community posts, and trending hashtags across India on SocialIndia.',
    schema: {
      '@type': 'SearchResultsPage',
      'name': 'Search – SocialIndia',
      'url': `${SITE_URL}/search`
    },
    heading: 'Search SocialIndia Videos, Clips & Creators',
    content: `
      <p>Search across trending Indian videos, viral Clips, creator channels, music, news analysis, and community hashtags on SocialIndia.</p>
      <h2>Popular Discovery Sections</h2>
      <ul>
        <li>Browse <a href="/trending">Trending Videos</a> across India.</li>
        <li>Explore quick vertical clips in <a href="/clips">SocialIndia Clips</a>.</li>
        <li>Share photos, polls, and discussions in <a href="/explore">Community</a>.</li>
      </ul>
      ${featuredVideosHtml ? `<h2>Featured Videos</h2><ul>${featuredVideosHtml}</ul>` : ''}
    `
  },
  {
    path: 'studio',
    title: 'Creator Studio – Upload & Grow on SocialIndia',
    description: 'Upload videos and Clips, manage your channel, view analytics, and track monetization milestones in SocialIndia Creator Studio.',
    schema: {
      '@type': 'WebPage',
      'name': 'SocialIndia Creator Studio',
      'url': `${SITE_URL}/studio`
    },
    heading: 'SocialIndia Creator Studio',
    content: `
      <p>SocialIndia Creator Studio is the dedicated publishing and analytics workspace for Indian creators to upload long-form videos and vertical Clips, manage comments, grow followers, and track monetization milestones.</p>
      <h2>What You Can Manage in Creator Studio</h2>
      <ul>
        <li><strong>Video &amp; Clips Publishing:</strong> Upload high-definition videos and vertical Clips with custom thumbnails, SEO-friendly titles, descriptions, categories, and tags.</li>
        <li><strong>Audience &amp; Engagement Analytics:</strong> Monitor video views, likes, comments, shares, and follower growth in real time.</li>
        <li><strong>Monetization &amp; Payouts:</strong> Track progress toward 500 followers plus either 1,000 valid watch hours (12 months) or 1,000,000 valid Clips views (90 days), and manage UPI withdrawal requests.</li>
        <li><strong>Captions &amp; Sound Library:</strong> Enhance accessibility and creativity with subtitles and curated background audio tracks.</li>
      </ul>
      <p>Need tips on getting started? Read our <a href="/faq">FAQ</a> or browse the <a href="/help">Help Center</a>.</p>
    `
  },
  {
    path: 'delete-account',
    title: 'Delete Account & Data – SocialIndia',
    description: 'Learn how to permanently delete your SocialIndia account and associated data directly in the app or via email request.',
    schema: {
      '@type': 'WebPage',
      'name': 'Delete Account & Data – SocialIndia',
      'url': `${SITE_URL}/delete-account`,
      'description': 'Instructions to permanently delete your SocialIndia account and personal data.'
    },
    heading: 'Delete Your SocialIndia Account & Data',
    content: `
      <p>You can permanently delete your SocialIndia account and associated personal data at any time. Account deletion is immediate when initiated inside the app and irreversible.</p>
      <h2>Option 1: Delete Directly Inside SocialIndia</h2>
      <ol>
        <li>Sign in to your SocialIndia account on the Android app or website.</li>
        <li>Open <strong>Settings</strong> &rarr; <strong>Delete Account</strong>.</li>
        <li>Confirm your request and follow the verification prompt to permanently remove your profile, posts, videos, Clips, comments, and saved preferences.</li>
      </ol>
      <h2>Option 2: Request Deletion Without Signing In</h2>
      <p>If you cannot access your account, email <a href="mailto:socialindia.ib@gmail.com?subject=SocialIndia%20Account%20Deletion%20Request">socialindia.ib@gmail.com</a> from your registered email address with your channel handle (<code>@username</code>) and the subject <em>SocialIndia Account Deletion Request</em>. We process verified requests promptly.</p>
      <h2>What Data Is Deleted</h2>
      <ul>
        <li>Account credentials, profile details, avatar, banner, and channel settings.</li>
        <li>Uploaded videos, Clips, community posts, comments, likes, and follows.</li>
        <li>Limited records required for legal compliance, fraud prevention, or active grievance disputes may be retained briefly as described in our <a href="/privacy">Privacy Policy</a>.</li>
      </ul>
      <p>For questions, visit <a href="/contact">Contact Us</a> or <a href="/grievance">Grievance Redressal</a>.</p>
    `
  }
];

function buildSubpageJsonLd(schemaNode, breadcrumbItems) {
  const graph = [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      'name': 'SocialIndia',
      'url': `${SITE_URL}/`,
      'logo': {
        '@type': 'ImageObject',
        'url': `${SITE_URL}/socialindia-icon.png`,
        'width': 1024,
        'height': 1024
      },
      'founder': {
        '@type': 'Person',
        'name': 'Gaurav Saini'
      },
      'areaServed': {
        '@type': 'Country',
        'name': 'India'
      }
    }
  ];

  if (breadcrumbItems && breadcrumbItems.length > 0) {
    graph.push({
      '@type': 'BreadcrumbList',
      'itemListElement': breadcrumbItems.map((item, idx) => ({
        '@type': 'ListItem',
        'position': idx + 1,
        'name': item.name,
        'item': item.url
      }))
    });
  }

  if (schemaNode) {
    graph.push({
      'inLanguage': 'en-IN',
      'isPartOf': { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, 'url': `${SITE_URL}/`, 'name': 'SocialIndia' },
      ...schemaNode
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph
  };
}

function applyMetaAndRoot(html, { title, description, pageUrl, canonicalUrl, ogType, image, imageAlt, robots, jsonLdObject, heading, content }) {
  let out = html;
  const resolvedCanonical = canonicalUrl || pageUrl;
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(image || DEFAULT_IMAGE);
  const safeImageAlt = escapeHtml(imageAlt || title);
  const safeOgType = escapeHtml(ogType || 'website');

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${resolvedCanonical}" />`);
  out = out.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${safeDesc}" />`);
  if (robots) {
    out = out.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, `<meta name="robots" content="${robots}" />`);
    const googlebotValue = /noindex/i.test(robots)
      ? robots
      : `${robots}, max-snippet:-1, max-image-preview:large, max-video-preview:-1`;
    if (/<meta\s+name="googlebot"\s+content="[^"]*"\s*\/?>/i.test(out)) {
      out = out.replace(/<meta\s+name="googlebot"\s+content="[^"]*"\s*\/?>/i, `<meta name="googlebot" content="${googlebotValue}" />`);
    }
  }
  out = out.replace(/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:type" content="${safeOgType}" />`);
  out = out.replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${resolvedCanonical}" />`);
  out = out.replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${safeImage}" />`);
  out = out.replace(/<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:secure_url" content="${safeImage}" />`);
  out = out.replace(/<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:alt" content="${safeImageAlt}" />`);

  out = out.replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${safeImage}" />`);
  out = out.replace(/<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image:alt" content="${safeImageAlt}" />`);

  if (jsonLdObject === null) {
    out = out.replace(/\s*<!--\s*SEO_JSON_LD_START\s*-->[\s\S]*?<!--\s*SEO_JSON_LD_END\s*-->/i, '');
  } else if (jsonLdObject) {
    const schemaBlock = `<!-- SEO_JSON_LD_START -->\n    <script type="application/ld+json">\n${JSON.stringify(jsonLdObject, null, 2)}\n    </script>\n    <!-- SEO_JSON_LD_END -->`;
    if (/<!--\s*SEO_JSON_LD_START\s*-->[\s\S]*?<!--\s*SEO_JSON_LD_END\s*-->/.test(out)) {
      out = out.replace(/<!--\s*SEO_JSON_LD_START\s*-->[\s\S]*?<!--\s*SEO_JSON_LD_END\s*-->/, schemaBlock);
    } else {
      out = out.replace('</head>', `    ${schemaBlock}\n  </head>`);
    }
  }

function replaceRootContainer(html, replacement) {
  const openTag = '<div id="root">';
  const startIdx = html.indexOf(openTag);
  if (startIdx === -1) {
    throw new Error('Could not find <div id="root"> in dist/index.html during prerender.');
  }

  let depth = 0;
  let pos = startIdx;
  while (pos < html.length) {
    const nextOpen = html.indexOf('<div', pos);
    const nextClose = html.indexOf('</div>', pos);
    if (nextClose === -1) {
      throw new Error('Unclosed <div id="root"> in dist/index.html during prerender.');
    }
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const afterChar = html[nextOpen + 4];
      if (!afterChar || /[\s>/]/.test(afterChar)) {
        depth++;
      }
      pos = nextOpen + 4;
    } else {
      depth--;
      if (depth === 0) {
        const endIdx = nextClose + '</div>'.length;
        return html.slice(0, startIdx) + replacement + html.slice(endIdx);
      }
      pos = nextClose + '</div>'.length;
    }
  }

  throw new Error('Failed to match closing tag for <div id="root"> during prerender.');
}

  const semanticRoot = `
    <div id="root">
      <style>
        #si-ssr-shell{max-width:980px;margin:0 auto;padding:24px;font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;color:#0f172a;background:#ffffff;min-height:100dvh}
        #si-ssr-shell a{color:#2563eb;text-decoration:none}
        #si-ssr-shell h1{font-size:28px;font-weight:800;color:#0f172a;margin:0 0 14px}
        #si-ssr-shell h2{font-size:20px;font-weight:700;color:#0f172a;margin:24px 0 10px}
        #si-ssr-body{font-size:15px;line-height:1.75;color:#334155}
        html.dark #si-ssr-shell{background:#0f0f0f;color:#f1f1f1}
        html.dark #si-ssr-shell h1,html.dark #si-ssr-shell h2,html.dark #si-ssr-shell strong{color:#f1f1f1}
        html.dark #si-ssr-shell nav a{color:#e2e8f0}
        html.dark #si-ssr-shell a{color:#60a5fa}
        html.dark #si-ssr-shell header,html.dark #si-ssr-shell footer{border-color:#262626}
        html.dark #si-ssr-body,html.dark #si-ssr-shell footer{color:#cbd5e1}
      </style>
      <div id="si-ssr-shell">
        ${sharedNavHtml}
        <main>
          <h1>${escapeHtml(heading)}</h1>
          <div id="si-ssr-body">
            ${content}
          </div>
        </main>
        ${sharedFooterHtml}
      </div>
    </div>
  `.trim();

  out = replaceRootContainer(out, semanticRoot);
  return out;
}

// 1. Prerender semantic crawlable shell on Homepage (dist/index.html) preserving the full homepage @graph JSON-LD
const homepageHtml = applyMetaAndRoot(templateHtml, {
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  pageUrl: `${SITE_URL}/`,
  heading: HOME_TITLE,
  content: `
    <p><strong>SocialIndia</strong> is India’s own social media platform. Watch videos, explore <a href="/clips">Clips</a>, discover creators, share photos and videos in the <a href="/explore">Community</a>, and connect and chat with people across Bharat.</p>
    <p>Explore <a href="/trending">trending videos</a>, swipe through <a href="/clips">SocialIndia Clips</a>, join <a href="/explore">community posts and polls</a>, or download the <a href="/downloads">SocialIndia mobile app</a>.</p>
    ${featuredVideosHtml ? `<h2>Trending &amp; Featured Videos on SocialIndia</h2><ul>${featuredVideosHtml}</ul>` : ''}
  `
});
fs.writeFileSync(templatePath, homepageHtml, 'utf8');

// 2. Prerender all static/public routes with clean page-specific JSON-LD
let generatedCount = 0;
for (const p of pages) {
  const pageUrl = `${SITE_URL}/${p.path}`;
  const targetDir = path.join(distDir, p.path);
  fs.mkdirSync(targetDir, { recursive: true });

  const jsonLdObject = buildSubpageJsonLd(p.schema, [
    { name: 'Home', url: `${SITE_URL}/` },
    { name: p.heading, url: pageUrl }
  ]);

  const pageHtml = applyMetaAndRoot(templateHtml, {
    title: p.title,
    description: p.description,
    pageUrl,
    canonicalUrl: pageUrl,
    jsonLdObject,
    heading: p.heading,
    content: p.content
  });

  fs.writeFileSync(path.join(targetDir, 'index.html'), pageHtml, 'utf8');
  generatedCount++;

  if (Array.isArray(p.aliases)) {
    for (const aliasPath of p.aliases) {
      const aliasDir = path.join(distDir, aliasPath);
      fs.mkdirSync(aliasDir, { recursive: true });
      fs.writeFileSync(path.join(aliasDir, 'index.html'), pageHtml, 'utf8');
      generatedCount++;
    }
  }
}

// 3. Prerender all public watch and clips routes from videos_seed.json (with /shorts alias pointing canonical to /clips)
let videoPrerenderCount = 0;
for (const v of seedVideos) {
  if (!v || !v.videoId || !v.title) continue;
  const routeSegment = v.isShort ? 'clips' : 'watch';
  const pageUrl = `${SITE_URL}/${routeSegment}/${v.videoId}`;
  const targetDir = path.join(distDir, routeSegment, v.videoId);
  fs.mkdirSync(targetDir, { recursive: true });

  const cleanTitle = cleanText(v.title);
  const pageTitle = v.isShort
    ? `${cleanTitle.slice(0, 70)} | Clips - SocialIndia`
    : `${cleanTitle.slice(0, 75)} - SocialIndia`;
  const pageDesc = truncateDescription(
    v.description,
    `Watch "${cleanTitle}" on SocialIndia, India’s own social media and video platform.`
  );
  const thumbUrl = v.thumbnailUrl || DEFAULT_IMAGE;

  const rawVideoUrl = String(v.videoUrl || '').trim();
  const driveFileMatch = rawVideoUrl.match(/https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const driveOpenMatch = rawVideoUrl.match(/https?:\/\/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
  const ytMatch = rawVideoUrl.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i);
  const isNonDirectUrl = Boolean(driveFileMatch || driveOpenMatch || ytMatch);
  const resolvedEmbedUrl = driveFileMatch
    ? `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`
    : driveOpenMatch
      ? `https://drive.google.com/file/d/${driveOpenMatch[1]}/preview`
      : ytMatch
        ? `https://www.youtube.com/embed/${ytMatch[1]}`
        : pageUrl;

  const videoSchema = {
    '@type': 'VideoObject',
    'name': cleanTitle,
    'description': cleanText(v.description) || pageDesc,
    'thumbnailUrl': [thumbUrl],
    'uploadDate': toIsoUploadDate(v.createdAt),
    'duration': toIsoDuration(v.duration),
    ...(!isNonDirectUrl && rawVideoUrl ? { 'contentUrl': rawVideoUrl } : {}),
    'embedUrl': resolvedEmbedUrl,
    'publisher': { '@id': `${SITE_URL}/#organization` }
  };

  const jsonLdObject = buildSubpageJsonLd(videoSchema, [
    { name: 'Home', url: `${SITE_URL}/` },
    { name: v.isShort ? 'Clips' : 'Trending Videos', url: v.isShort ? `${SITE_URL}/clips` : `${SITE_URL}/trending` },
    { name: cleanTitle, url: pageUrl }
  ]);

  const relatedPool = qualitySeedVideos.filter(item => item.videoId !== v.videoId && Boolean(item.isShort) === Boolean(v.isShort));
  const seedIdx = Math.max(0, relatedPool.findIndex(item => item.videoId > v.videoId));
  const rotatedRelated = [
    ...relatedPool.slice(seedIdx, seedIdx + 8),
    ...relatedPool.slice(0, Math.max(0, 8 - Math.max(0, relatedPool.length - seedIdx)))
  ].slice(0, 8);
  const relatedLinksHtml = renderVideoLinkItems(rotatedRelated);

  const durationSec = Math.max(1, Math.round(Number(v.duration) || 30));
  const durationDisplay = `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, '0')}`;
  const publishedDateDisplay = toIsoUploadDate(v.createdAt).split('T')[0];

  const videoHtml = applyMetaAndRoot(templateHtml, {
    title: pageTitle,
    description: pageDesc,
    pageUrl,
    canonicalUrl: pageUrl,
    ogType: 'video.other',
    image: thumbUrl,
    imageAlt: cleanTitle,
    robots: isQualitySeedVideo(v) ? undefined : 'noindex, nofollow',
    jsonLdObject,
    heading: cleanTitle,
    content: `
      <p><img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(cleanTitle)}" style="max-width:100%;border-radius:12px;margin-bottom:16px;" /></p>
      <p><strong>Format:</strong> ${v.isShort ? 'SocialIndia Clip (Short Video)' : 'Full Video'} &middot; <strong>Duration:</strong> ${durationDisplay} &middot; <strong>Published:</strong> ${publishedDateDisplay}</p>
      <p>${escapeHtml(cleanText(v.description) || pageDesc)}</p>
      <p>Stream on <a href="/" style="color:#2563eb;font-weight:600;">SocialIndia</a>, India&rsquo;s own social media and video platform. Like, comment, save for offline viewing, or explore <a href="${escapeHtml(v.isShort ? '/clips' : '/trending')}" style="color:#2563eb;font-weight:600;">more ${v.isShort ? 'Clips' : 'trending videos'}</a>.</p>
      ${relatedLinksHtml ? `<h2>Up Next on SocialIndia</h2><ul>${relatedLinksHtml}</ul>` : ''}
    `
  });

  fs.writeFileSync(path.join(targetDir, 'index.html'), videoHtml, 'utf8');
  videoPrerenderCount++;

  if (v.isShort) {
    const aliasDir = path.join(distDir, 'shorts', v.videoId);
    fs.mkdirSync(aliasDir, { recursive: true });
    fs.writeFileSync(path.join(aliasDir, 'index.html'), videoHtml, 'utf8');
  }
}

// 4. Handle sample-short-1 and sample-short-2: mark them noindex so Googlebot drops them from the index
for (const sampleId of ['sample-short-1', 'sample-short-2']) {
  const watchDir = path.join(distDir, 'watch', sampleId);
  fs.mkdirSync(watchDir, { recursive: true });
  const sampleUrl = `${SITE_URL}/watch/${sampleId}`;

  const sampleHtml = applyMetaAndRoot(templateHtml, {
    title: 'Video Removed – SocialIndia',
    description: 'This sample video is no longer available on SocialIndia.',
    pageUrl: sampleUrl,
    canonicalUrl: sampleUrl,
    robots: 'noindex, nofollow',
    jsonLdObject: null,
    heading: 'Video Removed or Not Available',
    content: `
      <p>This sample video is no longer available on SocialIndia.</p>
      <p><a href="/trending" style="color:#2563eb;font-weight:600;">Browse Trending Videos</a></p>
    `
  });

  fs.writeFileSync(path.join(watchDir, 'index.html'), sampleHtml, 'utf8');
}

// 5. Prerender explicit noindex, nofollow pages for permanently removed routes so Google drops them instead of flagging Soft 404
const removedRoutes = [
  'adinfo',
  'ad-info',
  'advertising',
  'gopro',
  'pro',
  'refund',
  'developers'
];

for (const removedPath of removedRoutes) {
  const removedDir = path.join(distDir, removedPath);
  fs.mkdirSync(removedDir, { recursive: true });
  const removedUrl = `${SITE_URL}/${removedPath}`;

  const removedHtml = applyMetaAndRoot(templateHtml, {
    title: 'Page Removed – SocialIndia',
    description: 'This page has been permanently removed from SocialIndia.',
    pageUrl: removedUrl,
    canonicalUrl: removedUrl,
    robots: 'noindex, nofollow',
    jsonLdObject: null,
    heading: 'This page has been removed',
    content: `
      <p>The page you requested is no longer available on SocialIndia.</p>
      <p><a href="/" style="color:#2563eb;font-weight:600;">Go to SocialIndia Home</a> &middot; <a href="/trending" style="color:#2563eb;font-weight:600;">Browse Trending Videos</a></p>
    `
  });

  fs.writeFileSync(path.join(removedDir, 'index.html'), removedHtml, 'utf8');
}

console.log(`Successfully pre-rendered homepage, ${generatedCount} static routes, ${videoPrerenderCount} video/clip routes, 2 noindex sample routes, and ${removedRoutes.length} noindex removed routes into dist/!`);
