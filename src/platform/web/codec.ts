import { DDNetError } from '../../internal/errors.js';
import type { ImageCodec, RawImage } from '../../internal/imageCodec.js';

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type AnyContext2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function createCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  throw new DDNetError('This runtime does not provide Canvas support.', {
    code: 'UNSUPPORTED_PLATFORM'
  });
}

function getContext2D(canvas: AnyCanvas): AnyContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true } as CanvasRenderingContext2DSettings) as AnyContext2D | null;
  if (!ctx) {
    throw new DDNetError('Could not acquire a 2D canvas context.', {
      code: 'UNSUPPORTED_PLATFORM'
    });
  }

  return ctx;
}

async function canvasToPng(canvas: AnyCanvas): Promise<Uint8Array> {
  let blob: Blob;

  if ('convertToBlob' in canvas) {
    blob = await canvas.convertToBlob({ type: 'image/png' });
  } else {
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(encoded => {
        if (encoded) resolve(encoded);
        else {
          reject(
            new DDNetError('Failed to encode PNG image.', {
              code: 'UNKNOWN'
            })
          );
        }
      }, 'image/png');
    });
  }

  return new Uint8Array(await blob.arrayBuffer());
}

export const webImageCodec: ImageCodec = {
  async decodePng(bytes: Uint8Array): Promise<RawImage> {
    if (typeof createImageBitmap !== 'function') {
      throw new DDNetError('This runtime does not provide createImageBitmap.', {
        code: 'UNSUPPORTED_PLATFORM'
      });
    }

    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(new Blob([bytes as unknown as BlobPart], { type: 'image/png' }), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none'
      });
    } catch (error) {
      throw new DDNetError('Failed to decode PNG image.', {
        code: 'INVALID_RESPONSE',
        cause: error
      });
    }

    try {
      const canvas = createCanvas(bitmap.width, bitmap.height);
      const ctx = getContext2D(canvas);
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);

      return {
        width: imageData.width,
        height: imageData.height,
        data: new Uint8Array(imageData.data)
      };
    } catch (error) {
      if (error instanceof DDNetError) throw error;
      throw new DDNetError('Failed to read decoded PNG pixels from canvas.', {
        code: 'INVALID_RESPONSE',
        cause: error
      });
    } finally {
      bitmap.close();
    }
  },

  async encodePng(image: RawImage): Promise<Uint8Array> {
    const canvas = createCanvas(image.width, image.height);
    const ctx = getContext2D(canvas);
    const imageData = ctx.createImageData(image.width, image.height);
    imageData.data.set(image.data);
    ctx.putImageData(imageData, 0, 0);

    try {
      return await canvasToPng(canvas);
    } catch (error) {
      if (error instanceof DDNetError) throw error;
      throw new DDNetError('Failed to encode PNG image.', {
        code: 'UNKNOWN',
        cause: error
      });
    }
  }
};
