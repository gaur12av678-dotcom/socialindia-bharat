import { useState, useEffect } from 'react';
import { stopAllMediaPlayback } from '../utils/videoUtils';

export interface Route {
  path: string; // e.g. "watch" or "creator" or "home"
  param?: string; // e.g. videoId or username
  subTab?: string; // e.g. "videos" | "shorts" | "playlists" | "posts" | "community" | "about"
  searchParams?: Record<string, string>;
}

export function parseHash(hash: string): Route {
  let cleanHash = hash.replace(/^#\/?/, '');
  
  // If hash is empty, check window.location.pathname for clean URL routing
  if (!cleanHash && typeof window !== 'undefined' && window.location.pathname) {
    const cleanPath = window.location.pathname.replace(/^\//, '');
    if (cleanPath && cleanPath !== 'index.html') {
      cleanHash = cleanPath + (window.location.search || '');
    }
  }

  if (!cleanHash) {
    return { path: 'home' };
  }

  // Handle search params if any
  const [routePart, searchPart] = cleanHash.split('?');
  const searchParams: Record<string, string> = {};
  if (searchPart) {
    const params = new URLSearchParams(searchPart);
    params.forEach((val, key) => {
      searchParams[key] = val;
    });
  }

  const parts = routePart.split('/').filter(Boolean);
  let path = parts[0] || 'home';
  let param = parts[1] || undefined;
  let subTab: string | undefined = undefined;

  // Keep the existing Shorts page while exposing Clips URLs to users.
  if (path === 'clips') {
    path = 'shorts';
  }

  // Normalize legacy /community and /posts URLs to /explore
  if (path === 'community' || path === 'posts') {
    path = 'explore';
  }

  // Handle YouTube-style @handle and channel routes: /@handle, /@handle/clips, /@handle/about, etc.
  if (path.startsWith('@')) {
    param = path.substring(1);
    subTab = parts[1] || searchParams.tab || undefined;
    path = 'creator';
  } else if (path === 'channel' || path === 'user' || path === 'profile' || path === 'c' || path === 'creator') {
    path = 'creator';
    param = parts[1] ? parts[1].replace(/^@/, '') : undefined;
    subTab = parts[2] || searchParams.tab || undefined;
  }

  // Handle YouTube-style /watch?v=VIDEO_ID or /watch/VIDEO_ID
  if (path === 'watch') {
    if (!param && searchParams.v) {
      param = searchParams.v;
    } else if (!param && searchParams.id) {
      param = searchParams.id;
    }
  }

  // Handle /clips?v=VIDEO_ID or /clips/VIDEO_ID (plus legacy /shorts)
  if (path === 'shorts') {
    if (!param && searchParams.v) {
      param = searchParams.v;
    } else if (!param && searchParams.id) {
      param = searchParams.id;
    }
  }

  return { path, param, subTab, searchParams };
}

export function buildRoutePath(
  path: string,
  param?: string,
  searchParams?: Record<string, string>
): string {
  const rawPath = (path || 'home').replace(/^\/+/, '');
  let cleanPath = rawPath;
  if (rawPath === 'shorts') cleanPath = 'clips';
  else if (rawPath === 'login') cleanPath = 'signin';
  else if (rawPath === 'community' || rawPath === 'posts') cleanPath = 'explore';
  else if (rawPath === 'playlist') cleanPath = 'playlists';

  let pathname = cleanPath === 'home' ? '/' : `/${cleanPath}`;
  if (cleanPath === 'creator' && param) {
    const cleanHandle = param.replace(/^@/, '');
    pathname = `/@${encodeURIComponent(cleanHandle)}`;
  } else if (param && cleanPath !== 'home') {
    pathname += `/${encodeURIComponent(param)}`;
  }
  if (searchParams) {
    const query = new URLSearchParams(searchParams).toString();
    if (query) {
      pathname += `?${query}`;
    }
  }
  return pathname;
}

function getCanonicalUrlForLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const rawHash = window.location.hash || '';
  const hasLegacyHash = rawHash.startsWith('#/') || rawHash === '#';
  const currentPathname = window.location.pathname || '/';
  const needsAliasUpgrade =
    currentPathname === '/login' ||
    currentPathname.startsWith('/login/') ||
    currentPathname === '/community' ||
    currentPathname.startsWith('/community/') ||
    currentPathname === '/posts' ||
    currentPathname.startsWith('/posts/') ||
    currentPathname === '/shorts' ||
    currentPathname.startsWith('/shorts/') ||
    currentPathname.startsWith('/playlist/');

  if (!hasLegacyHash && !needsAliasUpgrade) return null;

  const parsed = parseHash(rawHash);
  const subTabSuffix =
    parsed.path === 'creator' && parsed.param && parsed.subTab
      ? `/${parsed.subTab === 'shorts' ? 'clips' : parsed.subTab === 'community' ? 'posts' : parsed.subTab}`
      : '';
  const queryParams = parsed.searchParams && Object.keys(parsed.searchParams).length > 0
    ? parsed.searchParams
    : undefined;
  const basePath = buildRoutePath(parsed.path, parsed.param, subTabSuffix ? undefined : queryParams);
  if (subTabSuffix) {
    const qs = queryParams ? new URLSearchParams(queryParams).toString() : '';
    return `${basePath}${subTabSuffix}${qs ? `?${qs}` : ''}`;
  }
  return basePath;
}

const ROUTE_CHANGE_EVENT = 'socialindia:routechange';

export function useRouter() {
  const [currentRoute, setCurrentRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const upgradeLegacyUrl = () => {
      const upgraded = getCanonicalUrlForLocation();
      if (!upgraded) return;
      try {
        if (window.location.pathname + window.location.search !== upgraded || window.location.hash) {
          window.history.replaceState(null, '', upgraded);
        }
      } catch {}
    };

    upgradeLegacyUrl();

    const handleRouteChange = () => {
      upgradeLegacyUrl();
      stopAllMediaPlayback();
      setCurrentRoute(parseHash(window.location.hash));
    };

    window.addEventListener('hashchange', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener(ROUTE_CHANGE_EVENT, handleRouteChange);
    return () => {
      window.removeEventListener('hashchange', handleRouteChange);
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener(ROUTE_CHANGE_EVENT, handleRouteChange);
    };
  }, []);

  const navigate = (path: string, param?: string, searchParams?: Record<string, string>) => {
    stopAllMediaPlayback();
    const targetUrl = buildRoutePath(path, param, searchParams);
    try {
      if (window.location.pathname + window.location.search !== targetUrl || window.location.hash) {
        window.history.pushState(null, '', targetUrl);
      }
      window.dispatchEvent(new Event(ROUTE_CHANGE_EVENT));
    } catch {
      window.location.assign(targetUrl);
    }
  };

  return {
    route: currentRoute,
    navigate,
    back: () => {
      stopAllMediaPlayback();
      window.history.back();
    },
  };
}
