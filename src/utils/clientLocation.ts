import { User } from '../types';

export interface DetectedClientLocation {
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  timezone?: string;
}

const SESSION_GEO_KEY = 'si_client_geo_v1';
let inFlightGeoPromise: Promise<DetectedClientLocation> | null = null;

const TIMEZONE_TO_COUNTRY: Record<string, { country: string; code: string }> = {
  'Asia/Kolkata': { country: 'India', code: 'IN' },
  'Asia/Calcutta': { country: 'India', code: 'IN' },
  'Asia/Karachi': { country: 'Pakistan', code: 'PK' },
  'Asia/Dhaka': { country: 'Bangladesh', code: 'BD' },
  'Asia/Kathmandu': { country: 'Nepal', code: 'NP' },
  'Asia/Katmandu': { country: 'Nepal', code: 'NP' },
  'Asia/Colombo': { country: 'Sri Lanka', code: 'LK' },
  'Asia/Dubai': { country: 'United Arab Emirates', code: 'AE' },
  'Asia/Riyadh': { country: 'Saudi Arabia', code: 'SA' },
  'Asia/Qatar': { country: 'Qatar', code: 'QA' },
  'Asia/Kuwait': { country: 'Kuwait', code: 'KW' },
  'Asia/Muscat': { country: 'Oman', code: 'OM' },
  'Asia/Singapore': { country: 'Singapore', code: 'SG' },
  'Asia/Kuala_Lumpur': { country: 'Malaysia', code: 'MY' },
  'Asia/Bangkok': { country: 'Thailand', code: 'TH' },
  'Asia/Jakarta': { country: 'Indonesia', code: 'ID' },
  'Asia/Tokyo': { country: 'Japan', code: 'JP' },
  'Asia/Seoul': { country: 'South Korea', code: 'KR' },
  'Europe/London': { country: 'United Kingdom', code: 'GB' },
  'Europe/Berlin': { country: 'Germany', code: 'DE' },
  'Europe/Paris': { country: 'France', code: 'FR' },
  'Europe/Moscow': { country: 'Russia', code: 'RU' },
  'America/New_York': { country: 'United States', code: 'US' },
  'America/Chicago': { country: 'United States', code: 'US' },
  'America/Denver': { country: 'United States', code: 'US' },
  'America/Los_Angeles': { country: 'United States', code: 'US' },
  'America/Phoenix': { country: 'United States', code: 'US' },
  'America/Toronto': { country: 'Canada', code: 'CA' },
  'America/Vancouver': { country: 'Canada', code: 'CA' },
  'Australia/Sydney': { country: 'Australia', code: 'AU' },
  'Australia/Melbourne': { country: 'Australia', code: 'AU' },
  'Pacific/Auckland': { country: 'New Zealand', code: 'NZ' },
};

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  india: 'IN',
  bharat: 'IN',
  'united states': 'US',
  usa: 'US',
  us: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  canada: 'CA',
  australia: 'AU',
  'united arab emirates': 'AE',
  uae: 'AE',
  'saudi arabia': 'SA',
  pakistan: 'PK',
  bangladesh: 'BD',
  nepal: 'NP',
  'sri lanka': 'LK',
  singapore: 'SG',
  malaysia: 'MY',
  germany: 'DE',
  france: 'FR',
  japan: 'JP',
  'south korea': 'KR',
  indonesia: 'ID',
  russia: 'RU',
  qatar: 'QA',
  kuwait: 'KW',
  oman: 'OM',
  'new zealand': 'NZ',
};

export const codeToFlagEmoji = (code?: string): string => {
  const clean = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '🌍';
  return String.fromCodePoint(
    0x1f1e6 + clean.charCodeAt(0) - 65,
    0x1f1e6 + clean.charCodeAt(1) - 65
  );
};

export const getCountryFlag = (countryName?: string, countryCode?: string): string => {
  if (countryCode && /^[A-Z]{2}$/i.test(countryCode.trim())) {
    return codeToFlagEmoji(countryCode);
  }
  const normalized = String(countryName || '').trim().toLowerCase();
  if (!normalized || normalized === 'not selected' || normalized === 'unknown') return '🌍';
  const mappedCode = COUNTRY_NAME_TO_CODE[normalized];
  return mappedCode ? codeToFlagEmoji(mappedCode) : '🌍';
};

export const getBrowserTimezone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
};

export const inferCountryFromTimezone = (tz?: string): { country?: string; code?: string } => {
  if (!tz) return {};
  return TIMEZONE_TO_COUNTRY[tz] || {};
};

async function fetchJsonWithTimeout(url: string, timeoutMs = 3500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function detectClientLocation(): Promise<DetectedClientLocation> {
  if (typeof window === 'undefined') return {};

  try {
    const cached = sessionStorage.getItem(SESSION_GEO_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as DetectedClientLocation;
      if (parsed && (parsed.country || parsed.timezone)) return parsed;
    }
  } catch {}

  if (inFlightGeoPromise) return inFlightGeoPromise;

  inFlightGeoPromise = (async () => {
    const tz = getBrowserTimezone();
    const tzGuess = inferCountryFromTimezone(tz);
    let result: DetectedClientLocation = {
      country: tzGuess.country,
      countryCode: tzGuess.code,
      timezone: tz || undefined,
    };

    const primary = await fetchJsonWithTimeout('https://ipwho.is/', 3500);
    if (primary && primary.success !== false && primary.country) {
      result = {
        country: String(primary.country).trim(),
        countryCode: primary.country_code ? String(primary.country_code).trim().toUpperCase() : tzGuess.code,
        region: primary.region ? String(primary.region).trim() : undefined,
        city: primary.city ? String(primary.city).trim() : undefined,
        timezone: primary.timezone?.id ? String(primary.timezone.id).trim() : (tz || undefined),
      };
    } else {
      const secondary = await fetchJsonWithTimeout('https://ipapi.co/json/', 3500);
      if (secondary && !secondary.error && (secondary.country_name || secondary.country)) {
        result = {
          country: String(secondary.country_name || secondary.country).trim(),
          countryCode: secondary.country_code ? String(secondary.country_code).trim().toUpperCase() : tzGuess.code,
          region: secondary.region ? String(secondary.region).trim() : undefined,
          city: secondary.city ? String(secondary.city).trim() : undefined,
          timezone: secondary.timezone ? String(secondary.timezone).trim() : (tz || undefined),
        };
      }
    }

    try {
      sessionStorage.setItem(SESSION_GEO_KEY, JSON.stringify(result));
    } catch {}

    return result;
  })();

  try {
    return await inFlightGeoPromise;
  } finally {
    inFlightGeoPromise = null;
  }
}

export interface ResolvedUserLocation {
  country: string;
  countryCode?: string;
  city?: string;
  region?: string;
  timezone?: string;
  cityRegionLabel: string;
  source: 'profile' | 'auto' | 'timezone' | 'none';
  flag: string;
  hasLocation: boolean;
}

export function resolveUserLocationDisplay(user: Partial<User>): ResolvedUserLocation {
  const profileCountry =
    user.country && user.country.trim() && user.country.trim().toLowerCase() !== 'not selected'
      ? user.country.trim()
      : '';
  const detectedCountry = user.detectedCountry?.trim() || '';
  const tzGuess = inferCountryFromTimezone(user.detectedTimezone);

  const country = profileCountry || detectedCountry || tzGuess.country || 'Not Set';
  const countryCode =
    user.detectedCountryCode ||
    COUNTRY_NAME_TO_CODE[country.toLowerCase()] ||
    tzGuess.code;

  const city = user.detectedCity?.trim() || undefined;
  const region = user.detectedRegion?.trim() || undefined;
  const timezone = user.detectedTimezone?.trim() || undefined;

  const cityRegionLabel = [city, region].filter(Boolean).join(', ');
  const source: ResolvedUserLocation['source'] = profileCountry
    ? 'profile'
    : detectedCountry
      ? 'auto'
      : tzGuess.country
        ? 'timezone'
        : 'none';

  return {
    country,
    countryCode,
    city,
    region,
    timezone,
    cityRegionLabel,
    source,
    flag: getCountryFlag(country, countryCode),
    hasLocation: country !== 'Not Set' || Boolean(cityRegionLabel) || Boolean(timezone),
  };
}
