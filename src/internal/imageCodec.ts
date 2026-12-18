import { DDNetError } from './errors.js';

/**
 * A decoded, straight-alpha sRGB RGBA image.
 */
export interface RawImage {
  width: number;
  height: number;
  /**
   * RGBA bytes, four per pixel, row-major.
   */
  data: Uint8Array;
}

/**
 * Platform-specific PNG decode/encode backend.
 */
export interface ImageCodec {
  decodePng(bytes: Uint8Array): Promise<RawImage>;
  encodePng(image: RawImage): Promise<Uint8Array>;
  /**
   * Writes PNG bytes to a path when the platform supports filesystem access.
   */
  writeFile?(path: string, bytes: Uint8Array): Promise<void>;
}

let activeCodec: ImageCodec | undefined;

/**
 * Registers the active platform image codec.
 */
export function registerImageCodec(codec: ImageCodec): void {
  activeCodec = codec;
}

/**
 * Returns the registered platform image codec.
 */
export function getImageCodec(): ImageCodec {
  if (!activeCodec) {
    throw new DDNetError('No image backend has been registered. Import from the `ddnet` package entry instead of internal modules.', {
      code: 'UNSUPPORTED_PLATFORM'
    });
  }

  return activeCodec;
}
