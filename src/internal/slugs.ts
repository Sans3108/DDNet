// Mirrors the character set used by ddnet.py's slugify2().
const SLUG_SPECIAL_CHARS = new Set(['[', '\t', ' ', '!', '"', '#', '$', '%', '&', "'", '(', ')', '*', '\\', '-', '/', '<', '=', '>', '?', '@', ']', '^', '_', '`', '{', '|', '}', ',', '.', ':', '+']);

/**
 * Slugifies a name the same way ddnet.org does.
 */
export function slugify(name: string): string {
  let string = '';
  for (const c of name) {
    const codePoint = c.codePointAt(0)!;

    if (SLUG_SPECIAL_CHARS.has(c) || codePoint >= 128) {
      string += `-${codePoint}-`;
    } else {
      string += c;
    }
  }
  return string;
}

/**
 * Reverses {@link slugify}. Returns the input unchanged when it contains invalid code points.
 */
export function deslugify(slug: string): string {
  try {
    return slug.replace(/-(\d+)-/g, (_, code: string) => {
      const codePoint = Number(code);
      if (!Number.isInteger(codePoint) || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
        throw new RangeError(`Invalid code point: ${codePoint}`);
      }

      return String.fromCodePoint(codePoint);
    });
  } catch {
    return slug;
  }
}

/**
 * Decodes a percent-encoded URL path segment, falling back to the raw value.
 */
export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
