/**
 * Depth 2 {@link DeepRequired}
 *
 * @internal
 */
export type D2Required<T extends object> = Required<{
  [P in keyof T]: T[P] extends object | undefined ? Required<T[P]> : T[P];
}>;

/**
 * Tee skin options
 */
export interface TeeSkin6Options {
  /**
   * The resource to use, pass a Uint8Array/Buffer for loading local custom skins, otherwise a skin name.
   *
   * @default
   * "default"
   */
  skinResource?: string | Uint8Array;
  /**
   * The url to query in case {@link skinResource} is a string.
   *
   * @remarks
   * The "/" at the end of the url is important.
   *
   * @default
   * "https://skins.scrumplex.net/skin/"
   */
  skinDbUrl?: string;
}

/**
 * Tee skin eye variants
 */
export enum TeeSkinEyeVariant {
  normal = 'eye-normal',
  angry = 'eye-angry',
  pain = 'eye-pain',
  happy = 'eye-happy',
  /**
   * Unused by the official 0.6/0.7 clients, but some 0.6 skins contain this frame.
   */
  dead = 'eye-dead',
  surprise = 'eye-surprise',
  blink = 'eye-blink'
}

/**
 * All the assets found in the Teeworlds repository under datasrc/skins
 * @internal
 */
export const TeeSkin7AssetTypes = {
  body: ['bat', 'bear', 'beaver', 'dog', 'force', 'fox', 'hippo', 'kitty', 'koala', 'monkey', 'mouse', 'piglet', 'raccoon', 'spiky', 'standard', 'x_ninja'],
  marking: [
    'bear',
    'belly1',
    'belly2',
    'blush',
    'bug',
    'cammo1',
    'cammo2',
    'cammostripes',
    'coonfluff',
    'donny',
    'downdony',
    'duodonny',
    'fox',
    'hipbel',
    'lowcross',
    'lowpaint',
    'marksman',
    'mice',
    'mixture1',
    'mixture2',
    'monkey',
    'panda1',
    'panda2',
    'purelove',
    'saddo',
    'setisu',
    'sidemarks',
    'singu',
    'stripe',
    'striped',
    'stripes',
    'stripes2',
    'thunder',
    'tiger1',
    'tiger2',
    'toptri',
    'triangular',
    'tricircular',
    'tripledon',
    'tritri',
    'twinbelly',
    'twincross',
    'twintri',
    'uppy',
    'warpaint',
    'warstripes',
    'whisker',
    'wildpaint',
    'wildpatch',
    'yinyang'
  ],
  decoration: ['hair', 'twinbopp', 'twinmello', 'twinpen', 'unibop', 'unimelo', 'unipento'],
  feet: ['standard'],
  eyes: ['colorable', 'negative', 'standard', 'standardreal', 'x_ninja']
} as const;

/**
 * 0.7 Skin asset type
 */
export type AssetType = keyof typeof TeeSkin7AssetTypes;

/**
 * 0.7 Skin asset name
 */
export type Asset<T extends AssetType> = (typeof TeeSkin7AssetTypes)[T][number];

/**
 * Util function to assert if a given string is a valid asset name.
 */
export function assertSkinPart<T extends AssetType>(type: T, name?: string): name is Asset<T> {
  const all: Readonly<Asset<T>[]> = TeeSkin7AssetTypes[type];

  return all.includes(name as Asset<T>);
}

/**
 * Options for {@link TeeSkin7}
 */
export interface TeeSkin7Options {
  body?: Asset<'body'>;
  marking?: Asset<'marking'> | null;
  decoration?: Asset<'decoration'> | null;
  feet?: Asset<'feet'>;
  eyes?: Asset<'eyes'>;
}

/**
 * Skin rendering options
 */
export interface TeeSkinRenderOptions {
  /**
   * The eye variant to render with.
   *
   * @default
   * "eye-normal"
   */
  eyeVariant?: TeeSkinEyeVariant;
  /**
   * Custom colors to use in TW color code format.
   *
   * @remarks
   * Both TW color codes for feet and body must be provided for 0.6 skins to color both parts.
   */
  customColors?: {
    /**
     * TW code for the body color.
     */
    bodyTWcode?: number | null;
    /**
     * TW code for the marking color.
     */
    markingTWcode?: number | null;
    /**
     * TW code for the decoration color.
     */
    decorationTWcode?: number | null;
    /**
     * TW code for the feet color.
     */
    feetTWcode?: number | null;
    /**
     * TW code for the eyes color.
     */
    eyesTWcode?: number | null;
  };
  /**
   * If provided, will save the output buffer as a png to the specified path. Only supported on platforms with filesystem access (Node.js).
   *
   * @example
   * "./skins/output.png"
   */
  saveFilePath?: string | null;
  /**
   * The size in pixels of the final image.
   *
   * @default
   * 96
   */
  size?: number;
  /**
   * The angle in degrees at which the tee should be looking
   *
   * @remarks
   * 0 is right
   *
   * @default
   * 0
   */
  viewAngle?: number;
}
