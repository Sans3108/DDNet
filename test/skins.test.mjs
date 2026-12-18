import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { fillRect, importDDNet, makePngResponse, makeRaw, makeSolidPng, pixelAt, toRawPng, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Color, DDNetError, TeeSkin6, TeeSkin7, TeeSkinEyeVariant, assertSkinPart, convertToGrayscale, createSkinSource, getImgSize, renderTee, reorderBody, tint } = mod;
const { grayscaleRaw, renderTee6Raw, renderTee7Raw, reorderBodyRaw, resolveTeeSkinRenderOptions, unpackTwColor } = await import('../dist/classes/skins/skinRenderer.js');
const { getImageCodec, registerImageCodec } = await import('../dist/internal/imageCodec.js');
const { webImageCodec } = await import('../dist/platform/web/codec.js');

function alphaByte(twCode) {
  return (twCode >>> 24) & 0xff;
}

async function makeTeeSheetPng() {
  const sheetRaw = makeRaw(512, 256);
  fillRect(sheetRaw, 0, 0, 192, 192, [255, 255, 255]);
  fillRect(sheetRaw, 192, 0, 192, 192, [255, 255, 255]);
  fillRect(sheetRaw, 384, 64, 128, 64, [255, 0, 0]);
  fillRect(sheetRaw, 384, 128, 128, 128, [255, 0, 0]);
  return await toRawPng(sheetRaw);
}

test('Color normalizes alpha across hex, rgba, hsla and tw formats', () => {
  const fromHex = Color.from('#ffae7098');
  assert.equal(fromHex.to('hex'), '#ffae7098');
  assert.equal(alphaByte(fromHex.to('tw')), 0x98);
  assert.ok(Math.abs(fromHex.to('rgba').a - 0x98 / 255) < 1e-12);
  assert.ok(Math.abs(fromHex.to('hsla').a - 0x98 / 255) < 1e-12);

  const fromRgba = Color.from({ r: 255, g: 174, b: 112, a: 0.5 });
  assert.equal(fromRgba.to('hex'), '#ffae7080');
  assert.equal(alphaByte(fromRgba.to('tw')), 0x80);
  assert.equal(fromRgba.to('rgba').a, 0.5);

  const opaque = Color.from('#ffae70');
  assert.equal(opaque.to('hex'), '#ffae70ff');
  assert.equal(alphaByte(opaque.to('tw')), 0xff);

  assert.equal(Color.from({ r: 255, g: 174, b: 112 }).to('hex'), '#ffae70ff');
  assert.equal(Color.from('#000000').to('hex'), '#000000ff');
  assert.equal(Color.from('#00000000').to('hex'), '#00000000');
  assert.equal(Color.from({ h: 0, s: 0, l: 0, a: Number.NaN }).to('hex'), '#000000ff');
  assert.equal(Color.from('#f00').to('hex'), '#ff0000ff');
  assert.equal(Color.from('#f00a').to('hex'), '#ff0000aa');
  assert.equal(Color.from('#abc').to('hex'), '#aabbccff');
  assert.equal(Color.from('#abcd').to('hex'), '#aabbccdd');
});

test('Color converts between tw, rgba and hsla and rejects unknown formats', () => {
  const black = Color.from(0);
  assert.equal(black.to('hex'), '#000000ff');

  const white = Color.from(0x00ffffff);
  assert.equal(white.to('hex'), '#ffffffff');
  assert.equal(Color.from({ r: 255, g: 255, b: 255, a: 0 }).to('tw') >>> 0, 0x000000ff);
  assert.equal(Color.from({ r: 255, g: 255, b: 255, a: 1 }).to('tw') >>> 0, 0xff0000ff);

  const hsl = { h: 120, s: 100, l: 50, a: 1 };
  const fromHsl = Color.from(hsl);
  assert.deepEqual(fromHsl.to('hsla'), hsl);
  assert.deepEqual(fromHsl.to('rgba'), { r: 0, g: 255, b: 0, a: 1 });

  assert.throws(
    () => fromHsl.to('cmyk'),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /Invalid color format/.test(error.message)
  );
});

test('image utilities work without an alpha channel and validate PNG bytes', async () => {
  const rgbPng = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 100, g: 100, b: 100 } }
  })
    .png()
    .toBuffer();

  assert.deepEqual(await getImgSize(rgbPng), { width: 8, height: 8 });
  const grayscale = await convertToGrayscale(rgbPng);
  const reordered = await reorderBody(rgbPng);
  const grayscaleReordered = await convertToGrayscale(rgbPng, true);
  const tinted = await tint(rgbPng, Color.from('#ff000080').to('hsla'), false, true);

  for (const png of [grayscale, reordered, grayscaleReordered, tinted]) {
    assert.ok(png instanceof Uint8Array);
    const raw = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    assert.equal(raw.info.width, 8);
    assert.equal(raw.info.height, 8);
    assert.equal(raw.info.channels, 4);
    assert.equal(raw.data.length, 8 * 8 * 4);
  }
});

test('tint applies hex-derived alpha to pixel alpha only when allowed', async () => {
  const png = await sharp({
    create: { width: 1, height: 1, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.5 } }
  })
    .png()
    .toBuffer();

  const withAlpha = await tint(png, Color.from('#ffffff80').to('hsla'), false, true);
  const rawWithAlpha = await sharp(withAlpha).raw().toBuffer();
  assert.ok(Math.abs(rawWithAlpha[3] - 0x40) <= 1);

  const withoutAlpha = await tint(png, Color.from('#ffffff00').to('hsla'), false, false);
  const rawWithoutAlpha = await sharp(withoutAlpha).raw().toBuffer();
  assert.equal(rawWithoutAlpha[3], 0x80);
});

test('reorderBody ignores black when choosing the source weight', async () => {
  const pixels = Buffer.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 128, 128, 128, 255]);
  const png = await sharp(pixels, { raw: { width: 4, height: 1, channels: 4 } })
    .png()
    .toBuffer();

  const reordered = await reorderBody(png);
  const raw = await sharp(reordered).raw().toBuffer();
  assert.equal(raw[0], 0);
  assert.equal(raw[3 * 4], 192);
});

test('TW color unpacking matches client clamping and alpha rules', () => {
  const dark7 = unpackTwColor(0, 7, false);
  assert.ok(Math.abs(dark7.r * 255 - 61) <= 0.01);
  assert.equal(dark7.a, 1);

  const light6 = unpackTwColor(0x0000ff, 6, false);
  assert.equal(light6.r, 1);
  assert.equal(light6.a, 1);

  const markingHalf = unpackTwColor(0x80ff0000, 7, true);
  assert.ok(Math.abs(markingHalf.a - 128 / 255) < 1e-12);

  assert.equal(unpackTwColor(0x00112233, 7, true).a, 1);
});

test('grayscaleRaw and reorderBodyRaw operate on raw RGBA images', () => {
  const raw = makeRaw(2, 1);
  fillRect(raw, 0, 0, 1, 1, [90, 120, 150, 255]);
  fillRect(raw, 1, 0, 1, 1, [10, 20, 30, 0]);

  const gray = grayscaleRaw(raw);
  assert.equal(gray.data[0], 120);
  assert.equal(gray.data[1], 120);
  assert.equal(gray.data[2], 120);
  assert.equal(raw.data[0], 90);

  const reorderTarget = makeRaw(4, 1);
  fillRect(reorderTarget, 0, 0, 3, 1, [0, 0, 0, 255]);
  fillRect(reorderTarget, 3, 0, 1, 1, [128, 128, 128, 255]);
  reorderBodyRaw(reorderTarget);
  assert.equal(reorderTarget.data[0], 0);
  assert.equal(reorderTarget.data[12], 192);
});

test('skin render options validate size and viewAngle with typed errors', () => {
  assert.throws(
    () => resolveTeeSkinRenderOptions({ size: 0 }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /size/.test(error.message)
  );
  assert.throws(
    () => resolveTeeSkinRenderOptions({ size: Number.NaN }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
  );
  assert.throws(
    () => resolveTeeSkinRenderOptions({ viewAngle: Number.POSITIVE_INFINITY }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /viewAngle/.test(error.message)
  );
  assert.throws(
    () => resolveTeeSkinRenderOptions({ size: 1025 }),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /no greater than 1024/.test(error.message)
  );
  assert.equal(resolveTeeSkinRenderOptions({ size: 1024 }).size, 1024);
  assert.equal(resolveTeeSkinRenderOptions().size, 96);
  assert.equal(resolveTeeSkinRenderOptions().viewAngle, 0);
  assert.equal(resolveTeeSkinRenderOptions().eyeVariant, TeeSkinEyeVariant.normal);
});

test('0.6 renderer follows official layer order and idle geometry', () => {
  const options = resolveTeeSkinRenderOptions({ size: 120 });
  const sheet = makeRaw(512, 256);
  fillRect(sheet, 0, 0, 192, 192, [255, 255, 255]);
  fillRect(sheet, 192, 0, 192, 192, [255, 0, 0]);
  fillRect(sheet, 384, 64, 128, 64, [0, 255, 0]);
  fillRect(sheet, 384, 128, 128, 64, [0, 0, 255]);

  const rendered = renderTee6Raw(sheet, options);
  assert.equal(rendered.width, 120);
  assert.equal(rendered.height, 120);

  assert.deepEqual(pixelAt(rendered, 60, 30), [255, 255, 255, 255]);
  assert.deepEqual(pixelAt(rendered, 15, 82), [255, 255, 255, 255]);
  const frontFoot = pixelAt(rendered, 71, 82);
  assert.equal(frontFoot[1], 255);
  assert.equal(frontFoot[0], 0);
});

test('0.6 renderer rejects invalid sheet aspect ratios and too-small sheets', () => {
  const options = resolveTeeSkinRenderOptions({ size: 32 });
  assert.throws(
    () => renderTee6Raw(makeRaw(64, 64), options),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /aspect ratio/.test(error.message)
  );
  assert.throws(
    () => renderTee6Raw(makeRaw(2, 1), options),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /too small/.test(error.message)
  );
});

test('0.6 renderer supports every eye variant and blink compresses the eye area', async () => {
  const sheet = makeRaw(512, 256);
  fillRect(sheet, 0, 0, 192, 192, [255, 255, 255]);
  fillRect(sheet, 192, 0, 192, 192, [255, 255, 255]);
  fillRect(sheet, 384, 64, 128, 64, [255, 255, 255]);
  const eyeColors = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
    [255, 0, 255],
    [0, 255, 255],
    [128, 128, 0],
    [0, 128, 128]
  ];
  eyeColors.forEach((color, index) => fillRect(sheet, index * 64, 192, 64, 64, [...color, 255]));
  const sheetPng = await toRawPng(sheet);

  const outputs = new Set();
  for (const variant of Object.values(TeeSkinEyeVariant)) {
    const raw = renderTee6Raw(sheet, resolveTeeSkinRenderOptions({ size: 48, eyeVariant: variant }));
    outputs.add(Buffer.from(raw.data).toString('base64'));
  }
  assert.equal(outputs.size, Object.values(TeeSkinEyeVariant).length);

  const sheetWithTransparentBody = makeRaw(512, 256);
  eyeColors.forEach((color, index) => fillRect(sheetWithTransparentBody, index * 64, 192, 64, 64, [...color, 255]));
  const normalRaw = renderTee6Raw(sheetWithTransparentBody, resolveTeeSkinRenderOptions({ size: 120 }));
  const blinkRaw = renderTee6Raw(sheetWithTransparentBody, resolveTeeSkinRenderOptions({ size: 120, eyeVariant: TeeSkinEyeVariant.blink }));
  const normalPng = await sharp(Buffer.from(normalRaw.data), { raw: { width: 120, height: 120, channels: 4 } })
    .trim()
    .toBuffer({ resolveWithObject: true });
  const blinkPng = await sharp(Buffer.from(blinkRaw.data), { raw: { width: 120, height: 120, channels: 4 } })
    .trim()
    .toBuffer({ resolveWithObject: true });
  assert.ok(blinkPng.info.height < normalPng.info.height);
  assert.ok(sheetPng.length > 0);
});

test('0.7 renderer uses official geometry, grayscale-before-tint and marking alpha', () => {
  const options = resolveTeeSkinRenderOptions({ size: 120, customColors: { bodyTWcode: 0xffffffff } });
  const parts = {
    body: makeRaw(256, 256),
    feet: makeRaw(128, 64),
    eyes: makeRaw(128, 128),
    marking: null,
    decoration: null
  };
  fillRect(parts.body, 128, 0, 128, 128, [255, 0, 0]);

  const rendered = renderTee7Raw(parts, options);
  assert.equal(rendered.width, 120);
  assert.equal(rendered.height, 120);
  assert.deepEqual(pixelAt(rendered, 60, 60), [85, 85, 85, 255]);

  const markingOptions = resolveTeeSkinRenderOptions({
    size: 120,
    customColors: { markingTWcode: 0x80ffffff }
  });
  const markingParts = {
    body: makeRaw(256, 256),
    feet: makeRaw(128, 64),
    eyes: makeRaw(128, 128),
    marking: makeRaw(128, 128),
    decoration: null
  };
  fillRect(markingParts.body, 128, 0, 128, 128, [255, 255, 255]);
  fillRect(markingParts.marking, 0, 0, 128, 128, [255, 255, 255]);
  const marked = renderTee7Raw(markingParts, markingOptions);
  const markedCenter = pixelAt(marked, 60, 60);
  assert.ok(markedCenter[0] < 255);
  assert.equal(markedCenter[3], 255);
});

test('0.7 renderer rejects invalid asset dimensions', () => {
  const options = resolveTeeSkinRenderOptions({ size: 32 });
  const base = {
    body: makeRaw(64, 64),
    feet: makeRaw(32, 16),
    eyes: makeRaw(32, 32),
    marking: null,
    decoration: null
  };

  assert.throws(
    () => renderTee7Raw({ ...base, body: makeRaw(65, 64) }, options),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /body asset dimensions/.test(error.message)
  );
  assert.throws(
    () => renderTee7Raw({ ...base, feet: makeRaw(33, 16) }, options),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /feet asset dimensions/.test(error.message)
  );
  assert.throws(
    () => renderTee7Raw({ ...base, eyes: makeRaw(32, 33) }, options),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /eyes asset dimensions/.test(error.message)
  );
  assert.throws(
    () => renderTee7Raw({ ...base, decoration: makeRaw(33, 16) }, options),
    error => error instanceof DDNetError && error.code === 'INVALID_INPUT' && /decoration asset dimensions/.test(error.message)
  );
});

test('TeeSkin7 renders requested size, custom black color and blink eyes', async () => {
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
  const white = { r: 255, g: 255, b: 255, alpha: 1 };

  const transparentBody = await makeSolidPng(256, 256, transparent);
  const bodyColorable = await makeSolidPng(128, 128, white);
  const body = await sharp({ create: { width: 256, height: 256, channels: 4, background: transparent } })
    .composite([{ input: bodyColorable, left: 128, top: 0 }])
    .png()
    .toBuffer();
  const foot = await makeSolidPng(128, 64, transparent);
  const eyesOpaque = await makeSolidPng(64, 32, white);
  const transparentEyes = await makeSolidPng(128, 128, transparent);
  const eyes = await sharp({ create: { width: 128, height: 128, channels: 4, background: transparent } })
    .composite([{ input: eyesOpaque, left: 0, top: 0 }])
    .png()
    .toBuffer();

  let sprites = { body: transparentBody, foot, eyes: transparentEyes };

  await withFetchStub(
    async url =>
      makePngResponse(
        url.includes('/body/') ? sprites.body
        : url.includes('/feet/') ? sprites.foot
        : sprites.eyes
      ),
    async () => {
      await TeeSkin7.clearCache();
      const sized = await new TeeSkin7().render({ size: 128 });
      const sizedMeta = await sharp(sized).metadata();
      assert.equal(sizedMeta.width, 128);
      assert.equal(sizedMeta.height, 128);

      await TeeSkin7.clearCache();
      sprites = { body, foot, eyes: transparentEyes };
      const blackBody = await new TeeSkin7().render({ size: 120, customColors: { bodyTWcode: 0 } });
      const blackRaw = await sharp(blackBody).raw().toBuffer({ resolveWithObject: true });
      const blackIndex = (60 * blackRaw.info.width + 60) * 4;
      const blackCenter = [...blackRaw.data.subarray(blackIndex, blackIndex + 4)];
      assert.deepEqual(blackCenter, [61, 61, 61, 255]);

      await TeeSkin7.clearCache();
      sprites = { body: transparentBody, foot, eyes };
      const normalEyes = await new TeeSkin7().render({ size: 120 });
      const normalRaw = await sharp(normalEyes).trim().toBuffer({ resolveWithObject: true });
      assert.ok(Math.abs(normalRaw.info.height - 30) <= 1);

      const blinkEyes = await new TeeSkin7().render({ size: 120, eyeVariant: TeeSkinEyeVariant.blink });
      const blinkRaw = await sharp(blinkEyes).trim().toBuffer({ resolveWithObject: true });
      assert.ok(Math.abs(blinkRaw.info.height - 7.5) <= 1.5);
    }
  );

  await TeeSkin7.clearCache();
});

test('TeeSkin7 caches assets per URL, honors render force and writes saveFilePath on Node', async () => {
  await TeeSkin7.clearCache();
  const white = { r: 255, g: 255, b: 255, alpha: 1 };
  const body = await makeSolidPng(256, 256, white);
  const feet = await makeSolidPng(128, 64, white);
  const eyes = await makeSolidPng(128, 128, white);
  const tempDir = await mkdtemp(join(tmpdir(), 'ddnet-skin7-'));

  try {
    await withFetchStub(
      async url =>
        makePngResponse(
          url.includes('/body/') ? body
          : url.includes('/feet/') ? feet
          : eyes
        ),
      async requests => {
        const png = await new TeeSkin7().render({ size: 48, force: true });
        assert.equal(requests.length, 3);
        assert.ok(requests.every(url => url.startsWith('https://raw.githubusercontent.com/teeworlds/teeworlds/')));

        await new TeeSkin7().render({ size: 48 });
        assert.equal(requests.length, 3);

        const outputPath = join(tempDir, 'skin.png');
        const saved = await new TeeSkin7().render({ size: 48, saveFilePath: outputPath, force: true });
        assert.equal(requests.length, 6);
        assert.deepEqual(new Uint8Array(await readFile(outputPath)), new Uint8Array(saved));
      }
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
    await TeeSkin7.clearCache();
  }
});

test('TeeSkin7 surfaces NOT_FOUND asset errors with URL', async () => {
  await TeeSkin7.clearCache();
  await withFetchStub(
    async () => new Response('', { status: 404 }),
    async () => {
      await assert.rejects(
        () => new TeeSkin7().render(),
        error => error instanceof DDNetError && error.code === 'NOT_FOUND' && error.url.includes('/body/standard.png')
      );
    }
  );
  await TeeSkin7.clearCache();
});

test('TeeSkin6 renders local skin bytes without fetching and supports saveFilePath', async () => {
  const sheet = await makeTeeSheetPng();
  const tempDir = await mkdtemp(join(tmpdir(), 'ddnet-skin6-'));

  try {
    await withFetchStub(
      async () => {
        throw new Error('fetch should not be called for local bytes');
      },
      async () => {
        const skin = new TeeSkin6({ skinResource: new Uint8Array(sheet) });
        assert.deepEqual(new Uint8Array(await skin.getSkinFileBuf()), new Uint8Array(sheet));

        const outputPath = join(tempDir, 'skin.png');
        const png = await skin.render({ size: 48, saveFilePath: outputPath });
        assert.deepEqual(new Uint8Array(await readFile(outputPath)), new Uint8Array(png));
        const meta = await sharp(png).metadata();
        assert.equal(meta.width, 48);
        assert.equal(meta.height, 48);
      }
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('TeeSkin6 caches fetched skins, honors force and does not cache invalid PNG responses', async () => {
  await TeeSkin6.clearCache();
  const sheet = await makeTeeSheetPng();
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return makePngResponse(sheet);
    },
    async requests => {
      const skin = new TeeSkin6({ skinResource: 'test6' });
      await skin.getSkinFileBuf();
      await skin.getSkinFileBuf();
      assert.equal(calls, 1);
      await skin.getSkinFileBuf({ force: true });
      assert.equal(calls, 2);

      await skin.render({ size: 32 });
      assert.equal(calls, 2);
      await skin.render({ size: 32, force: true });
      assert.equal(calls, 3);
      assert.equal(requests.length, 3);
    }
  );

  await TeeSkin6.clearCache();
  calls = 0;
  await withFetchStub(
    async () => {
      calls++;
      return new Response('<html>not an image</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    },
    async () => {
      const skin = new TeeSkin6({
        skinResource: 'missing',
        skinSources: [createSkinSource('single', 'https://skins.example.test/')]
      });
      for (let i = 0; i < 2; i++) {
        await assert.rejects(
          () => skin.render(),
          error => error instanceof DDNetError && error.code === 'INVALID_RESPONSE' && error.url === 'https://skins.example.test/missing.png' && /expected "image\/png"/.test(error.message + (error.cause?.message ?? ''))
        );
      }
      assert.equal(calls, 2);
    }
  );

  await withFetchStub(
    async () => new Response('', { status: 404 }),
    async () => {
      await assert.rejects(
        () =>
          new TeeSkin6({
            skinResource: 'missing',
            skinSources: [createSkinSource('single', 'https://skins.example.test/')]
          }).render(),
        error => error instanceof DDNetError && error.code === 'NOT_FOUND' && (error.url ?? error.cause?.[0]?.url) === 'https://skins.example.test/missing.png'
      );
    }
  );

  await TeeSkin6.clearCache();
});

test('TeeSkin6 fetches named skins with URL-encoded names and honors custom skinDbUrl', async () => {
  await TeeSkin6.clearCache();
  const sheet = await makeTeeSheetPng();

  await withFetchStub(
    async () => makePngResponse(sheet),
    async requests => {
      const skin = new TeeSkin6({
        skinResource: 'Ablush NeoN',
        skinDbUrl: 'https://skins.example.test/custom/'
      });
      await skin.getSkinFileBuf({ force: true });
      assert.deepEqual(requests, ['https://skins.example.test/custom/Ablush%20NeoN.png']);
    }
  );

  await TeeSkin6.clearCache();
});

test('renderTee applies 0.6 color data per part and fetches the named skin', async () => {
  const sheetPng = await makeTeeSheetPng();
  await TeeSkin6.clearCache();

  await withFetchStub(
    async () => makePngResponse(sheetPng),
    async requests => {
      const png = await renderTee({ name: 'test6', color_body: 0 }, { size: 120 });
      assert.equal(requests.length, 1);
      assert.ok(requests[0].endsWith('/test6.png'));

      const raw = await sharp(png).raw().toBuffer({ resolveWithObject: true });
      const center = (30 * raw.info.width + 60) * 4;
      const body = [...raw.data.subarray(center, center + 4)];
      const footCenter = (82 * raw.info.width + 71) * 4;
      const foot = [...raw.data.subarray(footCenter, footCenter + 4)];

      assert.ok(Math.abs(body[0] - 96) <= 1 && body[0] === body[1] && body[1] === body[2]);
      assert.equal(foot[0], 255);
      assert.equal(foot[1], 0);
      assert.equal(foot[2], 0);
    }
  );

  await TeeSkin6.clearCache();
});

test('renderTee renders default 0.6 skins, 0.7 skins, maps dead eyes and validates parts', async () => {
  await TeeSkin6.clearCache();
  await TeeSkin7.clearCache();
  const sheetPng = await makeTeeSheetPng();
  const white = { r: 255, g: 255, b: 255, alpha: 1 };
  const body = await makeSolidPng(256, 256, white);
  const feet = await makeSolidPng(128, 64, white);
  const eyes = await makeSolidPng(128, 128, white);

  await withFetchStub(
    async url => {
      if (url.includes('/body/')) return makePngResponse(body);
      if (url.includes('/feet/')) return makePngResponse(feet);
      if (url.includes('/eyes/')) return makePngResponse(eyes);
      return makePngResponse(sheetPng);
    },
    async requests => {
      const defaultSkin = await renderTee(undefined, { size: 32 });
      assert.equal((await sharp(defaultSkin).metadata()).width, 32);
      assert.ok(requests[0].includes('default.png'));

      const skin7Data = {
        body: { name: 'standard', color: 0 },
        marking: { name: 'fox', color: 1 },
        decoration: { name: 'hair', color: 2 },
        hands: { name: 'standard' },
        feet: { name: 'standard', color: 3 },
        eyes: { name: 'standard', color: 4 }
      };
      const rendered7 = await renderTee(skin7Data, { size: 32, eyeVariant: TeeSkinEyeVariant.dead });
      assert.equal((await sharp(rendered7).metadata()).width, 32);

      const normal7 = await renderTee(skin7Data, { size: 32 });
      assert.deepEqual(new Uint8Array(await sharp(rendered7).raw().toBuffer()), new Uint8Array(await sharp(normal7).raw().toBuffer()));

      await assert.rejects(
        () =>
          renderTee(
            {
              ...skin7Data,
              body: { name: 'does-not-exist' }
            },
            { size: 32 }
          ),
        error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
      );

      await assert.rejects(
        () =>
          renderTee(
            {
              ...skin7Data,
              marking: { name: 'does-not-exist' }
            },
            { size: 32 }
          ),
        error => error instanceof DDNetError && error.code === 'INVALID_INPUT'
      );
    }
  );

  await TeeSkin6.clearCache();
  await TeeSkin7.clearCache();
});

test('assertSkinPart recognizes asset names and rejects unknown ones', () => {
  assert.equal(assertSkinPart('body', 'fox'), true);
  assert.equal(assertSkinPart('body', 'not-a-body'), false);
  assert.equal(assertSkinPart('eyes', 'negative'), true);
  assert.equal(assertSkinPart('decoration', 'hair'), true);
  assert.equal(assertSkinPart('feet', 'standard'), true);
});

test('web image codec reports missing platform support and uses Canvas APIs when available', async () => {
  const originalCodec = getImageCodec();
  const originalOffscreenCanvas = globalThis.OffscreenCanvas;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;

  try {
    registerImageCodec(webImageCodec);
    globalThis.OffscreenCanvas = undefined;
    globalThis.createImageBitmap = undefined;
    globalThis.document = undefined;

    await assert.rejects(
      () => webImageCodec.decodePng(new Uint8Array([1])),
      error => error instanceof DDNetError && error.code === 'UNSUPPORTED_PLATFORM' && /createImageBitmap/.test(error.message)
    );
    await assert.rejects(
      () => webImageCodec.encodePng({ width: 1, height: 1, data: new Uint8Array(4) }),
      error => error instanceof DDNetError && error.code === 'UNSUPPORTED_PLATFORM' && /Canvas/.test(error.message)
    );

    class FakeOffscreenCanvas {
      constructor(width, height) {
        this.width = width;
        this.height = height;
        this.pixels = new Uint8Array(width * height * 4);
      }
      getContext() {
        return {
          drawImage: () => {},
          getImageData: () => ({ width: this.width, height: this.height, data: new Uint8ClampedArray(this.pixels) }),
          createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
          putImageData: imageData => {
            this.pixels = new Uint8Array(imageData.data);
          }
        };
      }
      async convertToBlob() {
        return new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
      }
    }

    globalThis.OffscreenCanvas = FakeOffscreenCanvas;
    globalThis.createImageBitmap = async () => ({
      width: 2,
      height: 1,
      close() {}
    });

    const decoded = await webImageCodec.decodePng(new Uint8Array([1, 2, 3]));
    assert.deepEqual(decoded, { width: 2, height: 1, data: new Uint8Array(8) });

    const encoded = await webImageCodec.encodePng({ width: 2, height: 1, data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) });
    assert.deepEqual([...encoded], [1, 2, 3, 4]);

    globalThis.createImageBitmap = async () => {
      throw new Error('bad bitmap');
    };
    await assert.rejects(
      () => webImageCodec.decodePng(new Uint8Array([1])),
      error => error instanceof DDNetError && error.code === 'INVALID_RESPONSE'
    );
  } finally {
    registerImageCodec(originalCodec);
    globalThis.OffscreenCanvas = originalOffscreenCanvas;
    globalThis.createImageBitmap = originalCreateImageBitmap;
    globalThis.document = originalDocument;
  }
});
