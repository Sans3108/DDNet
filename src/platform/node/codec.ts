import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { DDNetError } from '../../internal/errors.js';
import type { ImageCodec, RawImage } from '../../internal/imageCodec.js';

export const nodeImageCodec: ImageCodec = {
  async decodePng(bytes: Uint8Array): Promise<RawImage> {
    const { data, info } = await sharp(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
      .toColourspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.channels !== 4) {
      throw new DDNetError('Unsupported image channel count.', { channels: info.channels });
    }

    return {
      width: info.width,
      height: info.height,
      data: new Uint8Array(data)
    };
  },

  async encodePng(image: RawImage): Promise<Uint8Array> {
    return await sharp(Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength), {
      raw: {
        width: image.width,
        height: image.height,
        channels: 4
      }
    })
      .png()
      .toBuffer();
  },

  async writeFile(path: string, bytes: Uint8Array): Promise<void> {
    await writeFile(path, bytes);
  }
};
