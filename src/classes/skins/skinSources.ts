import type { SkinSource } from './skinTypes.js';

/**
 * Normalizes a base URL so skin names can be appended safely.
 */
export function normalizeSkinBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

/**
 * Creates a {@link SkinSource} that resolves `<baseUrl>/<encodedName>.png`.
 */
export function createSkinSource(id: string, baseUrl: string): SkinSource {
  const normalizedBaseUrl = normalizeSkinBaseUrl(baseUrl);

  return {
    id,
    buildUrl(name: string): string {
      return `${normalizedBaseUrl}${encodeURIComponent(name)}.png`;
    }
  };
}

/**
 * Built-in 0.6 skin sources ordered from most to least reliable, with official
 * DDNet skins first:
 *
 * 1. `skins.ddnet.org/skin/community/` — official host serving all official
 *    normal and community 0.6 skins, with CORS headers on 200 and 404.
 * 2. `skins.ddnet.org/skin/` — official normal-only directory, kept as a
 *    fallback if the community path is unavailable.
 * 3. `skins.ddstats.tw` — community-maintained merged mirror with broad
 *    coverage (bytes may differ from official skins).
 * 4. `skins.tee.world` — community mirror covering a smaller subset.
 */
export const DEFAULT_TEE_SKIN_6_SOURCES: readonly SkinSource[] = [
  createSkinSource('ddnet-community', 'https://skins.ddnet.org/skin/community/'),
  createSkinSource('ddnet-normal', 'https://skins.ddnet.org/skin/'),
  createSkinSource('ddstats', 'https://skins.ddstats.tw/'),
  createSkinSource('tee-world', 'https://skins.tee.world/')
];
