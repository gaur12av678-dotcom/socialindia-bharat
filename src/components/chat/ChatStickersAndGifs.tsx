import React from 'react';

export interface StickerItem {
  id: string;
  label: string;
  keywords: string[];
  svg?: string;
  imageUrl?: string;
}

export interface StickerPack {
  id: string;
  name: string;
  hindiName: string;
  iconSvg?: string;
  iconUrl?: string;
  stickers: StickerItem[];
}

export interface CustomStickerItem {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: string;
}

export interface CustomGifItem {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: string;
}

export interface GifItem {
  id: string;
  title: string;
  keywords: string[];
  gradientFrom: string;
  gradientTo: string;
  svg: string;
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Helper to wrap expressive sticker artwork in a crisp die-cut sticker style SVG
function makeBerrySticker(
  faceColor: string,
  cheekColor: string,
  eyesSvg: string,
  mouthSvg: string,
  extraSvg: string = ''
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <filter id="s" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
      </filter>
    </defs>
    <g filter="url(#s)">
      <path d="M64 26 C36 26 24 48 28 74 C32 98 50 114 64 116 C78 114 96 98 100 74 C104 48 92 26 64 26 Z" fill="${faceColor}" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
      <path d="M44 26 C40 16 48 10 56 18 C60 8 68 8 72 18 C80 10 88 16 84 26 C76 30 52 30 44 26 Z" fill="#16a34a" stroke="#14532d" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M58 22 L64 12 L70 22" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round"/>
      <circle cx="42" cy="52" r="2" fill="#fde047" opacity="0.85"/>
      <circle cx="86" cy="54" r="2" fill="#fde047" opacity="0.85"/>
      <circle cx="38" cy="76" r="2" fill="#fde047" opacity="0.85"/>
      <circle cx="90" cy="76" r="2" fill="#fde047" opacity="0.85"/>
      <circle cx="52" cy="96" r="2" fill="#fde047" opacity="0.85"/>
      <circle cx="76" cy="96" r="2" fill="#fde047" opacity="0.85"/>
      <ellipse cx="44" cy="72" rx="6" ry="3.5" fill="${cheekColor}" opacity="0.75"/>
      <ellipse cx="84" cy="72" rx="6" ry="3.5" fill="${cheekColor}" opacity="0.75"/>
      ${eyesSvg}
      ${mouthSvg}
      ${extraSvg}
    </g>
  </svg>`;
}

function makeBunnySticker(
  eyesSvg: string,
  mouthSvg: string,
  extraSvg: string = ''
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <filter id="sb" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
      </filter>
    </defs>
    <g filter="url(#sb)">
      <ellipse cx="46" cy="30" rx="10" ry="24" transform="rotate(-14 46 30)" fill="#93c5fd" stroke="#fff" stroke-width="4"/>
      <ellipse cx="82" cy="30" rx="10" ry="24" transform="rotate(14 82 30)" fill="#93c5fd" stroke="#fff" stroke-width="4"/>
      <ellipse cx="46" cy="32" rx="5" ry="15" transform="rotate(-14 46 32)" fill="#f9a8d4"/>
      <ellipse cx="82" cy="32" rx="5" ry="15" transform="rotate(14 82 32)" fill="#f9a8d4"/>
      <circle cx="64" cy="76" r="34" fill="#93c5fd" stroke="#fff" stroke-width="5"/>
      <ellipse cx="45" cy="82" rx="6" ry="3.5" fill="#f472b6" opacity="0.7"/>
      <ellipse cx="83" cy="82" rx="6" ry="3.5" fill="#f472b6" opacity="0.7"/>
      ${eyesSvg}
      <ellipse cx="64" cy="76" rx="4" ry="2.5" fill="#f472b6"/>
      ${mouthSvg}
      ${extraSvg}
    </g>
  </svg>`;
}

function makeBadgeSticker(
  bg1: string,
  bg2: string,
  emojiOrIcon: string,
  title: string,
  accentColor: string = '#ffffff'
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <linearGradient id="g_${title.replace(/[^a-zA-Z0-9]/g, '')}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
      <filter id="sh" x="-12%" y="-12%" width="124%" height="124%">
        <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#000" flood-opacity="0.32"/>
      </filter>
    </defs>
    <g filter="url(#sh)">
      <rect x="12" y="14" width="104" height="100" rx="28" fill="url(#g_${title.replace(/[^a-zA-Z0-9]/g, '')})" stroke="#ffffff" stroke-width="5"/>
      <text x="64" y="66" text-anchor="middle" font-size="42">${emojiOrIcon}</text>
      <rect x="20" y="82" width="88" height="24" rx="12" fill="rgba(0,0,0,0.28)"/>
      <text x="64" y="99" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="13" fill="${accentColor}" letter-spacing="0.4">${title}</text>
    </g>
  </svg>`;
}

// 5 Custom Die-Cut Character Stickers inspired by Indian Mascots
const WELCOME_NAMASTE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <filter id="sw" x="-12%" y="-12%" width="124%" height="124%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g filter="url(#sw)">
    <!-- Outer white die-cut silhouette -->
    <path d="M64 10 C48 10 38 22 38 38 C34 45 34 55 38 62 L32 88 L96 88 L90 62 C94 55 94 45 90 38 C90 22 80 10 64 10 Z" fill="#ffffff" stroke="#ffffff" stroke-width="10" stroke-linejoin="round"/>
    <!-- Hair & braid -->
    <circle cx="64" cy="34" r="22" fill="#18181b"/>
    <path d="M44 46 Q38 66 42 84 Q48 86 50 78 Q49 62 52 48 Z" fill="#18181b"/>
    <!-- Jasmine Gajra -->
    <circle cx="43" cy="36" r="4" fill="#fef08a"/>
    <circle cx="41" cy="43" r="3.5" fill="#fff"/>
    <circle cx="85" cy="36" r="4" fill="#fef08a"/>
    <!-- Saree shoulders -->
    <path d="M35 84 Q38 62 64 62 Q90 62 93 84 Z" fill="#facc15" stroke="#18181b" stroke-width="2"/>
    <path d="M42 64 L78 84 L92 84 Q88 64 74 62 Z" fill="#7e22ce"/>
    <path d="M40 65 L76 84" stroke="#ec4899" stroke-width="4" stroke-linecap="round"/>
    <!-- Face & Neck -->
    <rect x="59" y="52" width="10" height="12" rx="4" fill="#f2a878"/>
    <ellipse cx="64" cy="38" rx="16" ry="17" fill="#f5b384" stroke="#18181b" stroke-width="1.8"/>
    <!-- Hair parting -->
    <path d="M48 33 Q55 21 64 25 Q73 21 80 33 Q76 18 64 18 Q52 18 48 33 Z" fill="#18181b"/>
    <!-- Jhumka earrings -->
    <circle cx="47" cy="44" r="3" fill="#fbbf24" stroke="#18181b" stroke-width="1"/>
    <circle cx="81" cy="44" r="3" fill="#fbbf24" stroke="#18181b" stroke-width="1"/>
    <!-- Bindi, Eyes, Smile -->
    <circle cx="64" cy="31" r="2" fill="#dc2626"/>
    <circle cx="57" cy="38" r="2.2" fill="#18181b"/>
    <circle cx="71" cy="38" r="2.2" fill="#18181b"/>
    <ellipse cx="53" cy="43" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.6"/>
    <ellipse cx="75" cy="43" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.6"/>
    <path d="M59 46 Q64 50 69 46" fill="none" stroke="#991b1b" stroke-width="2" stroke-linecap="round"/>
    <!-- Namaste hands -->
    <path d="M58 79 L64 60 L70 79 Z" fill="#f5b384" stroke="#18181b" stroke-width="1.8" stroke-linejoin="round"/>
    <line x1="64" y1="61" x2="64" y2="79" stroke="#9a3412" stroke-width="1.4"/>
    <!-- Cursive Welcome Banner -->
    <text x="64" y="106" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="900" font-size="25" fill="#dc2626" stroke="#ffffff" stroke-width="6" paint-order="stroke">Welcome</text>
  </g>
</svg>`;

const SWAG_TIGER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <filter id="st" x="-12%" y="-12%" width="124%" height="124%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g filter="url(#st)">
    <!-- White die-cut base -->
    <path d="M22 44 C18 32 28 24 38 30 C46 22 82 22 92 26 C100 20 112 28 106 42 C110 58 102 74 92 80 L98 110 L36 110 L42 82 C30 76 20 62 22 44 Z" fill="#ffffff" stroke="#ffffff" stroke-width="9" stroke-linejoin="round"/>
    <!-- Raised Left Paw -->
    <path d="M20 74 Q14 48 26 36 Q36 34 38 46 L34 74 Z" fill="#b45309" stroke="#18181b" stroke-width="2"/>
    <path d="M22 52 L31 54 M21 62 L30 63" stroke="#18181b" stroke-width="2.5" stroke-linecap="round"/>
    <!-- Body -->
    <path d="M36 110 L44 76 L88 76 L96 110 Z" fill="#c2410c" stroke="#18181b" stroke-width="2"/>
    <path d="M55 78 L77 78 L75 110 L57 110 Z" fill="#fef3c7"/>
    <!-- Pink Scarf -->
    <path d="M44 74 Q66 86 88 74 L92 83 Q66 94 42 83 Z" fill="#f472b6" stroke="#831843" stroke-width="1.8"/>
    <path d="M74 82 L84 102 L72 104 L67 84 Z" fill="#f472b6" stroke="#831843" stroke-width="1.8"/>
    <!-- Ears -->
    <circle cx="38" cy="34" r="11" fill="#c2410c" stroke="#18181b" stroke-width="2"/>
    <circle cx="38" cy="35" r="5.5" fill="#fde68a"/>
    <circle cx="94" cy="34" r="11" fill="#c2410c" stroke="#18181b" stroke-width="2"/>
    <circle cx="94" cy="35" r="5.5" fill="#fde68a"/>
    <!-- Tiger Head -->
    <ellipse cx="66" cy="54" rx="33" ry="28" fill="#c2410c" stroke="#18181b" stroke-width="2.2"/>
    <!-- Stripes -->
    <path d="M60 27 L64 38 L68 27 M50 30 L56 39 M82 30 L76 39 M34 52 L44 54 M98 52 L88 54" stroke="#18181b" stroke-width="3.2" stroke-linecap="round"/>
    <!-- Muzzle -->
    <ellipse cx="66" cy="67" rx="16" ry="12" fill="#fef3c7"/>
    <path d="M61 61 L71 61 L66 67 Z" fill="#18181b"/>
    <path d="M59 73 Q66 68 73 73" fill="none" stroke="#18181b" stroke-width="2.4" stroke-linecap="round"/>
    <!-- Big Cool Sunglasses -->
    <path d="M35 42 Q49 38 63 44 L61 60 Q47 64 37 56 Z" fill="#09090b" stroke="#27272a" stroke-width="2"/>
    <path d="M69 44 Q83 38 97 42 L95 56 Q85 64 71 60 Z" fill="#09090b" stroke="#27272a" stroke-width="2"/>
    <line x1="63" y1="45" x2="69" y2="45" stroke="#09090b" stroke-width="4"/>
    <line x1="41" y1="47" x2="50" y2="45" stroke="#ffffff" stroke-width="2.2" opacity="0.55" stroke-linecap="round"/>
    <line x1="75" y1="47" x2="84" y2="45" stroke="#ffffff" stroke-width="2.2" opacity="0.55" stroke-linecap="round"/>
  </g>
</svg>`;

const GIGGLE_ELEPHANT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <filter id="se" x="-12%" y="-12%" width="124%" height="124%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g filter="url(#se)">
    <!-- White die-cut border -->
    <path d="M26 42 C10 42 8 76 26 84 C34 98 48 108 66 108 C84 108 98 96 104 82 C118 74 116 40 96 42 C86 24 40 24 26 42 Z" fill="#ffffff" stroke="#ffffff" stroke-width="9" stroke-linejoin="round"/>
    <!-- Big Floppy Ears -->
    <ellipse cx="26" cy="64" rx="18" ry="23" transform="rotate(-14 26 64)" fill="#a5b4fc" stroke="#475569" stroke-width="2.2"/>
    <ellipse cx="27" cy="66" rx="11" ry="15" transform="rotate(-14 27 66)" fill="#fbcfe8" opacity="0.7"/>
    <ellipse cx="102" cy="64" rx="18" ry="23" transform="rotate(14 102 64)" fill="#a5b4fc" stroke="#475569" stroke-width="2.2"/>
    <ellipse cx="101" cy="66" rx="11" ry="15" transform="rotate(14 101 66)" fill="#fbcfe8" opacity="0.7"/>
    <!-- Head -->
    <circle cx="64" cy="66" r="35" fill="#bfdbfe" stroke="#475569" stroke-width="2.2"/>
    <!-- Cute top hair tuft -->
    <path d="M58 32 Q62 22 66 32 Q70 24 72 33" fill="none" stroke="#475569" stroke-width="2.5" stroke-linecap="round"/>
    <!-- Happy Giggling Closed Eyes -->
    <path d="M46 53 Q52 46 58 53" fill="none" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M70 53 Q76 46 82 53" fill="none" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
    <!-- Rosy Blushing Cheeks -->
    <ellipse cx="39" cy="68" rx="8" ry="5" fill="#fb7185" opacity="0.55"/>
    <ellipse cx="89" cy="68" rx="8" ry="5" fill="#fb7185" opacity="0.55"/>
    <!-- Laughing Mouth -->
    <path d="M49 74 Q58 92 70 82 Q63 72 49 74 Z" fill="#991b1b" stroke="#1e293b" stroke-width="2"/>
    <path d="M53 82 Q60 87 66 82" fill="#fb7185"/>
    <!-- Curled Trunk -->
    <path d="M62 60 Q78 62 79 75 Q80 86 68 85 Q62 84 65 78 Q71 78 70 72 Q69 67 60 67" fill="#bfdbfe" stroke="#475569" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;

const BOUQUET_BIRD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <filter id="sbb" x="-12%" y="-12%" width="124%" height="124%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g filter="url(#sbb)">
    <!-- White die-cut base -->
    <circle cx="54" cy="54" r="30" fill="#ffffff" stroke="#ffffff" stroke-width="10"/>
    <ellipse cx="56" cy="88" rx="26" ry="22" fill="#ffffff" stroke="#ffffff" stroke-width="10"/>
    <circle cx="90" cy="70" r="20" fill="#ffffff" stroke="#ffffff" stroke-width="10"/>
    <!-- Tail feathers -->
    <path d="M32 90 L14 82 L22 96 L12 104 L34 102 Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.8" stroke-linejoin="round"/>
    <!-- Crest -->
    <path d="M36 30 L26 16 L44 24 L42 10 L56 24 L60 12 L64 28 Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="1.8" stroke-linejoin="round"/>
    <!-- Body -->
    <ellipse cx="54" cy="84" rx="22" ry="24" fill="#2563eb" stroke="#1e3a8a" stroke-width="2"/>
    <ellipse cx="60" cy="86" rx="14" ry="18" fill="#f8fafc"/>
    <!-- Head -->
    <circle cx="52" cy="48" r="22" fill="#3b82f6" stroke="#1e3a8a" stroke-width="2"/>
    <!-- Eyes -->
    <ellipse cx="47" cy="46" rx="6" ry="7.5" fill="#fff" stroke="#1e3a8a" stroke-width="1.5"/>
    <circle cx="48" cy="47" r="3" fill="#0f172a"/>
    <ellipse cx="61" cy="46" rx="5.5" ry="7" fill="#fff" stroke="#1e3a8a" stroke-width="1.5"/>
    <circle cx="62" cy="47" r="2.8" fill="#0f172a"/>
    <!-- Orange Beak -->
    <path d="M51 54 Q62 50 70 57 Q61 63 51 58 Z" fill="#f97316" stroke="#9a3412" stroke-width="1.6"/>
    <!-- Feet -->
    <path d="M46 106 L44 114 M50 106 L52 114 M62 106 L60 114 M66 106 L68 114" stroke="#f97316" stroke-width="3" stroke-linecap="round"/>
    <!-- Flower Bouquet -->
    <path d="M74 72 L106 72 L94 100 L82 96 Z" fill="#16a34a" stroke="#14532d" stroke-width="1.6"/>
    <circle cx="80" cy="64" r="7" fill="#f43f5e" stroke="#881337" stroke-width="1.2"/>
    <circle cx="94" cy="60" r="7.5" fill="#ec4899" stroke="#831843" stroke-width="1.2"/>
    <circle cx="104" cy="70" r="6.5" fill="#facc15" stroke="#854d0e" stroke-width="1.2"/>
    <circle cx="88" cy="74" r="6.5" fill="#fb923c" stroke="#9a3412" stroke-width="1.2"/>
    <circle cx="80" cy="64" r="2" fill="#fef08a"/>
    <circle cx="94" cy="60" r="2" fill="#fef08a"/>
    <!-- Wing hugging bouquet -->
    <path d="M46 76 Q62 72 78 80 Q68 92 48 86 Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.8"/>
  </g>
</svg>`;

const HARMONIUM_PARROT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <filter id="shp" x="-12%" y="-12%" width="124%" height="124%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <g filter="url(#shp)">
    <!-- White die-cut base -->
    <path d="M36 22 C50 18 62 30 62 46 L76 46 L76 62 L114 78 L114 110 L62 114 L46 98 L20 112 L34 78 C28 62 24 32 36 22 Z" fill="#ffffff" stroke="#ffffff" stroke-width="9" stroke-linejoin="round"/>
    <!-- Tail Feathers -->
    <path d="M36 86 L14 110 L26 112 L42 94 Z" fill="#1d4ed8" stroke="#1e293b" stroke-width="1.6"/>
    <path d="M38 84 L22 104 L30 105 L44 90 Z" fill="#ef4444"/>
    <!-- Parrot Body & Raised Singing Wing -->
    <ellipse cx="44" cy="68" rx="14" ry="22" fill="#ef4444" stroke="#7f1d1d" stroke-width="2"/>
    <path d="M52 56 L78 42 L74 58 L54 66 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M74 44 L84 40 M76 49 L85 48" stroke="#2563eb" stroke-width="2.5" stroke-linecap="round"/>
    <!-- Parrot Head -->
    <circle cx="44" cy="36" r="14" fill="#ef4444" stroke="#7f1d1d" stroke-width="2"/>
    <!-- Open Singing Beak -->
    <path d="M53 31 Q64 26 62 36 L52 38 Z" fill="#facc15" stroke="#854d0e" stroke-width="1.5"/>
    <path d="M52 38 Q61 42 58 46 L50 42 Z" fill="#f59e0b" stroke="#854d0e" stroke-width="1.5"/>
    <!-- Cool Blue Shades -->
    <circle cx="46" cy="33" r="6" fill="#0284c7" stroke="#0f172a" stroke-width="2"/>
    <line x1="34" y1="32" x2="40" y2="33" stroke="#0f172a" stroke-width="2"/>
    <!-- Wooden Harmonium -->
    <polygon points="58,84 106,72 118,86 70,104" fill="#b45309" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="58,84 70,104 70,116 58,96" fill="#78350f" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="70,104 118,86 118,98 70,116" fill="#92400e" stroke="#451a03" stroke-width="2" stroke-linejoin="round"/>
    <!-- Harmonium Piano Keys -->
    <polygon points="68,85 103,76 111,83 76,94" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/>
    <line x1="76" y1="83" x2="82" y2="89" stroke="#0f172a" stroke-width="2.2"/>
    <line x1="84" y1="81" x2="90" y2="87" stroke="#0f172a" stroke-width="2.2"/>
    <line x1="92" y1="79" x2="98" y2="85" stroke="#0f172a" stroke-width="2.2"/>
    <line x1="98" y1="77" x2="104" y2="83" stroke="#0f172a" stroke-width="2.2"/>
    <!-- Music note -->
    <text x="88" y="34" font-size="16">🎵</text>
  </g>
</svg>`;

export const STICKER_PACKS: StickerPack[] = [
  {
    id: 'cute_cat',
    name: 'Cute cat',
    hindiName: 'Cute cat',
    iconUrl: '/stickers/cute-cat/cat_happy_closeup.png',
    stickers: [
      {
        id: 'cat_shark_pacifier',
        label: 'Shark Pacifier',
        keywords: ['cat', 'cute', 'shark', 'baby', 'pacifier', 'grumpy'],
        imageUrl: '/stickers/cute-cat/cat_shark_pacifier.png',
      },
      {
        id: 'cat_angry_bow',
        label: 'Angry Bow',
        keywords: ['cat', 'cute', 'angry', 'mad', 'bow', 'hmph'],
        imageUrl: '/stickers/cute-cat/cat_angry_bow.png',
      },
      {
        id: 'cat_shark_grumpy',
        label: 'Shark Hoodie',
        keywords: ['cat', 'cute', 'shark', 'hoodie', 'grumpy'],
        imageUrl: '/stickers/cute-cat/cat_shark_grumpy.png',
      },
      {
        id: 'cat_wink_flower',
        label: 'Wink Flower',
        keywords: ['cat', 'cute', 'wink', 'flower', 'tongue', 'blush'],
        imageUrl: '/stickers/cute-cat/cat_wink_flower.png',
      },
      {
        id: 'cat_happy_closeup',
        label: 'Boop Smile',
        keywords: ['cat', 'cute', 'smile', 'happy', 'nose', 'boop'],
        imageUrl: '/stickers/cute-cat/cat_happy_closeup.png',
      },
      {
        id: 'cat_matcha_bow',
        label: 'Matcha Love',
        keywords: ['cat', 'cute', 'matcha', 'tea', 'drink', 'bow', 'love'],
        imageUrl: '/stickers/cute-cat/cat_matcha_bow.png',
      },
      {
        id: 'cat_tulips_glasses',
        label: 'Tulips & Glasses',
        keywords: ['cat', 'cute', 'flowers', 'tulips', 'glasses', 'gift', 'ice cream'],
        imageUrl: '/stickers/cute-cat/cat_tulips_glasses.png',
      },
      {
        id: 'cat_reading_glasses',
        label: 'Reading',
        keywords: ['cat', 'cute', 'glasses', 'read', 'paper', 'serious', 'what'],
        imageUrl: '/stickers/cute-cat/cat_reading_glasses.png',
      },
      {
        id: 'cat_pink_whiskers',
        label: 'Pink Whiskers',
        keywords: ['cat', 'cute', 'whiskers', 'bow', 'stare', 'pink'],
        imageUrl: '/stickers/cute-cat/cat_pink_whiskers.png',
      },
      {
        id: 'cat_standing_bow',
        label: 'Standing Kitten',
        keywords: ['cat', 'cute', 'kitten', 'stand', 'bow', 'please'],
        imageUrl: '/stickers/cute-cat/cat_standing_bow.png',
      },
      {
        id: 'cat_cool_shades',
        label: 'Cool Shades',
        keywords: ['cat', 'cute', 'cool', 'sunglasses', 'swag'],
        imageUrl: '/stickers/cute-cat/cat_cool_shades.png',
      },
      {
        id: 'cat_crying_phone',
        label: 'Crying Cat',
        keywords: ['cat', 'cute', 'cry', 'sad', 'phone', 'tears'],
        imageUrl: '/stickers/cute-cat/cat_crying_phone.png',
      },
      {
        id: 'cat_giggle_bow',
        label: 'Giggle Bow',
        keywords: ['cat', 'cute', 'laugh', 'giggle', 'shy', 'bow', 'hehe'],
        imageUrl: '/stickers/cute-cat/cat_giggle_bow.png',
      },
      {
        id: 'cat_headphones_sing',
        label: 'Music Vibes',
        keywords: ['cat', 'cute', 'headphones', 'music', 'sing', 'scream', 'party'],
        imageUrl: '/stickers/cute-cat/cat_headphones_sing.png',
      },
    ],
  },
  {
    id: 'bharat_mascots',
    name: 'Bharat Friends',
    hindiName: 'भारत फ्रेंड्स',
    iconSvg: WELCOME_NAMASTE_SVG,
    stickers: [
      {
        id: 'mascot_welcome',
        label: 'Welcome',
        keywords: ['welcome', 'namaste', 'saree', 'hello', 'indian', 'swagat'],
        svg: WELCOME_NAMASTE_SVG,
      },
      {
        id: 'mascot_tiger',
        label: 'Swag Tiger',
        keywords: ['tiger', 'cool', 'swag', 'shades', 'sunglasses', 'boss'],
        svg: SWAG_TIGER_SVG,
      },
      {
        id: 'mascot_elephant',
        label: 'Giggle Elephant',
        keywords: ['elephant', 'haha', 'laugh', 'giggle', 'cute', 'shy'],
        svg: GIGGLE_ELEPHANT_SVG,
      },
      {
        id: 'mascot_bird',
        label: 'Flower Bird',
        keywords: ['bird', 'flowers', 'bouquet', 'sorry', 'love', 'congrats'],
        svg: BOUQUET_BIRD_SVG,
      },
      {
        id: 'mascot_parrot',
        label: 'Singing Parrot',
        keywords: ['parrot', 'sing', 'music', 'harmonium', 'party', 'gaana'],
        svg: HARMONIUM_PARROT_SVG,
      },
    ],
  },
  {
    id: 'frisky',
    name: 'Frisky Berry',
    hindiName: 'फ्रिस्की बेरी',
    iconSvg: makeBerrySticker(
      '#ef4444',
      '#fca5a5',
      '<path d="M46 60 Q52 54 58 60" fill="none" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/><path d="M70 60 Q76 54 82 60" fill="none" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/>',
      '<path d="M54 74 Q64 88 74 74 Z" fill="#991b1b" stroke="#1e293b" stroke-width="2.5" stroke-linejoin="round"/>'
    ),
    stickers: [
      {
        id: 'frisky_happy',
        label: 'Happy Berry',
        keywords: ['happy', 'smile', 'berry', 'cute', 'yay'],
        svg: makeBerrySticker(
          '#ef4444',
          '#fca5a5',
          '<path d="M45 60 Q51 52 57 60" fill="none" stroke="#111827" stroke-width="3.8" stroke-linecap="round"/><path d="M71 60 Q77 52 83 60" fill="none" stroke="#111827" stroke-width="3.8" stroke-linecap="round"/>',
          '<path d="M52 72 Q64 90 76 72 Z" fill="#991b1b" stroke="#111827" stroke-width="2.5" stroke-linejoin="round"/><path d="M57 80 Q64 85 71 80" fill="#fb7185"/>'
        ),
      },
      {
        id: 'frisky_love',
        label: 'Love Berry',
        keywords: ['love', 'heart', 'crush', 'cute'],
        svg: makeBerrySticker(
          '#f43f5e',
          '#fda4af',
          '<text x="49" y="65" text-anchor="middle" font-size="16">❤️</text><text x="79" y="65" text-anchor="middle" font-size="16">❤️</text>',
          '<path d="M55 76 Q64 86 73 76" fill="none" stroke="#111827" stroke-width="3.5" stroke-linecap="round"/>',
          '<text x="100" y="34" font-size="20">💕</text>'
        ),
      },
      {
        id: 'frisky_wink',
        label: 'Wink Berry',
        keywords: ['wink', 'playful', 'fun', 'haha'],
        svg: makeBerrySticker(
          '#ef4444',
          '#fca5a5',
          '<circle cx="51" cy="59" r="5" fill="#111827"/><circle cx="53" cy="57" r="1.8" fill="#fff"/><path d="M71 59 Q77 54 83 59" fill="none" stroke="#111827" stroke-width="3.8" stroke-linecap="round"/>',
          '<path d="M53 74 Q64 84 75 72" fill="none" stroke="#111827" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="67" cy="82" rx="4.5" ry="5.5" fill="#fb7185" stroke="#111827" stroke-width="2"/>'
        ),
      },
      {
        id: 'frisky_cool',
        label: 'Cool Berry',
        keywords: ['cool', 'swag', 'sunglasses', 'boss'],
        svg: makeBerrySticker(
          '#dc2626',
          '#fca5a5',
          '<rect x="38" y="51" width="22" height="13" rx="4" fill="#0f172a"/><rect x="68" y="51" width="22" height="13" rx="4" fill="#0f172a"/><line x1="60" y1="56" x2="68" y2="56" stroke="#0f172a" stroke-width="3"/><line x1="42" y1="55" x2="48" y2="55" stroke="#fff" stroke-width="2" stroke-linecap="round"/><line x1="72" y1="55" x2="78" y2="55" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
          '<path d="M55 76 Q65 82 75 73" fill="none" stroke="#111827" stroke-width="3.5" stroke-linecap="round"/>'
        ),
      },
      {
        id: 'frisky_shocked',
        label: 'OMG Berry',
        keywords: ['omg', 'shocked', 'wow', 'surprise'],
        svg: makeBerrySticker(
          '#ef4444',
          '#fca5a5',
          '<circle cx="50" cy="58" r="7" fill="#fff" stroke="#111827" stroke-width="2.5"/><circle cx="50" cy="58" r="3" fill="#111827"/><circle cx="78" cy="58" r="7" fill="#fff" stroke="#111827" stroke-width="2.5"/><circle cx="78" cy="58" r="3" fill="#111827"/>',
          '<ellipse cx="64" cy="80" rx="7" ry="9" fill="#7f1d1d" stroke="#111827" stroke-width="2.5"/>'
        ),
      },
      {
        id: 'bunny_sad',
        label: 'Oops Bunny',
        keywords: ['bunny', 'oops', 'sad', 'sorry', 'cute'],
        svg: makeBunnySticker(
          '<circle cx="50" cy="68" r="5" fill="#1e293b"/><circle cx="52" cy="66" r="1.8" fill="#fff"/><circle cx="78" cy="68" r="5" fill="#1e293b"/><circle cx="80" cy="66" r="1.8" fill="#fff"/><path d="M44 58 L56 62" stroke="#1e293b" stroke-width="2.8" stroke-linecap="round"/><path d="M84 58 L72 62" stroke="#1e293b" stroke-width="2.8" stroke-linecap="round"/>',
          '<path d="M56 89 Q64 82 72 89" fill="none" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>',
          '<path d="M90 66 Q94 74 90 78 Q86 74 90 66 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="1.5"/>'
        ),
      },
      {
        id: 'bunny_cheer',
        label: 'Yay Bunny',
        keywords: ['bunny', 'yay', 'happy', 'party', 'cheer'],
        svg: makeBunnySticker(
          '<path d="M44 68 Q50 61 56 68" fill="none" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/><path d="M72 68 Q78 61 84 68" fill="none" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/>',
          '<path d="M54 83 Q64 94 74 83 Z" fill="#be123c" stroke="#1e293b" stroke-width="2.2"/>',
          '<text x="20" y="42" font-size="18">✨</text><text x="95" y="44" font-size="18">🎉</text>'
        ),
      },
      {
        id: 'bunny_sleepy',
        label: 'Sleepy Bunny',
        keywords: ['bunny', 'sleep', 'goodnight', 'tired', 'zzz'],
        svg: makeBunnySticker(
          '<path d="M44 69 Q50 74 56 69" fill="none" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/><path d="M72 69 Q78 74 84 69" fill="none" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>',
          '<circle cx="64" cy="86" r="4" fill="#be123c"/>',
          '<text x="92" y="46" font-family="sans-serif" font-weight="900" font-size="15" fill="#fde047" stroke="#0f172a" stroke-width="0.8">Zzz</text>'
        ),
      },
    ],
  },
  {
    id: 'desi',
    name: 'Desi Bharat',
    hindiName: 'देसी भारत',
    iconSvg: makeBadgeSticker('#f97316', '#ea580c', '🙏', 'NAMASTE'),
    stickers: [
      { id: 'desi_namaste', label: 'Namaste', keywords: ['namaste', 'hello', 'india', 'welcome'], svg: makeBadgeSticker('#f97316', '#ea580c', '🙏', 'NAMASTE') },
      { id: 'desi_chai', label: 'Chai Time', keywords: ['chai', 'tea', 'coffee', 'morning'], svg: makeBadgeSticker('#92400e', '#d97706', '☕', 'CHAI TIME') },
      { id: 'desi_mast', label: 'Mast!', keywords: ['mast', 'cool', 'awesome', 'super'], svg: makeBadgeSticker('#2563eb', '#4f46e5', '😎', 'MAST HAI!') },
      { id: 'desi_jaihind', label: 'Jai Hind', keywords: ['india', 'bharat', 'flag', 'tiranga'], svg: makeBadgeSticker('#ff9933', '#138808', '🇮🇳', 'JAI HIND') },
      { id: 'desi_sixer', label: 'Sixer!', keywords: ['cricket', 'six', 'match', 'win'], svg: makeBadgeSticker('#0284c7', '#1d4ed8', '🏏', 'SIXER!') },
      { id: 'desi_waah', label: 'Waah!', keywords: ['waah', 'clap', 'bravo', 'superb'], svg: makeBadgeSticker('#7c3aed', '#db2777', '👏', 'WAAH!') },
      { id: 'desi_diya', label: 'Shubh', keywords: ['diya', 'diwali', 'festive', 'bless'], svg: makeBadgeSticker('#b45309', '#f59e0b', '🪔', 'SHUBH!') },
      { id: 'desi_shabaash', label: 'Shabaash', keywords: ['winner', 'trophy', 'proud', 'congrats'], svg: makeBadgeSticker('#059669', '#0d9488', '🏆', 'SHABAASH') },
    ],
  },
  {
    id: 'reactions',
    name: 'Quick Vibes',
    hindiName: 'रिएक्शन',
    iconSvg: makeBadgeSticker('#dc2626', '#f97316', '🔥', 'FIRE'),
    stickers: [
      { id: 'react_lol', label: 'LOL', keywords: ['lol', 'haha', 'laugh', 'funny'], svg: makeBadgeSticker('#eab308', '#f97316', '😂', 'LOL!') },
      { id: 'react_100', label: '100%', keywords: ['100', 'perfect', 'facts', 'true'], svg: makeBadgeSticker('#e11d48', '#be123c', '💯', 'FACTS!') },
      { id: 'react_fire', label: 'Fire', keywords: ['fire', 'lit', 'hot', 'op'], svg: makeBadgeSticker('#dc2626', '#f97316', '🔥', 'LIT!') },
      { id: 'react_love', label: 'Love', keywords: ['love', 'heart', 'pyaar'], svg: makeBadgeSticker('#ec4899', '#e11d48', '❤️', 'LOVE U') },
      { id: 'react_ok', label: 'Okay', keywords: ['ok', 'done', 'thumbs', 'yes'], svg: makeBadgeSticker('#16a34a', '#15803d', '👍', 'DONE!') },
      { id: 'react_mindblown', label: 'Whoa', keywords: ['mindblown', 'whoa', 'wow'], svg: makeBadgeSticker('#6366f1', '#9333ea', '🤯', 'WHOA!') },
      { id: 'react_missyou', label: 'Please', keywords: ['please', 'cute', 'miss'], svg: makeBadgeSticker('#0ea5e9', '#3b82f6', '🥺', 'PLSSS') },
      { id: 'react_hug', label: 'Hug', keywords: ['hug', 'care', 'friend'], svg: makeBadgeSticker('#8b5cf6', '#ec4899', '🫂', 'HUG!') },
    ],
  },
];

export const GIF_LIBRARY: GifItem[] = [];

const STICKER_LOOKUP = new Map<string, StickerItem>();
STICKER_PACKS.forEach((pack) => {
  pack.stickers.forEach((s) => STICKER_LOOKUP.set(s.id, s));
});

const GIF_LOOKUP = new Map<string, GifItem>();
GIF_LIBRARY.forEach((g) => GIF_LOOKUP.set(g.id, g));

export function getStickerItemSrc(item: StickerItem): string {
  if (item.imageUrl) return item.imageUrl;
  return item.svg ? svgToDataUri(item.svg) : '';
}

export function getStickerPackIconSrc(pack: StickerPack): string {
  if (pack.iconUrl) return pack.iconUrl;
  return pack.iconSvg ? svgToDataUri(pack.iconSvg) : '';
}

export function getStickerDataUri(stickerIdOrUrl: string): string {
  if (stickerIdOrUrl.startsWith('sticker://')) {
    const id = stickerIdOrUrl.replace('sticker://', '');
    const found = STICKER_LOOKUP.get(id);
    if (found) return getStickerItemSrc(found);
  }
  return stickerIdOrUrl;
}

export function getGifDataUri(gifIdOrUrl: string): string {
  if (gifIdOrUrl.startsWith('gif://')) {
    const id = gifIdOrUrl.replace('gif://', '');
    const found = GIF_LOOKUP.get(id);
    if (found) return svgToDataUri(found.svg);
  }
  return gifIdOrUrl;
}

export function getSvgDataUri(svg: string): string {
  return svgToDataUri(svg);
}

const customStickerStorageKey = (uid: string) => `si_custom_stickers_${uid}`;
const customGifStorageKey = (uid: string) => `si_custom_gifs_${uid}`;
const MAX_CUSTOM_STICKERS = 40;
const MAX_CUSTOM_GIFS = 30;
const MAX_DEVICE_GIF_BYTES = 8 * 1024 * 1024; // 8 MB in IndexedDB on this device

const DEVICE_MEDIA_DB_NAME = 'si_device_media';
const DEVICE_MEDIA_DB_VERSION = 1;
const DEVICE_MEDIA_STORE = 'custom_tray_items';

function openDeviceMediaDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DEVICE_MEDIA_DB_NAME, DEVICE_MEDIA_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DEVICE_MEDIA_STORE)) {
          db.createObjectStore(DEVICE_MEDIA_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetItems<T>(key: string): Promise<T[] | null> {
  const db = await openDeviceMediaDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DEVICE_MEDIA_STORE, 'readonly');
      const store = tx.objectStore(DEVICE_MEDIA_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? (req.result as T[]) : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    } catch {
      try {
        db.close();
      } catch {}
      resolve(null);
    }
  });
}

async function idbSetItems<T>(key: string, value: T[]): Promise<boolean> {
  const db = await openDeviceMediaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DEVICE_MEDIA_STORE, 'readwrite');
      const store = tx.objectStore(DEVICE_MEDIA_STORE);
      store.put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(false);
    }
  });
}

export function loadCustomStickers(uid: string): CustomStickerItem[] {
  if (!uid || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(customStickerStorageKey(uid));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomStickers(uid: string, list: CustomStickerItem[]): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    localStorage.setItem(
      customStickerStorageKey(uid),
      JSON.stringify(list.slice(0, MAX_CUSTOM_STICKERS))
    );
    return true;
  } catch {
    return false;
  }
}

export async function loadCustomStickersAsync(uid: string): Promise<CustomStickerItem[]> {
  if (!uid || typeof window === 'undefined') return [];
  const legacy = loadCustomStickers(uid);
  const fromIdb = await idbGetItems<CustomStickerItem>(customStickerStorageKey(uid));
  if (fromIdb && fromIdb.length > 0) {
    return fromIdb;
  }
  if (legacy.length > 0) {
    await idbSetItems(customStickerStorageKey(uid), legacy);
    return legacy;
  }
  return fromIdb || [];
}

export async function saveCustomStickersAsync(
  uid: string,
  list: CustomStickerItem[]
): Promise<boolean> {
  if (!uid || typeof window === 'undefined') return false;
  const trimmed = list.slice(0, MAX_CUSTOM_STICKERS);
  const savedInIdb = await idbSetItems(customStickerStorageKey(uid), trimmed);
  const savedInLs = saveCustomStickers(uid, trimmed);
  if (savedInIdb && !savedInLs) {
    // Free stale localStorage key if IndexedDB succeeded while localStorage was full
    try {
      localStorage.removeItem(customStickerStorageKey(uid));
    } catch {}
  }
  return savedInIdb || savedInLs;
}

export function loadCustomGifs(uid: string): CustomGifItem[] {
  if (!uid || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(customGifStorageKey(uid));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomGifs(uid: string, list: CustomGifItem[]): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    localStorage.setItem(
      customGifStorageKey(uid),
      JSON.stringify(list.slice(0, MAX_CUSTOM_GIFS))
    );
    return true;
  } catch {
    return false;
  }
}

export async function loadCustomGifsAsync(uid: string): Promise<CustomGifItem[]> {
  if (!uid || typeof window === 'undefined') return [];
  const legacy = loadCustomGifs(uid);
  const fromIdb = await idbGetItems<CustomGifItem>(customGifStorageKey(uid));
  if (fromIdb && fromIdb.length > 0) {
    return fromIdb;
  }
  if (legacy.length > 0) {
    await idbSetItems(customGifStorageKey(uid), legacy);
    return legacy;
  }
  return fromIdb || [];
}

export async function saveCustomGifsAsync(
  uid: string,
  list: CustomGifItem[]
): Promise<boolean> {
  if (!uid || typeof window === 'undefined') return false;
  const trimmed = list.slice(0, MAX_CUSTOM_GIFS);
  const savedInIdb = await idbSetItems(customGifStorageKey(uid), trimmed);
  const savedInLs = saveCustomGifs(uid, trimmed);
  if (savedInIdb && !savedInLs) {
    try {
      localStorage.removeItem(customGifStorageKey(uid));
    } catch {}
  }
  return savedInIdb || savedInLs;
}

const IMAGE_EXT_REGEX = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico|jfif|heic|heif)$/i;

export function isImageOrGifFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  if (IMAGE_EXT_REGEX.test(file.name || '')) return true;
  // Some mobile pickers leave type blank and omit extensions; allow image decode attempt
  return mime === '' || mime === 'application/octet-stream';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Could not read file.'));
        return;
      }
      resolve(src);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = src;
  });
}

async function decodeImageFromFile(file: File): Promise<{
  img: HTMLImageElement;
  fallbackDataUrl?: string;
  cleanup: () => void;
}> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(objectUrl);
      return {
        img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      };
    } catch {
      URL.revokeObjectURL(objectUrl);
    }
  }
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(dataUrl);
  return {
    img,
    fallbackDataUrl: dataUrl,
    cleanup: () => {},
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function createCustomGifFromFile(file: File): Promise<string> {
  if (!isImageOrGifFile(file)) {
    throw new Error('Please choose a GIF or image file.');
  }
  const mime = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  const isAnimatedFormat =
    mime === 'image/gif' ||
    mime === 'image/webp' ||
    lowerName.endsWith('.gif') ||
    lowerName.endsWith('.webp');

  if (isAnimatedFormat) {
    if (file.size > MAX_DEVICE_GIF_BYTES) {
      throw new Error('GIF file must be under 8 MB to save on your device.');
    }
    return readFileAsDataUrl(file);
  }

  const { img, fallbackDataUrl, cleanup } = await decodeImageFromFile(file);
  try {
    const maxDim = 320;
    const natW = img.naturalWidth || img.width || maxDim;
    const natH = img.naturalHeight || img.height || maxDim;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return fallbackDataUrl || (await readFileAsDataUrl(file));
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp')) return webp;
    const png = canvas.toDataURL('image/png');
    if (png.startsWith('data:image/png')) return png;
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    cleanup();
  }
}

export async function createCustomStickerFromFile(file: File): Promise<string> {
  if (!isImageOrGifFile(file)) {
    throw new Error('Please choose an image file.');
  }

  const mime = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  // Preserve animated sticker WebP/GIF directly if user uploaded an animated WebP/GIF sticker under 3 MB
  if ((mime === 'image/gif' || mime === 'image/webp' || lowerName.endsWith('.gif') || lowerName.endsWith('.webp')) && file.size <= 3 * 1024 * 1024) {
    return readFileAsDataUrl(file);
  }

  const { img, fallbackDataUrl, cleanup } = await decodeImageFromFile(file);
  try {
    const size = 224;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return fallbackDataUrl || (await readFileAsDataUrl(file));
    }
    ctx.clearRect(0, 0, size, size);

    const pad = 12;
    const innerSize = size - pad * 2;
    const radius = 36;

    // Draw crisp white sticker die-cut border using cross-browser rounded path
    ctx.save();
    drawRoundedRectPath(ctx, pad - 4, pad - 4, innerSize + 8, innerSize + 8, radius + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // Clip rounded square and draw center-cropped photo
    ctx.save();
    drawRoundedRectPath(ctx, pad, pad, innerSize, innerSize, radius);
    ctx.clip();
    const natW = img.naturalWidth || img.width || innerSize;
    const natH = img.naturalHeight || img.height || innerSize;
    const minDim = Math.min(natW, natH);
    const sx = Math.max(0, (natW - minDim) / 2);
    const sy = Math.max(0, (natH - minDim) / 2);
    ctx.drawImage(img, sx, sy, minDim, minDim, pad, pad, innerSize, innerSize);
    ctx.restore();

    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp')) return webp;
    return canvas.toDataURL('image/png');
  } finally {
    cleanup();
  }
}

export const StickerGraphic: React.FC<{ mediaUrl: string; className?: string }> = ({
  mediaUrl,
  className = 'w-28 h-28',
}) => {
  if (mediaUrl.startsWith('sticker://')) {
    const id = mediaUrl.replace('sticker://', '');
    const found = STICKER_LOOKUP.get(id);
    if (found) {
      return (
        <img
          src={getStickerItemSrc(found)}
          alt={found.label}
          className={`${className} object-contain select-none`}
          draggable={false}
        />
      );
    }
  }
  return (
    <img
      src={mediaUrl}
      alt="Sticker"
      className={`${className} object-contain rounded-2xl select-none`}
      draggable={false}
      referrerPolicy="no-referrer"
    />
  );
};

export const GifGraphic: React.FC<{ mediaUrl: string; className?: string }> = ({
  mediaUrl,
  className = 'w-56 h-36',
}) => {
  if (mediaUrl.startsWith('gif://')) {
    const id = mediaUrl.replace('gif://', '');
    const found = GIF_LOOKUP.get(id);
    if (found) {
      return (
        <img
          src={svgToDataUri(found.svg)}
          alt={found.title}
          className={`${className} object-cover rounded-xl select-none`}
          draggable={false}
        />
      );
    }
  }
  return (
    <img
      src={mediaUrl}
      alt="GIF"
      className={`${className} object-cover rounded-xl select-none`}
      draggable={false}
      referrerPolicy="no-referrer"
    />
  );
};
