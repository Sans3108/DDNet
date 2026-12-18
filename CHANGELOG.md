# Changelog

## 1.0.0-beta.2

API simplification, live-data accuracy fixes, official-first skin source fallback, footprint reductions, and an expanded offline test suite.

### Highlights

- **Single entry point:** `ddnet` is now the only import entry; `ddnet/web`, `ddnet/master` and the implicit schema subpaths were removed and everything is exported from the root entry. Bundlers still select the browser implementation automatically through the `browser` export condition, with the same public API as Node.js.
- **Options objects:** network factories keep `.new(input, options?)` while per-call flags move to trailing options objects (`{ force?, rankSource? }`, `findPlayer(value, { field?, ddraceOnly? })`). Value objects keep public constructors.
- **Typed results and errors:** all search/list APIs return arrays (`[]` when empty), unknown players/maps throw `DDNetError` with code `NOT_FOUND`, `-1` sentinels were replaced with `null`, and `DDNetError` now exposes `code`, `status`, `url` and `cause`. Refresh methods preserve the original error code/status/url. `finishedMaps` fails fast on the first map error and stops scheduling remaining map requests (completed maps stay cached).
- **Official-first skin fallback:** named 0.6 skins now resolve in reliability order: `skins.ddnet.org/skin/community/` → `skins.ddnet.org/skin/` → `skins.ddstats.tw` → `skins.tee.world`. The legacy `skins.scrumplex.net` proxy is no longer the default (it rejected whitespace names such as `Ablush NeoN`); `skinDbUrl` remains as an explicit single-source override and `skinSources`, `timeoutMs` and `fallbackOnError` are configurable. Added resolved-source caching, concurrent in-flight deduplication, per-source timeouts, and no negative caching.
- **Live data fixes:** added `points_last_year` / `globalLeaderboard.completionistLastYear`, `deleted_ranks` / `player.deletedRanks` (`DeletedRank`), `last_finishes[].type` nullability, latest-finish `visible_name` / `Finish.visibleName`, `Map` `median_time` fallback and nullable average times, `ServerRegion.OLD`, `Info` `contactUrls`/optional-field hardening, and `ServerStatuses` support for numeric or string `updated` plus optional `reload`.
- **Footprint:** `sharp` moved to `optionalDependencies` and is loaded lazily on first Node PNG operation; installs with `--omit=optional` skip ~22 MiB of platform binaries while data APIs and browser rendering remain usable. Published tarballs include only compiled JS and declarations (no source maps), `inlineSources` is disabled, and repeated schema unions were deduplicated. No new dependencies were added.
- **Structure and hardening:** decomposed the large `Player`/`Map` populate paths into focused builders (`playerBuilders`, `mapBuilders`, `mapRequest`), added a fail-fast bounded-concurrency helper, shared fetch validation/timeout helpers, and small single-purpose skin source helpers. Added per-part 0.7 skin timeouts, a 1024 px render-size cap, force-mode in-flight deduplication, independent resolved-source TTLs, and `http`/`www.ddnet.org` URL normalization.

### Breaking changes (beta)

- Package version is now `1.0.0-beta.2`; `ddnet/web` and `ddnet/master` subpath exports were removed (`package.json` export is now only `"."`).
- `.new`, `.search`, transitions (`toMap`, `toPlayer`), `getSkinFileBuf` and `findPlayer` now use trailing options objects instead of positional flags. `findPlayer(value, kind, options)` became `findPlayer(value, { field?, ddraceOnly? })`.
- Search/list methods return `[]` instead of `null`; unknown `Player.new`/`Map.new` inputs throw `DDNetError { code: 'NOT_FOUND' }`; `Finish.rank` is `Rank | null`; `Map.averageTimeSeconds`/`averageTimeString` are nullable; `MapStats`/`Finish`/`Release` `toMap` take `{ rankSource?, force? }`.
- `Player.getAllFinishedMapNames` was replaced by `finishedMapNames(options?) → Promise<string[]>` and `finishedMaps(options?) → Promise<Map[]>` (bounded concurrency, shared `Map` cache).
- `new DDNetError(reason, context)` now takes `(reason, { code?, status?, url?, cause? })`; new error codes include `INVALID_INPUT`, `NOT_FOUND`, `NETWORK`, `TIMEOUT`, `HTTP`, `INVALID_RESPONSE`, `SCHEMA`, `UNSUPPORTED_PLATFORM`, `MISSING_DEPENDENCY` and `UNKNOWN`.
- `ServerListStatuses` was renamed to `ServerStatuses`; `ServerStatus` fields now use unit-suffixed camelCase (`networkRxBytesPerSecond`, `packetsTxPerSecond`, `memoryTotalKb`, `hddUsedMb`, etc.); `ServerStatuses` exposes `reload`; `Player.hoursPlayedPast365days` became `hoursPlayedPast365Days`.
- `Info.news`, `Info.mapDownloadUrl`, `Info.version` and `Info.other.location` are nullable; `Info`/`Community` expose `contactUrls`.
- `TeeSkin6` default source changed to the official-first chain. `TeeSkin6` options now include `skinSources`, `timeoutMs`, `fallbackOnError`; `render` accepts `force`; `TeeSkin7` accepts `baseUrl` and `timeoutMs`; `render` sizes above 1024 now throw `INVALID_INPUT`; `renderTee` accepts optional 0.6 `skinOptions`, and invalid 0.7 part names in `renderTee` throw `INVALID_INPUT` instead of silently rendering `standard`.
- `sharp` is now an optional dependency; Node PNG rendering throws `DDNetError` with code `MISSING_DEPENDENCY` if it is not installed.
- `makeMasterRequest`/`getMasterSrvData`/`findPlayer` and all schemas/utilities are exported from the single root entry; removed `dist/Master.js`/`dist/WebMaster.js` entry files.

### Tests and validation

- Expanded to 134 deterministic, network-free tests using recorded live response fixtures (`test/fixtures/`) covering every class, helper, schema, endpoint, cache path, error code, URL resolution rule, master lookup, renderer geometry/color paths, skin source fallback/timeout/dedupe behavior, fail-fast concurrency/cancellation, Node/web codecs, and package export graph.
- Verified Prettier formatting, TypeScript build, `pnpm audit --prod`, TypeDoc generation, package tarball contents/size, and `node --test`.

### Notes / known limitations

- Browser CORS: upstream `/maps/` endpoints, `/status/json/stats.json`, per-type `/releases/<type>/maps.json` and `skins.ddnet.org/skin/skins.json` still lack `Access-Control-Allow-Origin`; use a proxy or upstream fix for those in browsers. Player endpoints, root releases, `info.ddnet.org`, the master server and skin PNGs from `skins.ddnet.org` work cross-origin.
- `Map` JSON `release`/rank timestamps can be 1–2 hours earlier than release pages due to upstream `mktime` handling; `Releases` remains the accurate display source for release times.
- 0.7 Teeworlds assets have no official `ddnet.org` skin database; `TeeSkin7` keeps the pinned upstream GitHub commit as default (configurable via `baseUrl`). The upstream `hands` part is not yet rendered as a separate layer.
- Per-map latest finish helpers remain bounded by the upstream global latest-500 window.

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
