import { writeFile } from 'node:fs/promises';
import { DDNetError } from '../../internal/errors.js';
import type { ImageCodec, RawImage } from '../../internal/imageCodec.js';

type SharpFactory = (typeof import('sharp'))['default'];

let sharpFactory: SharpFactory | undefined;

async function loadSharp(): Promise<SharpFactory> {
  if (sharpFactory) return sharpFactory;

  try {
    const module = await import('sharp');
    sharpFactory = module.default;
    return sharpFactory;
  } catch (error) {
    throw new DDNetError('Optional dependency "sharp" is required for PNG decoding/encoding in Node.js. Install it with `npm install sharp`.', {
      code: 'MISSING_DEPENDENCY',
      cause: error
    });
  }
}

export const nodeImageCodec: ImageCodec = {
  async decodePng(bytes: Uint8Array): Promise<RawImage> {
    const sharp = await loadSharp();

    try {
      const { data, info } = await sharp(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
        .toColourspace('srgb')
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      if (info.channels !== 4) {
        throw new DDNetError(`Unsupported decoded image channel count: expected 4, received ${info.channels}.`, {
          code: 'INVALID_RESPONSE',
          cause: { channels: info.channels }
        });
      }

      return {
        width: info.width,
        height: info.height,
        data: new Uint8Array(data)
      };
    } catch (error) {
      if (error instanceof DDNetError) throw error;
      throw new DDNetError('Failed to decode PNG image with sharp.', {
        code: 'INVALID_RESPONSE',
        cause: error
      });
    }
  },

  async encodePng(image: RawImage): Promise<Uint8Array> {
    const sharp = await loadSharp();

    try {
      return await sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength), {
        raw: {
          width: image.width,
          height: image.height,
          channels: 4
        }
      })
        .png()
        .toBuffer();
    } catch (error) {
      throw new DDNetError('Failed to encode PNG image with sharp.', {
        code: 'UNKNOWN',
        cause: error
      });
    }
  },

  async writeFile(path: string, bytes: Uint8Array): Promise<void> {
    try {
      await writeFile(path, bytes);
    } catch (error) {
      throw new DDNetError(`Failed to write PNG image to "${path}".`, {
        code: 'UNKNOWN',
        cause: error
      });
    }
  }
};
