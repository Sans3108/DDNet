import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { importDDNet, makePngResponse, withFetchStub } from './helpers.mjs';

const { mod } = await importDDNet();
const { Color, TeeSkin6, TeeSkin7, TeeSkinEyeVariant, convertToGrayscale, getImgSize, renderTee, reorderBody, tint } = mod;
const { renderTee6Raw, renderTee7Raw, resolveTeeSkinRenderOptions, unpackTwColor } = await import('../dist/classes/skins/skinRenderer.js');

function alphaByte(twCode) {
  return (twCode >>> 24) & 0xff;
}

function makeRaw(width, height) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

function fillRect(raw, x, y, width, height, [r, g, b, a = 255]) {
  for (let py = y; py < y + height; py++) {
    for (let px = x; px < x + width; px++) {
      const index = (py * raw.width + px) * 4;
      raw.data[index] = r;
      raw.data[index + 1] = g;
      raw.data[index + 2] = b;
      raw.data[index + 3] = a;
    }
  }
}

function pixelAt(raw, x, y) {
  const index = (y * raw.width + x) * 4;
  return [...raw.data.subarray(index, index + 4)];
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
  const tinted = await tint(rgbPng, Color.from('#ff000080').to('hsla'), false, true);

  for (const png of [grayscale, reordered, tinted]) {
    assert.ok(png instanceof Uint8Array);
    const raw = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    assert.equal(raw.info.width, 8);
    assert.equal(raw.info.height, 8);
    assert.equal(raw.info.channels, 4);
    assert.equal(raw.data.length, 8 * 8 * 4);
  }
});

test('tint applies hex-derived alpha to pixel alpha when allowed', async () => {
  const png = await sharp({
    create: { width: 1, height: 1, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.5 } }
  })
    .png()
    .toBuffer();

  const result = await tint(png, Color.from('#ffffff80').to('hsla'), false, true);
  const raw = await sharp(result).raw().toBuffer();
  assert.ok(Math.abs(raw[3] - 0x40) <= 1);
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

test('0.6 renderer follows official layer order and idle geometry', () => {
  const options = resolveTeeSkinRenderOptions({ size: 120 });
  const sheet = makeRaw(512, 256);
  fillRect(sheet, 0, 0, 192, 192, [255, 255, 255]); // body
  fillRect(sheet, 192, 0, 192, 192, [255, 0, 0]); // body outline
  fillRect(sheet, 384, 64, 128, 64, [0, 255, 0]); // foot
  fillRect(sheet, 384, 128, 128, 64, [0, 0, 255]); // foot outline

  const rendered = renderTee6Raw(sheet, options);
  assert.equal(rendered.width, 120);
  assert.equal(rendered.height, 120);

  // Back foot fill is behind the body fill; front foot fill is drawn over it.
  const body = pixelAt(rendered, 60, 30);
  assert.deepEqual(body, [255, 255, 255, 255]);
  const backFoot = pixelAt(rendered, 15, 82);
  assert.deepEqual(backFoot, [255, 255, 255, 255]);
  const frontFoot = pixelAt(rendered, 71, 82);
  assert.equal(frontFoot[1], 255);
  assert.equal(frontFoot[0], 0);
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
  fillRect(parts.body, 128, 0, 128, 128, [255, 0, 0]); // colorable cell is red in the source

  const rendered = renderTee7Raw(parts, options);
  assert.equal(rendered.width, 120);
  assert.equal(rendered.height, 120);
  const center = pixelAt(rendered, 60, 60);
  assert.deepEqual(center, [85, 85, 85, 255]);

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
  assert.ok(markedCenter[3] === 255);
});

test('TeeSkin7 renders requested size, custom black color and blink eyes', async () => {
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
  const white = { r: 255, g: 255, b: 255, alpha: 1 };

  const transparentBody = await sharp({ create: { width: 256, height: 256, channels: 4, background: transparent } })
    .png()
    .toBuffer();
  const bodyColorable = await sharp({ create: { width: 128, height: 128, channels: 4, background: white } })
    .png()
    .toBuffer();
  const body = await sharp({ create: { width: 256, height: 256, channels: 4, background: transparent } })
    .composite([{ input: bodyColorable, left: 128, top: 0 }])
    .png()
    .toBuffer();
  const foot = await sharp({ create: { width: 128, height: 64, channels: 4, background: transparent } })
    .png()
    .toBuffer();
  const eyesOpaque = await sharp({ create: { width: 64, height: 32, channels: 4, background: white } })
    .png()
    .toBuffer();
  const transparentEyes = await sharp({ create: { width: 128, height: 128, channels: 4, background: transparent } })
    .png()
    .toBuffer();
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
      await TeeSkin7.cache.clearCache();
      const sized = await new TeeSkin7().render({ size: 128 });
      const sizedMeta = await sharp(sized).metadata();
      assert.equal(sizedMeta.width, 128);
      assert.equal(sizedMeta.height, 128);

      await TeeSkin7.cache.clearCache();
      sprites = { body, foot, eyes: transparentEyes };
      const blackBody = await new TeeSkin7().render({ size: 120, customColors: { bodyTWcode: 0 } });
      const blackRaw = await sharp(blackBody).raw().toBuffer({ resolveWithObject: true });
      const blackIndex = (60 * blackRaw.info.width + 60) * 4;
      const blackCenter = [...blackRaw.data.subarray(blackIndex, blackIndex + 4)];
      assert.deepEqual(blackCenter, [61, 61, 61, 255]);

      await TeeSkin7.cache.clearCache();
      sprites = { body: transparentBody, foot, eyes };
      const normalEyes = await new TeeSkin7().render({ size: 120 });
      const normalRaw = await sharp(normalEyes).trim().toBuffer({ resolveWithObject: true });
      assert.ok(Math.abs(normalRaw.info.height - 30) <= 1);

      const blinkEyes = await new TeeSkin7().render({ size: 120, eyeVariant: TeeSkinEyeVariant.blink });
      const blinkRaw = await sharp(blinkEyes).trim().toBuffer({ resolveWithObject: true });
      assert.ok(Math.abs(blinkRaw.info.height - 7.5) <= 1.5);
    }
  );
});

test('TeeSkin6 rejects invalid PNG responses without caching them', async () => {
  await TeeSkin6.cache.clearCache();
  let calls = 0;

  await withFetchStub(
    async () => {
      calls++;
      return new Response('<html>not an image</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    },
    async () => {
      await assert.rejects(() => new TeeSkin6({ skinResource: 'missing' }).render(), /Invalid response type/);
      await assert.rejects(() => new TeeSkin6({ skinResource: 'missing' }).render(), /Invalid response type/);
      assert.equal(calls, 2);
    }
  );
});

test('renderTee applies 0.6 color data per part and fetches the named skin', async () => {
  const sheetRaw = makeRaw(512, 256);
  fillRect(sheetRaw, 0, 0, 192, 192, [255, 255, 255]);
  fillRect(sheetRaw, 192, 0, 192, 192, [255, 255, 255]);
  fillRect(sheetRaw, 384, 64, 128, 64, [255, 0, 0]);
  fillRect(sheetRaw, 384, 128, 128, 64, [255, 0, 0]);
  const sheetPng = await sharp(Buffer.from(sheetRaw.data), { raw: { width: 512, height: 256, channels: 4 } })
    .png()
    .toBuffer();

  await TeeSkin6.cache.clearCache();
  await withFetchStub(
    async () => makePngResponse(sheetPng),
    async requests => {
      const png = await renderTee({ name: 'test6', color_body: 0 }, { size: 120 });
      assert.deepEqual(requests, ['https://skins.scrumplex.net/skin/test6.png']);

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
});
