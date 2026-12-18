import { mapDataUrl, parseDdnetUrl } from '../../internal/endpoints.js';
import { deslugify, safeDecodeURIComponent } from '../../internal/slugs.js';
import type { MapRequestOptions } from '../../options.js';
import { ServerRegion, isServerRegion } from '../../util.js';

/**
 * The resolved ddnet.org API request and rank source for a map input.
 */
export interface ResolvedMapRequest {
  url: string;
  rankSource: ServerRegion | null;
}

/**
 * Resolves a map name, website URL or API URL into the API request URL and
 * the rank source encoded by that input. Explicit `rankSource` options override
 * any rank source found in a URL; `null` explicitly forces global ranks.
 */
export function resolveMapRequest(nameOrUrl: string, options: MapRequestOptions = {}): ResolvedMapRequest {
  const hasExplicitRankSource = options.rankSource !== undefined;
  const inputUrl = parseDdnetUrl(nameOrUrl);

  if (inputUrl && inputUrl.pathname.startsWith('/maps/')) {
    if (inputUrl.searchParams.has('json')) {
      const country = inputUrl.searchParams.get('country')?.toUpperCase();
      const urlRankSource = country && isServerRegion(country) ? country : null;
      const effectiveRankSource = hasExplicitRankSource ? options.rankSource! : urlRankSource;
      const mapName = inputUrl.searchParams.get('json') ?? '';

      return { url: mapDataUrl(mapName, effectiveRankSource), rankSource: effectiveRankSource };
    }

    const segments = inputUrl.pathname.split('/').filter(Boolean);
    if (segments[0] === 'maps' && segments.length >= 2) {
      const slug = safeDecodeURIComponent(segments[segments.length - 1]);
      const mapName = deslugify(slug);
      const regionSegment = segments.length >= 3 ? segments[segments.length - 2].toUpperCase() : undefined;
      const urlRankSource = regionSegment && isServerRegion(regionSegment) ? regionSegment : null;
      const effectiveRankSource = hasExplicitRankSource ? options.rankSource! : urlRankSource;

      return { url: mapDataUrl(mapName, effectiveRankSource), rankSource: effectiveRankSource };
    }
  }

  return { url: mapDataUrl(nameOrUrl, options.rankSource), rankSource: options.rankSource ?? null };
}
