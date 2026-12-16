# DDNet Readme

[![NPM Version](https://img.shields.io/npm/v/ddnet?logo=npm)](https://www.npmjs.com/package/ddnet) [![NPM Downloads](https://img.shields.io/npm/dm/ddnet?logo=npm&label=Downloads)](https://www.npmjs.com/package/ddnet) [![GitHub Issues or Pull Requests](https://img.shields.io/github/issues/Sans3108/DDNet?logo=github&label=Issues)](https://github.com/Sans3108/DDNet/issues)

A runtime-independent TypeScript package for interacting with data from ddnet.org, with Node.js and web/browser builds.

> **Beta:** the current major version is published as `1.0.0-beta.x` while the 1.0 API stabilizes.

## Why?

I was bored, and also I needed a decent package to use for interacting with ddnet.org programatically. It is also my first package and I tried my best to make it as good as possible.

### Notice

This package heavily relies on the type checker for a lot of things, I cannot guarantee safe usage with plain/vanilla JavaScript!

## Installation

Using your node package manager of choice, for example `pnpm`:

```
$ pnpm add ddnet
```

## Web / Browser usage

The package ships a browser/worker entry point that uses the runtime's native `fetch`, an in-memory TTL cache, and Canvas APIs for skin rendering. Bundlers can also select it automatically through the `browser` export condition; CDNs/workers can import the explicit `ddnet/web` subpath:

```ts
import { Player, TeeSkin7 } from 'ddnet/web';

const player = await Player.new('Sans3108');
const pngBytes = await new TeeSkin7().render({ size: 128 }); // Uint8Array
```

The same API is available on the Node.js entry (`import ... from 'ddnet'`), which uses `sharp` for PNG decoding/encoding and returns `Buffer` instances (which are `Uint8Array`s).

> **Dependency note:** `sharp` is a regular dependency used only by the Node entry for PNG decoding/encoding and `saveFilePath`; the web entry never imports it, so browser bundlers exclude it from web bundles, though npm still installs it for the package.

> **Browser CORS note:** `ddnet.org` currently sends CORS headers for the player, releases, master, info, and skin hosts, so `Player`, `Releases`, `Info`, `findPlayer`, and skin rendering work directly from browsers. The upstream `/maps/` and `/status/` endpoints currently do not send `Access-Control-Allow-Origin`; browser apps need a same-origin proxy (or an upstream CORS fix) for `Map` and `ServerListStatuses` requests. You can wrap `globalThis.fetch` with a proxy in the meantime.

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
    team: null,
    rank: null,
    completionistLastMonth: { placement: 5516, points: 138 },
    completionistLastWeek: { placement: 5202, points: 35 }
  },
  totalCompletionistPoints: 33375,
  favoriteServer: 'GER',
  finishes: Finishes {
    first: Finish {
      timestamp: 1628418102000,
      mapName: 'Multeasymap',
      timeSeconds: 2484.68,
      timeString: '41:24⁶⁷',
      rank: [Object],
      region: 'UNK',
      players: [Array]
    },
    recent: [
      [RecentFinish],
      ...
    ]
  },
  ... (lots of other data)
}
*/
```

You probably wouldn't want to log everything, just what you need. Examples below show how to log out the points of the player, the first finished map's name and the map with fastest finish time out of all the novice maps:

```js
// Points
import { Player } from 'ddnet';
const player = await Player.new('Sans3108');

console.log(player.globalLeaderboard.completionist?.points); // 5182
```

```js
// First finish
import { Player } from 'ddnet';
const player = await Player.new('Sans3108');

console.log(player.finishes.first.mapName); // "Multeasymap"
```

```js
// Fastest finish time of all novice maps
import { Player, isCompletedMapStats } from 'ddnet';
const player = await Player.new('Sans3108');

const completed = player.serverTypes.Novice.maps.filter(isCompletedMapStats);
const fastestTime = completed.sort((a, b) => a.bestTimeSeconds - b.bestTimeSeconds)[0];

console.log(`${fastestTime.mapName} ${fastestTime.bestTimeString}`); // "Tangerine 00:42⁸⁶"
```

### Master server player lookup

`findPlayer` searches the DDNet master server and returns each matching client with its server addresses and reported skin data. By default it searches all shape-compatible servers; pass `{ ddraceOnly: true }` to restrict results to `game_type === 'DDraceNetwork'` servers.

```ts
import { findPlayer } from 'ddnet';

const found = await findPlayer('nameless tee', 'name', { ddraceOnly: true });

if (found) {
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

### Skin rendering

The library renders still images of any tee skin in the official idle pose using the client's geometry, layer order, color clamping, and 4x supersampled premultiplied composition. Skins are returned as PNG bytes (`Buffer` on Node.js, `Uint8Array` on web). `saveFilePath` is supported on Node.js and throws on the web backend.

0.6 skins are fetched from `https://skins.scrumplex.net/skin/` unless a local `Uint8Array`/`Buffer` is passed as `skinResource`. 0.7 assets are fetched from a pinned commit in the official Teeworlds repository.

#### 0.6 (DDNet) skins

With inspiration from [TeeAssembler-2.0](https://github.com/AlexIsTheGuy/TeeAssembler-2.0) by [AlexIsTheGuy](https://github.com/AlexIsTheGuy) and help from [Patiga](https://github.com/Patiga)'s [Tee Rendering documentation](https://github.com/heinrich5991/libtw2/blob/master/doc/tee_rendering.md). It is able to render any 0.6 skin from either a skin name or image bytes (`Uint8Array`/`Buffer`).

Example usage:

```ts
import { TeeSkin6 } from 'ddnet';

const mySkin = new TeeSkin6({ skinResource: '10Fox' });
const rendered = await mySkin.render(); // PNG bytes (Buffer on Node.js, Uint8Array on web)

// Or optionally, save it to a file by providing a file path
await mySkin.render({ saveFilePath: 'my-skin.png' }); // Still returns PNG bytes (Node.js only for saveFilePath)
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

Very similar to 0.6 skins, the only difference being how the instance is initialized.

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
