import { test } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import sharp from 'sharp';
import { importDDNet } from './helpers.mjs';

const { mod } = await importDDNet();
const { Color, TeeSkin7, TeeSkinEyeVariant, convertToGrayscale, reorderBody, tint } = mod;

function alphaByte(twCode) {
  return (twCode >>> 24) & 0xff;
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
  assert.equal(alphaByte(opaque.to('tw')), 0);

  assert.equal(Color.from('#000000').to('hex'), '#000000ff');
  assert.equal(Color.from('#00000000').to('hex'), '#00000000');
  assert.equal(Color.from({ h: 0, s: 0, l: 0, a: Number.NaN }).to('hex'), '#000000ff');
});

test('image utilities accept RGB PNGs without an alpha channel', async () => {
  const rgbPng = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 100, g: 100, b: 100 } }
  })
    .png()
    .toBuffer();

  for (const result of [await convertToGrayscale(rgbPng), await reorderBody(rgbPng), await tint(rgbPng, Color.from('#ff000080').to('hsla'), false, true)]) {
    const raw = await sharp(result.data).raw().toBuffer({ resolveWithObject: true });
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
  const raw = await sharp(result.data).raw().toBuffer();
  assert.ok(Math.abs(raw[3] - 0x40) <= 1);
});

test('reorderBody ignores black when choosing the source weight', async () => {
  const pixels = Buffer.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 128, 128, 128, 255]);
  const png = await sharp(pixels, { raw: { width: 4, height: 1, channels: 4 } })
    .png()
    .toBuffer();

  const reordered = await reorderBody(png);
  const raw = await sharp(reordered.data).raw().toBuffer();
  assert.equal(raw[0], 0);
  assert.equal(raw[3 * 4], 192);
});

test('TeeSkin7 renders requested size, custom black color and blink eyes', async () => {
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
  const white = { r: 255, g: 255, b: 255, alpha: 1 };

  const bodyColorable = await sharp({ create: { width: 128, height: 128, channels: 4, background: white } })
    .png()
    .toBuffer();
  const transparentBody = await sharp({ create: { width: 256, height: 256, channels: 4, background: transparent } })
    .png()
    .toBuffer();
  const body = await sharp({ create: { width: 256, height: 256, channels: 4, background: transparent } })
    .composite([{ input: bodyColorable, left: 128, top: 0 }])
    .png()
    .toBuffer();
  const foot = await sharp({ create: { width: 128, height: 128, channels: 4, background: transparent } })
    .png()
    .toBuffer();
  const transparentEyes = await sharp({ create: { width: 128, height: 96, channels: 4, background: transparent } })
    .png()
    .toBuffer();
  const eyesOpaque = await sharp({ create: { width: 64, height: 32, channels: 4, background: white } })
    .png()
    .toBuffer();
  const eyes = await sharp({ create: { width: 128, height: 96, channels: 4, background: transparent } })
    .composite([{ input: eyesOpaque, left: 0, top: 0 }])
    .png()
    .toBuffer();

  let sprites = { body: transparentBody, foot, eyes: transparentEyes };

  const originalGet = axios.get;
  axios.get = async url => {
    const href = String(url);
    const data =
      href.includes('/body/') ? sprites.body
      : href.includes('/feet/') ? sprites.foot
      : sprites.eyes;
    return { data, headers: { 'content-type': 'image/png' } };
  };

  try {
    const sized = await new TeeSkin7().render({ size: 128 });
    const sizedMeta = await sharp(sized).metadata();
    assert.equal(sizedMeta.width, 128);
    assert.equal(sizedMeta.height, 128);

    await TeeSkin7.cache.clearCache();
    sprites = { body, foot, eyes: transparentEyes };
    const blackBody = await new TeeSkin7().render({ size: 154, customColors: { bodyTWcode: 0 } });
    const blackRaw = await sharp(blackBody).raw().toBuffer({ resolveWithObject: true });
    const center = 77 * blackRaw.info.width * 4 + 77 * 4;
    assert.deepEqual([...blackRaw.data.subarray(center, center + 4)], [61, 61, 61, 255]);

    await TeeSkin7.cache.clearCache();
    sprites = { body: transparentBody, foot, eyes };
    const normalEyes = await new TeeSkin7().render({ size: 154 });
    const normalTrim = await sharp(normalEyes).trim().toBuffer({ resolveWithObject: true });
    assert.equal(normalTrim.info.height, 38);

    const blinkEyes = await new TeeSkin7().render({ size: 154, eyeVariant: TeeSkinEyeVariant.blink });
    const blinkTrim = await sharp(blinkEyes).trim().toBuffer({ resolveWithObject: true });
    assert.equal(blinkTrim.info.height, 10);
  } finally {
    axios.get = originalGet;
  }
});
