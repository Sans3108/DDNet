import { getImageCodec, type RawImage } from '../../internal/imageCodec.js';
import type { MasterServerClient } from '../../masterCore.js';
import { DDNetError } from '../../util.js';
import { Color, HSLA_Color } from './Color.js';
import { grayscaleRaw, reorderBodyRaw } from './skinRenderer.js';
import { TeeSkin6 } from './TeeSkin6.js';
import { TeeSkin7 } from './TeeSkin7.js';
import { Asset, AssetType, TeeSkin6Options, TeeSkinEyeVariant, TeeSkinRenderOptions, assertSkinPart } from './skinTypes.js';

export { TeeSkinEyeVariant };
export type { TeeSkinRenderOptions };

/**
 * Gets width and height from encoded PNG bytes.
 */
export async function getImgSize(
  /**
   * The PNG bytes to get dimensions from.
   */
  buf: Uint8Array
): Promise<{ width: number; height: number }> {
  const image = await getImageCodec().decodePng(buf);
  return { width: image.width, height: image.height };
}

/**
 * Reorders a tee body image so that the most common opaque grey value becomes 192.
 *
 * @see
 * https://github.com/ddnet/ddnet/blob/master/src/game/client/components/skins.cpp#L364-L409
 */
export async function reorderBody(
  /**
   * The PNG bytes to work on.
   */
  buf: Uint8Array
): Promise<Uint8Array> {
  const codec = getImageCodec();
  const image = await codec.decodePng(buf);
  reorderBodyRaw(image);
  return await codec.encodePng(image);
}

/**
 * Converts PNG bytes to equal-channel grayscale.
 */
export async function convertToGrayscale(
  /**
   * The PNG bytes to work on.
   */
  buf: Uint8Array,
  /**
   * If the image should also be reordered by the {@link reorderBody} algorithm.
   */
  reorder = false
): Promise<Uint8Array> {
  const codec = getImageCodec();
  const image = await codec.decodePng(buf);
  const grayscale = grayscaleRaw(image);
  if (reorder) reorderBodyRaw(grayscale);
  return await codec.encodePng(grayscale);
}

/**
 * Tints PNG bytes with a given HSLA color.
 *
 * @remarks
 * Legacy pixel utility kept for API compatibility; skin rendering uses the official-parity compositor internally.
 */
export async function tint(
  /**
   * The PNG bytes to work on.
   */
  buf: Uint8Array,
  /**
   * The HSLA color to tint the image with.
   */
  hsla: HSLA_Color,
  /**
   * Set to true for tinting 0.7 skins.
   */
  use7UnclampVal?: boolean,
  /**
   * Wether to allow working with the alpha channel.
   */
  allowAlpha = false
): Promise<Uint8Array> {
  const codec = getImageCodec();
  const image = await codec.decodePng(buf);
  const darkest6 = 50;
  const darkest7 = (61 / 255) * 100;
  const darkest = use7UnclampVal ? darkest7 : darkest6;
  const { r, g, b, a } = new Color({ ...hsla, l: darkest + (hsla.l * (100 - darkest)) / 100 }).to('rgba');

  for (let byte = 0; byte < image.data.length; byte += 4) {
    if (image.data[byte + 3] === 0) continue;

    image.data[byte] = Math.trunc((image.data[byte] * r) / 255);
    image.data[byte + 1] = Math.trunc((image.data[byte + 1] * g) / 255);
    image.data[byte + 2] = Math.trunc((image.data[byte + 2] * b) / 255);
    if (allowAlpha) image.data[byte + 3] = Math.trunc(image.data[byte + 3] * a);
  }

  return await codec.encodePng(image);
}

function resolveOptionalSkin7Part<T extends AssetType>(type: T, name: string | undefined): Asset<T> | undefined {
  if (name === undefined || name.length === 0) return undefined;
  if (!assertSkinPart(type, name)) {
    throw new DDNetError(`Unknown 0.7 skin ${type} asset "${name}".`, {
      code: 'INVALID_INPUT',
      cause: { type, name }
    });
  }
  return name;
}

/**
 * Helper function to quickly render any tee using the skin data from any client on any server reported by the master server. Custom colors are automatically handled.
 */
export async function renderTee(
  /**
   * The skin data to use.
   */
  skinData: MasterServerClient['skin'],
  /**
   * Render options excluding custom colors.
   */
  renderOpts?: Omit<TeeSkinRenderOptions, 'customColors'>,
  /**
   * Optional 0.6 skin source configuration (ignored for 0.7 skin data).
   */
  skinOptions?: Omit<TeeSkin6Options, 'skinResource'>
): Promise<Uint8Array> {
  if (!skinData) return await new TeeSkin6(skinOptions).render(renderOpts);

  if ('name' in skinData) {
    return await new TeeSkin6({ ...skinOptions, skinResource: skinData.name }).render({
      ...renderOpts,
      customColors: {
        bodyTWcode: 'color_body' in skinData ? skinData.color_body : undefined,
        feetTWcode: 'color_feet' in skinData ? skinData.color_feet : undefined
      }
    });
  }

  const skin7Opts: Omit<TeeSkinRenderOptions, 'customColors'> = { ...renderOpts };
  if (skin7Opts.eyeVariant === TeeSkinEyeVariant.dead) {
    skin7Opts.eyeVariant = TeeSkinEyeVariant.normal;
  }

  return await new TeeSkin7({
    body: resolveOptionalSkin7Part('body', skinData.body?.name),
    decoration: resolveOptionalSkin7Part('decoration', skinData.decoration?.name),
    eyes: resolveOptionalSkin7Part('eyes', skinData.eyes?.name),
    feet: resolveOptionalSkin7Part('feet', skinData.feet?.name),
    marking: resolveOptionalSkin7Part('marking', skinData.marking?.name)
  }).render({
    ...(skin7Opts as Omit<TeeSkinRenderOptions, 'eyeVariant' | 'customColors'> & { eyeVariant?: Exclude<TeeSkinEyeVariant, TeeSkinEyeVariant.dead> }),
    customColors: {
      bodyTWcode: skinData.body?.color,
      markingTWcode: skinData.marking?.color,
      decorationTWcode: skinData.decoration?.color,
      feetTWcode: skinData.feet?.color,
      eyesTWcode: skinData.eyes?.color
    }
  });
}
