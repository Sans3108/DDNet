import { deslugify, safeDecodeURIComponent, slugify } from './slugs.js';

export const INFO_URL = 'https://info.ddnet.org/info';
export const RELEASES_URL = 'https://ddnet.org/releases/maps.json';
export const STATUS_URL = 'https://ddnet.org/status/json/stats.json';
export const DEFAULT_MASTER_URL = 'https://master1.ddnet.org/ddnet/15/servers.json';

/**
 * Parses an http(s) URL on the ddnet.org domain (including www) and returns
 * null for non-ddnet URLs or invalid URL strings.
 */
export function parseDdnetUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && (url.hostname === 'ddnet.org' || url.hostname === 'www.ddnet.org')) {
      return url;
    }
  } catch {
    // Not a URL; treat as a plain name.
  }

  return null;
}

export function playerWebsiteUrl(name: string): string {
  return `https://ddnet.org/players/${slugify(name)}`;
}

export function mapperWebsiteUrl(name: string): string {
  return `https://ddnet.org/mappers/${slugify(name)}`;
}

export function playerDataUrl(name: string): string {
  return `https://ddnet.org/players/?json2=${encodeURIComponent(name)}`;
}

export function playerFinishedMapsUrl(name: string): string {
  return `https://ddnet.org/players/?json=${encodeURIComponent(name)}`;
}

export function playerSearchUrl(value: string): string {
  return `https://ddnet.org/players/?query=${encodeURIComponent(value)}`;
}

/**
 * Resolves a player name, website URL or API URL into the API data URL.
 */
export function resolvePlayerInput(nameOrUrl: string): string {
  const inputUrl = parseDdnetUrl(nameOrUrl);

  if (inputUrl && inputUrl.pathname.startsWith('/players/')) {
    if (inputUrl.searchParams.has('json2')) {
      inputUrl.protocol = 'https:';
      inputUrl.hostname = 'ddnet.org';
      return inputUrl.toString();
    }

    const playerPath = inputUrl.pathname.slice('/players/'.length).replace(/\/+$/, '');
    if (playerPath.length > 0) {
      const decoded = safeDecodeURIComponent(playerPath);
      return playerDataUrl(deslugify(decoded));
    }
  }

  return playerDataUrl(nameOrUrl);
}

export function mapDataUrl(mapName: string, country?: string | null): string {
  let url = `https://ddnet.org/maps/?json=${encodeURIComponent(mapName)}`;
  if (country) url += `&country=${encodeURIComponent(country)}`;
  return url;
}

export function mapSearchUrl(value: string): string {
  return `https://ddnet.org/maps/?query=${encodeURIComponent(value)}`;
}

export function mapperSearchUrl(value: string): string {
  return `https://ddnet.org/maps/?qmapper=${encodeURIComponent(value)}`;
}

export function latestFinishesUrl(filters?: { region?: string; serverType?: string }): string {
  let url = 'https://ddnet.org/maps/?latest=1';
  if (filters?.region) url += `&country=${encodeURIComponent(filters.region)}`;
  if (filters?.serverType) url += `&server=${encodeURIComponent(filters.serverType)}`;
  return url;
}

/**
 * Adds or replaces the region segment of a ddnet.org map website URL.
 */
export function mapWebsiteUrlWithRegion(website: string, region: string): string {
  const url = new URL(website);
  const segments = url.pathname.split('/').filter(Boolean);

  if (segments[0] === 'maps' && segments.length >= 2) {
    if (segments.length >= 3) segments[1] = region.toLowerCase();
    else segments.splice(1, 0, region.toLowerCase());
    url.pathname = `/${segments.join('/')}`;
  }

  return url.toString();
}
