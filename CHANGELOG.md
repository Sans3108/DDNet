# Changelog

## 1.0.0-beta.1

First 1.0 beta. Includes all changes from the previous audit PRs (#162–#171) plus the runtime-independent web build, official-client skin rendering rewrite, and breaking cleanups below.

### Highlights

- **Web/browser entry (`ddnet/web`, `browser` export condition):** runs on native `fetch` and an in-memory TTL cache, with Canvas/OffscreenCanvas PNG decode/encode for skin rendering. Node and web entries share the same pure renderer and public API; web outputs are `Uint8Array` (Node returns `Buffer`).
- **Runtime-independent core:** removed `axios`, `keyv`, `@keyv/sqlite`, and native `sqlite3`. Networking uses the runtime's global `fetch`; caching is a dependency-free in-memory TTL store (optional custom store supported via `CacheManager`'s third constructor argument). `sharp` remains only on the Node entry for PNG codec + `saveFilePath`.
- **Official-client skin rendering:** ported DDNet 0.6 and Teeworlds 0.7 idle geometry, layer order, eye placement/blink, foot sizing, color clamping, grayscale-before-tint, marking alpha, 4× supersampled bilinear sampling, and premultiplied float compositing. Output sizes are exact and consistent across platforms.
- **Dependency security:** updated `sharp` to `^0.35.6` and `zod` to `^4.6.7`; `pnpm audit --prod` reports no known vulnerabilities.

### Fixed bugs and edge cases

- Fixed `Player.search`, `Player.getAllFinishedMapNames`, and `Map.search` double-encoding search/query API URLs, and added exact-URL tests for all endpoint helpers.
- Validate API JSON/PNG payloads before writing them to cache; malformed responses no longer poison the cache for the full TTL.
- Fixed unbound `clearCache`/`setTTL` static cache methods, expired-key `has()`, and documented TTLs.
- Fixed `timeString` centisecond rollover and `NaN`/`Infinity` output; `slugify` now matches `ddnet.py` including `+`, `\`, and astral code points; `dePythonifyTime` parses naive API datetimes deterministically as Europe/Berlin.
- Fixed `Player.new`/`Map.new` handling of website/regional/API URLs; map slugs decode safely; explicit `null` `rankSource` now forces global ranks.
- Fixed master info schema dropping connecting/legacy clients and stripping 0.6 custom skin colors; `findPlayer` returns every matching client and exposes top-level `skin` alongside `server.addresses`.
- Added `ServerType.event` / `Servers.Event` and Event points (`4×stars`); unknown point fallback is no longer negative.
- `Player.populate` tolerates omitted server-type entries (including older cached/Event-less payloads); unranked players (`points.rank: null`) no longer throw.
- `Map.search` accepts omitted `Unknown Mapper`; incomplete release metadata defaults safely; `Mapper.search` returns `null` on empty results.
- `Color` alpha is consistently normalized to 0–1; `to('tw')` now emits alpha byte 255 for opaque colors; `NaN` alpha is treated as opaque.
- `Info` no longer requires or special-cases the `servers-kog` block; other communities remain a generic pass-through.

### Breaking changes (beta)

- Package version is now `1.0.0-beta.1`; public API/type cleanups are allowed during 1.0 betas.
- Cache backing changed from `ddnet_cache.sqlite`/keyv to an in-memory TTL store (no filesystem writes); `CacheManager` no longer depends on Node or SQLite.
- `makeMasterRequest()` now throws `DDNetError` on failure and returns a plain object (no longer returns `DDNetError` as a value).
- `makeMasterRequest` requests no longer send a `Cache-Control` header (required for browser CORS compatibility).
- `Color.to('tw')` now writes `0xff` in the alpha byte for opaque colors; zero alpha bytes from raw 24-bit codes are still treated as opaque for compatibility.
- `Player.url`, `Partner.url`, and `Mapper.playerUrl` now use canonical ddnet.org slug URLs; URL inputs accept both canonical slugs and percent-encoded paths.
- `render`/`renderTee`/skin helper outputs are typed as `Uint8Array` (`Buffer` on Node.js at runtime); skin utility helpers (`getImgSize`, `reorderBody`, `convertToGrayscale`, `tint`) now accept/return PNG bytes instead of leaking `sharp.OutputInfo`.
- `TeeSkin7` assets are fetched from Teeworlds commit `5d682733e482950f686663c129adc4b751c8d790` instead of moving `master`.
- `Info` schema/types no longer include the `servers-kog` field.

### Notes / known limitations

- Browser CORS: upstream `ddnet.org/maps/` and `/status/` endpoints currently lack `Access-Control-Allow-Origin`; browser `Map`/`ServerListStatuses` requests require a proxy or upstream CORS change.
- `findPlayer(value, kind, { ddraceOnly })` defaults to `false` (searches all shape-compatible servers); set `ddraceOnly: true` to restrict to `DDraceNetwork`.
- Per-map latest finish helpers keep returning the same global latest-500 window from upstream; results remain bounded by that upstream endpoint.
- `unpackTwColor` treats a zero alpha byte in a packed TW code as opaque for compatibility with 24-bit codes; the official 0.7 client treats a literal alpha byte 0 on markings as transparent, so this is the one intentional alpha divergence.
- Existing open PRs #162–#171 are superseded/incorporated by the `next` branch.
