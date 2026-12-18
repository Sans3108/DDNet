# DDNet Readme

[![NPM Version](https://img.shields.io/npm/v/ddnet?logo=npm)](https://www.npmjs.com/package/ddnet) [![NPM Downloads](https://img.shields.io/npm/dm/ddnet?logo=npm&label=Downloads)](https://www.npmjs.com/package/ddnet) [![GitHub Issues or Pull Requests](https://img.shields.io/github/issues/Sans3108/DDNet?logo=github&label=Issues)](https://github.com/Sans3108/DDNet/issues)

A runtime-independent TypeScript package for interacting with data from ddnet.org, with Node.js and web/browser support.

> **Beta:** the current major version is published as `1.0.0-beta.x` while the 1.0 API stabilizes.

## Why?

I was bored, and also I needed a decent package to use for interacting with ddnet.org programatically. It is also my first package and I tried my best to make it as good as possible.

### Notice

This package is TypeScript-first and relies on its type definitions; plain JavaScript usage is expected to validate its own inputs.

## Installation

Using your node package manager of choice, for example `pnpm`:

```sh
$ pnpm add ddnet
```

`ddnet` has one public entry point. Everything is imported from `ddnet`:

```ts
import { Player, Map, findPlayer, TeeSkin6, DDNetError } from 'ddnet';
```

## Node.js and web/browser usage

The package uses the runtime's native `fetch`, an in-memory TTL cache, and either Node.js (with the optional `sharp` dependency for PNG decoding/encoding) or the browser Canvas APIs for skin rendering. Bundlers automatically select the browser implementation through the `browser` export condition; the public API is identical in both runtimes.

```ts
import { Player, TeeSkin7 } from 'ddnet';

const player = await Player.new('Sans3108');
const pngBytes = await new TeeSkin7().render({ size: 128 }); // Uint8Array (Buffer on Node.js)
```

> **Dependency note:** `sharp` is an optional dependency used lazily only by the Node.js build for PNG decoding/encoding and `saveFilePath`. Normal installs install it as usual; installs with `--omit=optional` (or unsupported platforms) can still use every data API and browser rendering, while Node PNG rendering throws a `DDNetError` with code `MISSING_DEPENDENCY` if `sharp` is unavailable. The browser build never imports `sharp` or Node built-ins.

> **Browser CORS note:** `ddnet.org` currently sends CORS headers for player endpoints, the global releases list, `info.ddnet.org`, the master server, and skin PNGs (`skins.ddnet.org` sends CORS on both 200 and 404). The upstream `/maps/` endpoints (map JSON, map search, mapper search, latest finishes), `/status/json/stats.json`, per-type `/releases/<type>/maps.json` files and `skins.ddnet.org/skin/skins.json` do not send `Access-Control-Allow-Origin`; browser apps need a same-origin proxy (or an upstream CORS fix) for `Map`, `Mapper.search`, latest finishes, `ServerStatuses`, and per-type releases. You can wrap `globalThis.fetch` with a proxy in the meantime.

## Options and error contracts

Network models keep static `.new(input, options?)` factories, while value objects use public constructors. Per-call flags are passed in trailing options objects:

```ts
import { Player, Map, Releases, ServerRegion } from 'ddnet';

await Player.new('Sans3108', { force: true });
await Map.new('Kobra 4', { rankSource: ServerRegion.GER, force: true });
await Map.search('Kobra', { rankSource: ServerRegion.GER, force: true });
await Player.search('Sans', { force: true });
await Releases.new({ force: true });

const player = await Player.new('Sans3108');
await player.finishes.recent[0].toMap({ rankSource: ServerRegion.GER, force: true });
```

- `force: true` bypasses the in-memory response cache for that call.
- `rankSource` pulls map ranks from a region (`ServerRegion`), `null` explicitly forces global ranks, and omitting it infers the region from a supplied ddnet.org map URL (or uses global ranks for a plain map name).
- Search and list APIs always return arrays (`[]` when empty), including `Player.search`, `Map.search`, `Mapper.search`, `getLatestFinishes`, and `findPlayer`.
- `ServerStatuses.new()` is the one uncached network factory and intentionally takes no options because its feed is live.
- Singular `Player.new` / `Map.new` lookups throw on unknown entities instead of returning malformed objects.
- Sentinel values such as `-1` are gone: unavailable ranks are `null`, and unavailable map average times use `null`.

All library errors are `DDNetError` instances with a machine-readable `code`, plus optional `status` (HTTP status), `url`, and `cause`:

```ts
import { Player, DDNetError } from 'ddnet';

try {
  await Player.new('NoSuchPlayer');
} catch (error) {
  if (error instanceof DDNetError) {
    if (error.code === 'NOT_FOUND') {
      console.log('Unknown player, map or HTTP 404:', error.url);
    } else if (error.code === 'SCHEMA') {
      console.log('Unexpected payload shape:', error.cause);
    }
  }
}
```

Error codes: `INVALID_INPUT` (invalid options/arguments), `NOT_FOUND` (unknown player/map or HTTP 404), `NETWORK` (fetch/body failure), `TIMEOUT` (per-request timeout), `HTTP` (non-OK status other than 404), `INVALID_RESPONSE` (malformed JSON/PNG or wrong content type), `SCHEMA` (payload failed schema validation), `UNSUPPORTED_PLATFORM` (missing runtime capability), `MISSING_DEPENDENCY` (missing optional dependency such as `sharp`), and `UNKNOWN`.

## Example Usage

### Player class examples

Import the `Player` class from the package and create a new instance of it.

```ts
import { Player } from 'ddnet';

const me = await Player.new('Sans3108');

console.log(me);
/*
Player {
  name: 'Sans3108',
  url: 'https://ddnet.org/players/Sans3108',
  globalLeaderboard: GlobalLeaderboard {
    completionist: { placement: 7023, points: 5182 },
    completionistLastYear: ...,
    completionistLastMonth: { placement: 5516, points: 138 },
    completionistLastWeek: { placement: 5202, points: 35 },
    team: null,
    rank: null
  },
  totalCompletionistPoints: 33375,
  favoriteServer: 'GER',
  finishes: {
    first: Finish {
      timestamp: 1628418102000,
      mapName: 'Multeasymap',
      timeSeconds: 2484.68,
      timeString: '41:24⁶⁷',
      rank: null,
      region: 'UNK',
      players: [Array],
      visibleName: null,
      mapType: null
    },
    recent: [ ... ]
  },
  deletedRanks: [ ... ],
  hoursPlayedPast365Days: ...,
  ... (lots of other data)
}
*/
```

You probably wouldn't want to log everything, just what you need. Examples below show how to log out the points of the player, the first finished map's name and the map with fastest finish time out of all the novice maps:

```ts
// Points
import { Player } from 'ddnet';
const player = await Player.new('Sans3108');

console.log(player.globalLeaderboard.completionist?.points); // 5182
```

```ts
// First finish
import { Player } from 'ddnet';
const player = await Player.new('Sans3108');

console.log(player.finishes.first.mapName); // "Multeasymap"
```

```ts
// Fastest finish time of all novice maps
import { Player, isCompletedMapStats } from 'ddnet';
const player = await Player.new('Sans3108');

const completed = player.serverTypes.Novice.maps.filter(isCompletedMapStats);
const fastestTime = completed.sort((a, b) => a.bestTimeSeconds - b.bestTimeSeconds)[0];

console.log(`${fastestTime.mapName} ${fastestTime.bestTimeString}`); // "Tangerine 00:42⁸⁶"
```

```ts
// Finished map names or full Map objects (bounded concurrency, shared Map cache)
import { Player, ServerRegion } from 'ddnet';
const player = await Player.new('Sans3108');

const names = await player.finishedMapNames(); // string[]
const maps = await player.finishedMaps({ rankSource: ServerRegion.GER, concurrency: 8 }); // Map[]
```

`finishedMaps` uses bounded concurrency (default 8) and fails fast on the first map error, skipping unstarted map requests while already-fetched maps remain cached. Use `finishedMapNames` plus individual `Map.new` calls when you need custom partial-failure handling.

### Master server player lookup

`findPlayer` searches the DDNet master server and returns every matching client with its server addresses and reported skin data. By default it matches exact names and searches all shape-compatible servers; pass `{ field: 'clan' }` or `{ ddraceOnly: true }` to change the search.

```ts
import { findPlayer } from 'ddnet';

const found = await findPlayer('nameless tee', { ddraceOnly: true });

if (found.length === 0) {
  console.log('Player not found.');
} else {
  for (const p of found) {
    console.log(p.name, p.server.addresses[0], p.skin);
  }
}
```

### Map class examples

Let's say you're not interested in player data that much, and you want to check out on some maps, to do that:

```ts
import { Map } from 'ddnet';
const map = await Map.new('Kobra 4');

console.log(map);
/*
Map {
  name: 'Kobra 4',
  url: 'https://ddnet.org/maps/Kobra-32-4',
  thumbnailUrl: 'https://ddnet.org/ranks/maps/Kobra_4.png',
  webPreviewUrl: 'https://ddnet.org/mappreview/?map=Kobra+4',
  type: 'Novice',
  points: 4,
  difficulty: 4,
  mappers: [
    Mapper {
      name: 'Zerodin',
      mapShowcaseUrl: 'https://ddnet.org/mappers/Zerodin',
      playerUrl: 'https://ddnet.org/players/Zerodin'
    }
  ],
  releasedTimestamp: 1438531140000,
  ... (lots of other data)
}
*/
```

Like before, this may be a bit much, so let's see some examples. Here are some showcasing how to get a map's author, the number of points it awards upon completion, and the current time record:

```ts
// Author

import { Map } from 'ddnet';

const map = await Map.new('Grandma');
console.log(map.mappers[0].name); // "Fňokurka oo7"

// If the map has multiple authors, then:
const map = await Map.new('Nagi');
console.log(map.mappers.map(a => a.name).join(' & ')); // "Cøke & Arrow"
```

```ts
// Points
import { Map } from 'ddnet';

const map = await Map.new('EasyRight');

console.log(map.points); // 4
```

```ts
// Current record
import { Map } from 'ddnet';

const map = await Map.new('Baby Aim 1.0');

console.log(`${map.finishes[0].players[0].name} ${map.finishes[0].timeString}`); // "Cireme 06:25"
```

```ts
// Regional ranks
import { Map, ServerRegion } from 'ddnet';

const germanMap = await Map.new('Kobra 4', { rankSource: ServerRegion.GER });
```

### Skin rendering

The library renders still images of any tee skin in the official idle pose using the client's geometry, layer order, color clamping, and 4x supersampled premultiplied composition. Skins are returned as PNG bytes (`Buffer` on Node.js, `Uint8Array` on web). `saveFilePath` is supported on Node.js and throws `UNSUPPORTED_PLATFORM` on the web backend.

#### 0.6 (DDNet) skins

With inspiration from [TeeAssembler-2.0](https://github.com/AlexIsTheGuy/TeeAssembler-2.0) by [AlexIsTheGuy](https://github.com/AlexIsTheGuy) and help from [Patiga](https://github.com/Patiga)'s [Tee Rendering documentation](https://github.com/heinrich5991/libtw2/blob/master/doc/tee_rendering.md). It is able to render any 0.6 skin from either a skin name or image bytes (`Uint8Array`/`Buffer`).

Named 0.6 skins are resolved sequentially through configured sources ordered from most to least reliable, with official DDNet sources first:

1. `https://skins.ddnet.org/skin/community/` — official host serving all official 0.6 skins (normal + community), CORS-safe on 200 and 404.
2. `https://skins.ddnet.org/skin/` — official normal-skin fallback.
3. `https://skins.ddstats.tw/` — community-maintained merged mirror for skins missing from the official database (bytes may differ from official skins).
4. `https://skins.tee.world/` — smaller community mirror fallback.

Missing skins (`400`/`404`/`410` or invalid image responses) fall through automatically; provider errors (`5xx`, network failures, timeouts) also fall through by default. Per-source timeouts default to 5 seconds, successful responses are cached, and concurrent identical requests (same skin and force mode) are deduplicated. No negative caching is performed.

Example usage:

```ts
import { TeeSkin6, createSkinSource } from 'ddnet';

const mySkin = new TeeSkin6({ skinResource: '10Fox' });
const rendered = await mySkin.render(); // PNG bytes (Buffer on Node.js, Uint8Array on web)

// Or optionally, save it to a file by providing a file path
await mySkin.render({ saveFilePath: 'my-skin.png' }); // Still returns PNG bytes (Node.js only for saveFilePath)

// Configure sources or keep the legacy single-source override
const custom = new TeeSkin6({
  skinResource: 'Ablush NeoN',
  skinDbUrl: 'https://skins.example.test/skin/' // explicit single-source override
});
const withSources = new TeeSkin6({
  skinResource: 'Ablush NeoN',
  skinSources: [createSkinSource('official', 'https://skins.ddnet.org/skin/community/'), createSkinSource('mirror', 'https://skins.example.test/')],
  timeoutMs: 5000,
  fallbackOnError: true
});
```

_my-skin.png_

![Skin Render Output](https://raw.githubusercontent.com/Sans3108/DDNet/master/misc/my-skin.png)

You can also customize the emote, and direction the tee is looking towards:

```ts
import { TeeSkin6, TeeSkinEyeVariant } from 'ddnet';

const mySkin = new TeeSkin6({ skinResource: '10Fox' });

await mySkin.render({
  saveFilePath: 'my-skin-happy-left.png',
  eyeVariant: TeeSkinEyeVariant.happy,
  viewAngle: 180 // left, since 0 is right
});
```

_my-skin-happy-left.png_

![Skin Render Output](https://raw.githubusercontent.com/Sans3108/DDNet/master/misc/my-skin-happy-left.png)

#### 0.7 (Teeworlds) skins

Very similar to 0.6 skins, the only difference being how the instance is initialized. Assets are fetched from a pinned commit in the official Teeworlds repository by default, or from a custom `baseUrl` serving `<part>/<name>.png` files. There is currently no official `ddnet.org` 0.7 skin database.

Example usage:

```ts
import { TeeSkin7, Color } from 'ddnet';

const skin = new TeeSkin7({
  body: 'fox',
  marking: 'fox',
  eyes: 'negative'
});

const rendered = await skin.render({
  customColors: {
    bodyTWcode: 1102443,
    markingTWcode: -485425166,
    feetTWcode: 1102450,
    eyesTWcode: 1441632
  }
}); // PNG bytes (Buffer on Node.js, Uint8Array on web)

// Or optionally, save it to a file by providing a file path
// Tip: You can import and use the Color class to easily specify colors instead of pasting numbers
await skin.render({
  customColors: {
    bodyTWcode: Color.from('#d85407').to('tw'),
    markingTWcode: Color.from('#ffae7098').to('tw'),
    feetTWcode: Color.from('#723920').to('tw'),
    eyesTWcode: Color.from('#161414').to('tw')
  },
  saveFilePath: 'fox.png'
}); // Still returns PNG bytes (Node.js only for saveFilePath)
```

_fox.png_

![Skin Render Output](https://raw.githubusercontent.com/Sans3108/DDNet/master/misc/fox.png)

Other customizations remain the same between 0.6 and 0.7 skins such as the emote, eye direction etc.

> **0.7 asset note:** The pinned Teeworlds repository also contains a `hands` part which is not yet rendered as a separate layer; `renderTee` rejects unknown 0.7 part names with `INVALID_INPUT` instead of silently falling back to `standard`.

## Cache

Responses are cached in memory with a TTL using a dependency-free, runtime-independent store (no SQLite file is written). Caches live per process and are never shared across runtimes. `CacheManager` accepts an optional custom store as its third constructor argument if you need different storage.

Payloads are validated with their schemas _before_ being stored, so malformed responses are never cached. You can change the TTL for newly cached items and clear a class's cache:

```ts
Player.setTTL(60 * 60 * 1000); // 1 hour for newly cached entries
await Player.clearCache();
```

<sub>\* _Applies to newly added items_</sub>

## Building

For building this package yourself you will need the latest LTS version of Node.JS, and some knowledge of typescript. Package manager choice should not matter, but for smooth operations I recommend `pnpm`.

The package runtime supports Node.js 20.9 or newer. The pinned `pnpm@10.33.0` used by the build scripts and CI requires Node.js 22.13 or newer (CI tests Node 22 and 24).

First, clone the repository and navigate to it:

```
$ git clone https://github.com/Sans3108/DDNet.git
$ cd DDNet
```

Install the dependencies with:

```
$ pnpm install
```

After that, you're ready to open up the project in your code editor of choice, or, if you don't wish to change anything, build and test the project with:

```
$ pnpm build
$ pnpm test
```

Additionaly you may re-build the `typedoc` documentation website with:

```
$ pnpm typedoc
```

And after that everything in the `/docs` directory should be up to date with your changes.

## Contributions & Notes

Help is always appreciated, if you are able to contribute and have the know-how, please do! I will look over every PR and potentially we can integrate your changes!

This readme may not showcase everything, but that's why the [documentation website](https://ddnet.js.org) exists! Please check it out, explore and find what you need there if it wasn't shown here.

If something is missing or you would like to suggest something please [submit an issue](https://github.com/Sans3108/DDNet/issues/new) about it!

If you've made it this far and you consider this package useful, please consider starring [this repository](https://github.com/Sans3108/DDNet) so more people can see it!

[![GitHub Repo stars](https://img.shields.io/github/stars/Sans3108/DDNet)](https://github.com/Sans3108/DDNet)

Any bugs can be reported [here](https://github.com/Sans3108/DDNet/issues) or on discord by adding me: `Sans#0001`.
