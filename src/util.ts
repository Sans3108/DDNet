import axios, { AxiosError, AxiosResponse } from 'axios';
import { Finish } from './classes/other/Finish.js';
import { _Schema_maps_latest } from './schemas/maps/latest.js';
import { ServerType } from './classes/players/Servers.js';

/**
 * Wrapper class for library errors, used as a catch-all and to provide context.
 */
export class DDNetError extends Error {
  constructor(reason?: string, context?: unknown) {
    super(reason ?? 'No error message provided, see cause for more info.', {
      cause: context
    });

    this.name = 'DDNetError';

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, DDNetError);
    }
  }
}

/**
 * Deep Required type
 *
 * @internal
 */
export type DeepRequired<T extends object> = Required<{
  [P in keyof T]: T[P] extends object | undefined ? DeepRequired<Required<T[P]>> : T[P];
}>;

/**
 * Converts a number of seconds to a DDNet finish time string.
 *
 * @example "03:23"
 * @example "1:03¹²"
 */
export function timeString(
  /**
   * The time in seconds to convert.
   */
  totalSeconds: number,
  /**
   * Options for formatting the time string.
   */
  options?: {
    /**
     * Whether to display centiseconds as subscript instead of superscript.
     *
     * @default false
     */
    centiSecondsSubscript?: boolean;
    /**
     * Whether to always display hours, even if the time is less than 1 hour.
     *
     * @default false
     */
    forceHoursDisplay?: boolean;
    /**
     * Whether to display centiseconds, or to let the function decide based on the time.
     * If set to "auto", centiseconds will only be displayed if the time is less than 1 hour.
     *
     * @default "auto"
     */
    centiSecondsDisplayBehavior?: boolean | 'auto';
  }
): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '--:--';

  // Round once at centisecond precision so values such as 59.999 carry over
  // into the next second/minute/hour instead of producing 100 centiseconds.
  const totalCentiseconds = Math.round(Number((totalSeconds * 100).toFixed(6)));
  const cs = totalCentiseconds % 100;
  const totalWholeSeconds = Math.floor(totalCentiseconds / 100);
  const h = Math.floor(totalWholeSeconds / 3600);
  const m = Math.floor(totalWholeSeconds / 60) % 60;
  const s = totalWholeSeconds % 60;

  const pad = (n: number) => (n < 10 ? '0' : '') + n;

  const isLong = h > 0;

  const opts: Required<{
    centiSecondsSubscript?: boolean;
    forceHoursDisplay?: boolean;
    centiSecondsDisplayBehavior?: boolean | 'auto';
  }> = {
    centiSecondsSubscript: options?.centiSecondsSubscript ?? false,
    forceHoursDisplay: options?.forceHoursDisplay ?? false,
    centiSecondsDisplayBehavior: options?.centiSecondsDisplayBehavior ?? 'auto'
  };

  const base = isLong || opts.forceHoursDisplay ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;

  const digits = opts.centiSecondsSubscript ? '₀₁₂₃₄₅₆₇₈₉' : '⁰¹²³⁴⁵⁶⁷⁸⁹';

  const csString = opts.centiSecondsDisplayBehavior === true || (opts.centiSecondsDisplayBehavior === 'auto' && !isLong) ? `${digits[Math.floor(cs / 10)]}${digits[cs % 10]}` : '';

  return base + csString;
}

/**
 * Slugifies a name to safely use it in a url.
 *
 * @see
 * https://github.com/ddnet/ddnet-scripts/blob/master/servers/scripts/ddnet.py#L185
 */
export function slugify(name: string): string {
  // Mirrors the character set used by ddnet.py's slugify2().
  const specialChars = new Set(['[', '\t', ' ', '!', '"', '#', '$', '%', '&', "'", '(', ')', '*', '\\', '-', '/', '<', '=', '>', '?', '@', ']', '^', '_', '`', '{', '|', '}', ',', '.', ':', '+']);

  let string = '';
  for (const c of name) {
    const codePoint = c.codePointAt(0)!;

    if (specialChars.has(c) || codePoint >= 128) {
      string += `-${codePoint}-`;
    } else {
      string += c;
    }
  }
  return string;
}

const NAIVE_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;

let berlinDateTimeFormat: Intl.DateTimeFormat | undefined;

/**
 * Returns the offset of Europe/Berlin from UTC at the provided UTC timestamp.
 */
function getBerlinOffsetMs(utcMilliseconds: number): number {
  berlinDateTimeFormat ??= new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });

  const parts = berlinDateTimeFormat.formatToParts(new Date(utcMilliseconds));
  const getPart = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)?.value);
  const wallClockAsUtc = Date.UTC(getPart('year'), getPart('month') - 1, getPart('day'), getPart('hour'), getPart('minute'), getPart('second'));

  return wallClockAsUtc - Math.floor(utcMilliseconds / 1000) * 1000;
}

/**
 * Parses a timezone-less datetime string as Europe/Berlin time, matching the
 * ddnet.org release API.
 */
function parseBerlinDateTime(value: string): number {
  const match = NAIVE_DATETIME_PATTERN.exec(value);
  if (!match) return NaN;

  const [, year, month, day, hour, minute, second = '0', fraction = '0'] = match;
  const milliseconds = Number(fraction.padEnd(3, '0').slice(0, 3));
  const wallClockAsUtc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), milliseconds);

  // Resolve the offset twice to stay correct across DST transitions.
  let timestamp = wallClockAsUtc - getBerlinOffsetMs(wallClockAsUtc);
  timestamp = wallClockAsUtc - getBerlinOffsetMs(timestamp);

  return timestamp;
}

/**
 * Converts a python datetime string or timestamp into a valid javascript timestamp.
 *
 * @remarks
 * Naive datetimes are parsed as Europe/Berlin time; ambiguous fall-back times resolve to standard time.
 */
export function dePythonifyTime(
  /**
   * The time to convert.
   */
  time: number | string
): number {
  if (typeof time === 'string') {
    const trimmed = time.trim();

    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return dePythonifyTime(Number(trimmed));
    if (NAIVE_DATETIME_PATTERN.test(trimmed)) return parseBerlinDateTime(trimmed);

    return new Date(trimmed).getTime();
  }

  if (!Number.isFinite(time)) return NaN;

  // ddnet.org reports Unix timestamps in seconds, while callers may also pass
  // JavaScript millisecond timestamps. 1e11 seconds is year 5138.
  return Math.abs(time) < 100_000_000_000 ? time * 1000 : time;
}

/**
 * Represents server regions.
 *
 * @see
 * https://github.com/ddnet/ddnet-web/tree/master/www/countryflags
 */
export enum ServerRegion {
  ARG = 'ARG',
  AUS = 'AUS',
  BRA = 'BRA',
  BHR = 'BHR',
  CAN = 'CAN',
  CHL = 'CHL',
  CHN = 'CHN',
  COL = 'COL',
  CRI = 'CRI',
  EUR = 'EUR',
  FRA = 'FRA',
  GER = 'GER',
  FIN = 'FIN',
  IND = 'IND',
  IRN = 'IRN',
  JAP = 'JAP',
  KOR = 'KOR',
  KSA = 'KSA',
  MEX = 'MEX',
  NLD = 'NLD',
  PER = 'PER',
  POL = 'POL',
  RUS = 'RUS',
  SAU = 'SAU',
  SGP = 'SGP',
  TUR = 'TUR',
  TWN = 'TWN',
  UAE = 'UAE',
  UKR = 'UKR',
  USA = 'USA',
  ZAF = 'ZAF',
  UNK = 'UNK' // custom unknown region
}

/**
 * Represents player countries and their ID's.
 *
 * @see
 * https://github.com/ddnet/ddnet/tree/master/data/countryflags
 *
 * @see
 * https://github.com/ddnet/ddnet/blob/master/data/countryflags/index.txt
 */
export enum PlayerCountry {
  // default
  'default' = -1,
  // ISO 3166-2 subdivisions
  'GB-ENG' = 901,
  'GB-NIR' = 902,
  'GB-SCT' = 903,
  'GB-WLS' = 904,
  'ES-CT' = 906,
  'ES-GA' = 907,
  // ISO 3166/MA exceptional reservations
  'EU' = 905,
  // ISO 3166-1 based
  'AF' = 4,
  'AX' = 248,
  'AL' = 8,
  'DZ' = 12,
  'AS' = 16,
  'AD' = 20,
  'AO' = 24,
  'AI' = 660,
  'AQ' = 10,
  'AG' = 28,
  'AR' = 32,
  'AM' = 51,
  'AW' = 533,
  'AU' = 36,
  'AT' = 40,
  'AZ' = 31,
  'BS' = 44,
  'BH' = 48,
  'BD' = 50,
  'BB' = 52,
  'BY' = 112,
  'BE' = 56,
  'BZ' = 84,
  'BJ' = 204,
  'BM' = 60,
  'BT' = 64,
  'BO' = 68,
  // 'BQ' = 535,
  'BA' = 70,
  'BW' = 72,
  // 'BV' = 74,
  'BR' = 76,
  'IO' = 86,
  'BN' = 96,
  'BG' = 100,
  'BF' = 854,
  'BI' = 108,
  'KH' = 116,
  'CM' = 120,
  'CA' = 124,
  'CV' = 132,
  'KY' = 136,
  'CF' = 140,
  'TD' = 148,
  'CL' = 152,
  'CN' = 156,
  'CX' = 162,
  'CC' = 166,
  'CO' = 170,
  'KM' = 174,
  'CG' = 178,
  'CD' = 180,
  'CK' = 184,
  'CR' = 188,
  'CI' = 384,
  'HR' = 191,
  'CU' = 192,
  'CW' = 531,
  'CY' = 196,
  'CZ' = 203,
  'DK' = 208,
  'DJ' = 262,
  'DM' = 212,
  'DO' = 214,
  'EC' = 218,
  'EG' = 818,
  'SV' = 222,
  'GQ' = 226,
  'ER' = 232,
  'EE' = 233,
  'ET' = 231,
  'FK' = 238,
  'FO' = 234,
  'FJ' = 242,
  'FI' = 246,
  'FR' = 250,
  'GF' = 254,
  'PF' = 258,
  'TF' = 260,
  'GA' = 266,
  'GM' = 270,
  'GE' = 268,
  'DE' = 276,
  'GH' = 288,
  'GI' = 292,
  'GR' = 300,
  'GL' = 304,
  'GD' = 308,
  'GP' = 312,
  'GU' = 316,
  'GT' = 320,
  'GG' = 831,
  'GN' = 324,
  'GW' = 624,
  'GY' = 328,
  'HT' = 332,
  // 'HM' = 334,
  'VA' = 336,
  'HN' = 340,
  'HK' = 344,
  'HU' = 348,
  'IS' = 352,
  'IN' = 356,
  'ID' = 360,
  'IR' = 364,
  'IQ' = 368,
  'IE' = 372,
  'IM' = 833,
  'IL' = 376,
  'IT' = 380,
  'JM' = 388,
  'JP' = 392,
  'JE' = 832,
  'JO' = 400,
  'KZ' = 398,
  'KE' = 404,
  'KI' = 296,
  'KP' = 408,
  'KR' = 410,
  'KW' = 414,
  'KG' = 417,
  'LA' = 418,
  'LV' = 428,
  'LB' = 422,
  'LS' = 426,
  'LR' = 430,
  'LY' = 434,
  'LI' = 438,
  'LT' = 440,
  'LU' = 442,
  'MO' = 446,
  'MK' = 807,
  'MG' = 450,
  'MW' = 454,
  'MY' = 458,
  'MV' = 462,
  'ML' = 466,
  'MT' = 470,
  'MH' = 584,
  'MQ' = 474,
  'MR' = 478,
  'MU' = 480,
  // 'YT' = 175,
  'MX' = 484,
  'FM' = 583,
  'MD' = 498,
  'MC' = 492,
  'MN' = 496,
  'ME' = 499,
  'MS' = 500,
  'MA' = 504,
  'MZ' = 508,
  'MM' = 104,
  'NA' = 516,
  'NR' = 520,
  'NP' = 524,
  'NL' = 528,
  'NC' = 540,
  'NZ' = 554,
  'NI' = 558,
  'NE' = 562,
  'NG' = 566,
  'NU' = 570,
  'NF' = 574,
  'MP' = 580,
  'NO' = 578,
  'OM' = 512,
  'PK' = 586,
  'PW' = 585,
  'PA' = 591,
  'PG' = 598,
  'PY' = 600,
  'PE' = 604,
  'PH' = 608,
  'PN' = 612,
  'PL' = 616,
  'PT' = 620,
  'PR' = 630,
  'PS' = 275,
  'QA' = 634,
  'RE' = 638,
  'RO' = 642,
  'RU' = 643,
  'RW' = 646,
  'BL' = 652,
  'SH' = 654,
  'KN' = 659,
  'LC' = 662,
  'MF' = 663,
  'PM' = 666,
  'VC' = 670,
  'WS' = 882,
  'SM' = 674,
  'ST' = 678,
  'SA' = 682,
  'SN' = 686,
  'RS' = 688,
  'SC' = 690,
  'SL' = 694,
  'SG' = 702,
  'SX' = 534,
  'SK' = 703,
  'SI' = 705,
  'SB' = 90,
  'SO' = 706,
  'SS' = 737,
  'ZA' = 710,
  'GS' = 239,
  'ES' = 724,
  'LK' = 144,
  'SD' = 736,
  'SR' = 740,
  // 'SJ' = 744,
  'SZ' = 748,
  'SE' = 752,
  'CH' = 756,
  'SY' = 760,
  'TW' = 158,
  'TJ' = 762,
  'TZ' = 834,
  'TH' = 764,
  'TL' = 626,
  'TG' = 768,
  'TK' = 772,
  'TO' = 776,
  'TT' = 780,
  'TN' = 788,
  'TR' = 792,
  'TM' = 795,
  'TC' = 796,
  'TV' = 798,
  'UG' = 800,
  'UA' = 804,
  'AE' = 784,
  'GB' = 826,
  'US' = 840,
  // 'UM' = 581,
  'UY' = 858,
  'UZ' = 860,
  'VU' = 548,
  'VE' = 862,
  'VN' = 704,
  'VG' = 92,
  'VI' = 850,
  'WF' = 876,
  'EH' = 732,
  'YE' = 887,
  'ZM' = 894,
  'ZW' = 716
}

/**
 * Represents map tiles.
 *
 * @see
 * https://github.com/ddnet/ddnet-web/tree/master/www/tiles
 */
export enum Tile {
  BONUS = 'BONUS',
  BOOST = 'BOOST',
  CHECKPOINT_FIRST = 'CHECKPOINT_FIRST',
  CRAZY_SHOTGUN = 'CRAZY_SHOTGUN',
  DEATH = 'DEATH',
  DFREEZE = 'DFREEZE',
  DOOR = 'DOOR',
  DRAGGER = 'DRAGGER',
  EHOOK_START = 'EHOOK_START',
  HIT_END = 'HIT_END',
  JETPACK_START = 'JETPACK_START',
  JUMP = 'JUMP',
  LASER_STOP = 'LASER_STOP',
  NPC_START = 'NPC_START',
  NPH_START = 'NPH_START',
  OLDLASER = 'OLDLASER',
  PLASMAE = 'PLASMAE',
  PLASMAF = 'PLASMAF',
  PLASMAU = 'PLASMAU',
  POWERUP_NINJA = 'POWERUP_NINJA',
  SOLO_START = 'SOLO_START',
  STOP = 'STOP',
  SUPER_START = 'SUPER_START',
  SWITCH = 'SWITCH',
  SWITCH_TIMED = 'SWITCH_TIMED',
  TELECHECK = 'TELECHECK',
  TELECHECKIN = 'TELECHECKIN',
  TELEIN = 'TELEIN',
  TELEINEVIL = 'TELEINEVIL',
  TELEINHOOK = 'TELEINHOOK',
  TELEINWEAPON = 'TELEINWEAPON',
  TELE_GRENADE = 'TELE_GRENADE',
  TELE_GUN = 'TELE_GUN',
  TELE_LASER = 'TELE_LASER',
  THROUGH = 'THROUGH',
  THROUGH_ALL = 'THROUGH_ALL',
  TUNE = 'TUNE',
  WALLJUMP = 'WALLJUMP',
  WEAPON_GRENADE = 'WEAPON_GRENADE',
  WEAPON_RIFLE = 'WEAPON_RIFLE',
  WEAPON_SHOTGUN = 'WEAPON_SHOTGUN',
  UNKNOWN_TILE = 'UNKNOWN_TILE'
}

/**
 * Gets a direct image url from the provided {@link ServerRegion}.
 *
 * @remarks
 * Some server regions may result in a broken link (404 errors) due to them not existing anymore.
 */
export function getImageUrl<T extends 'region'>(
  /**
   * The region to get the image for.
   */
  region: ServerRegion,
  kind: T
): `https://raw.githubusercontent.com/ddnet/ddnet-web/master/www/countryflags/${string}.png`;
/**
 * Gets a direct image url from the provided {@link PlayerCountry}.
 */
export function getImageUrl<T extends 'country'>(
  /**
   * The country to get the image for.
   */
  country: PlayerCountry,
  kind: T
): `https://raw.githubusercontent.com/ddnet/ddnet/master/data/countryflags/${string}.png`;
/**
 * Gets a direct image url from the provided {@link Tile}.
 */
export function getImageUrl<T extends 'tile'>(
  /**
   * The tile to get the image for.
   */
  tile: Tile,
  kind: T
): `https://raw.githubusercontent.com/ddnet/ddnet-web/master/www/tiles/${string}.png`;
/**
 * @param kind The kind of image wanted, this is used at run-time to determine which url gets returned for overlapping members.
 * @typeParam T Used in combination with the {@link kind} param to also determine the kind of image wanted at compile-time.
 */
export function getImageUrl<T extends 'region' | 'country' | 'tile'>(eMem: ServerRegion | PlayerCountry | Tile, kind: T): string {
  if (kind === 'country') return `https://raw.githubusercontent.com/ddnet/ddnet/master/data/countryflags/${eMem}.png`;

  if (kind === 'region') return `https://raw.githubusercontent.com/ddnet/ddnet-web/master/www/countryflags/${eMem}.png`;

  if (kind === 'tile') return `https://raw.githubusercontent.com/ddnet/ddnet-web/master/www/tiles/${eMem}.png`;

  throw new DDNetError(`Unknown error.`);
}

/**
 * Splits a mapper name string into an array of mapper names.
 *
 * @remarks
 * It does the reverse of {@link formatStringList}
 *
 * @see
 * https://github.com/ddnet/ddnet-scripts/blob/8e0909edbeb5d7a6446349dc66a3beb0f5ddccc7/servers/scripts/ddnet.py#L213
 */
export function splitMappers(mapperNames: string): string[] {
  let names: string[] = mapperNames.split(', ');
  if (names.length) {
    names = names.slice(0, -1).concat(names[names.length - 1].split(' & '));
  }
  return names;
}

/**
 * Calculates map points reward based on difficulty (server type) and star count.
 *
 * @see
 * https://ddnet.org/ranks/fun/#points
 */
export function calculatePoints(type: ServerType, stars: number): number {
  // [multiplier, offset]
  const multiplierAndOffsetMap: Record<ServerType, [number, number]> = {
    [ServerType.novice]: [1, 0],
    [ServerType.moderate]: [2, 5],
    [ServerType.brutal]: [3, 15],
    [ServerType.insane]: [4, 30],
    [ServerType.dummy]: [5, 5],
    [ServerType.ddmaxEasy]: [4, 0],
    [ServerType.ddmaxNext]: [4, 0],
    [ServerType.ddmaxPro]: [4, 0],
    [ServerType.ddmaxNut]: [4, 0],
    [ServerType.oldschool]: [6, 0],
    [ServerType.solo]: [4, 0],
    [ServerType.race]: [2, 0],
    [ServerType.fun]: [0, 0],
    [ServerType.event]: [4, 0],
    [ServerType.unknown]: [1, 0]
  };

  const [multiplier, offset] = multiplierAndOffsetMap[type];

  return stars * multiplier + offset;
}

/**
 * Formats an array of strings into a list.
 *
 * @example
 * ```ts
 * const authors = ["Sans3108", "urg"];
 * console.log(formatStringList(authors)); // 'Sans3108 & urg'
 *
 * const authors = ["Sans3108", "urg", "Meloƞ"];
 * console.log(formatStringList(authors)); // 'Sans3108, urg & Meloƞ'
 * ```
 */
export function formatStringList(strings: string[]): string {
  if (strings.length === 0) return '';
  if (strings.length === 1) return strings[0];
  if (strings.length === 2) return `${strings[0]} & ${strings[1]}`;

  return `${strings.slice(0, strings.length - 1).join(', ')} & ${strings[strings.length - 1]}`;
}

/**
 * Filtering options for latest finishes.
 */
export interface LatestFinishesFilters {
  /**
   * Region to filter finishes for.
   */
  region?: ServerRegion;
  /**
   * Server type to filter finishes for.
   */
  serverType?: ServerType;
}

/**
 * Fetch the latest map finishes.
 */
export async function getLatestFinishes(
  /**
   * Filtering options for latest finishes.
   */
  filters?: LatestFinishesFilters
): Promise<Finish[]> {
  const { region, serverType } = filters ?? {};

  let url = `https://ddnet.org/maps/?latest=1`;

  if (region) url += `&country=${region}`;
  if (serverType) url += `&server=${serverType}`;

  const response = await axios.get<object | string, AxiosResponse<object | string>>(url).catch((err: AxiosError) => new DDNetError('An error has occurred while fetching the map data from ddnet.org!', err));

  if (response instanceof DDNetError) throw response;

  const responseData = response.data;

  if (typeof responseData === 'string') throw new DDNetError(`Invalid response!`, responseData);

  const parsed = _Schema_maps_latest.safeParse(responseData);

  if (!parsed.success) throw new DDNetError(parsed.error.message, parsed.error);

  const { data } = parsed;

  return data.map(
    f =>
      new Finish({
        timestamp: dePythonifyTime(f.timestamp),
        mapName: f.map,
        players: [f.name],
        timeSeconds: f.time,
        region: ServerRegion[f.server as keyof typeof ServerRegion] ?? ServerRegion.UNK,
        rank: { placement: -1, points: -1 }
      })
  );
}
