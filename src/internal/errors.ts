/**
 * Machine-readable error categories used by {@link DDNetError}.
 */
export type DDNetErrorCode = 'INVALID_INPUT' | 'NOT_FOUND' | 'NETWORK' | 'TIMEOUT' | 'HTTP' | 'INVALID_RESPONSE' | 'SCHEMA' | 'UNSUPPORTED_PLATFORM' | 'MISSING_DEPENDENCY' | 'UNKNOWN';

/**
 * Extra context attached to a {@link DDNetError}.
 */
export interface DDNetErrorOptions {
  /**
   * Machine-readable error category.
   *
   * @default "UNKNOWN"
   */
  code?: DDNetErrorCode;
  /**
   * HTTP status code when the failure came from an HTTP response.
   */
  status?: number;
  /**
   * Endpoint URL involved in the failure.
   */
  url?: string;
  /**
   * Original error or diagnostic value.
   */
  cause?: unknown;
}

/**
 * Wrapper class for library errors, used as a catch-all and to provide context.
 *
 * @remarks
 * Every library-thrown error carries a machine-readable {@link DDNetError.code}.
 * `status` is set for HTTP failures and `url` is set whenever the failure is
 * tied to a request.
 *
 * @example
 * ```ts
 * try {
 *   await Player.new('NoSuchPlayer');
 * } catch (error) {
 *   if (error instanceof DDNetError && error.code === 'NOT_FOUND') {
 *     // Handle unknown player
 *   }
 * }
 * ```
 */
export class DDNetError extends Error {
  /**
   * Machine-readable error category.
   */
  public readonly code: DDNetErrorCode;

  /**
   * HTTP status code when the failure came from an HTTP response.
   */
  public readonly status?: number;

  /**
   * Endpoint URL involved in the failure.
   */
  public readonly url?: string;

  constructor(reason?: string, options: DDNetErrorOptions = {}) {
    super(reason ?? 'No error message provided, see cause for more info.', {
      cause: options.cause
    });

    this.name = 'DDNetError';
    this.code = options.code ?? 'UNKNOWN';
    this.status = options.status;
    this.url = options.url;

    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, DDNetError);
    }
  }
}

/**
 * Wraps an unknown error with additional context while preserving the original
 * machine-readable code, HTTP status, URL and underlying cause.
 */
export function wrapError(error: unknown, message: string): DDNetError {
  if (error instanceof DDNetError) {
    return new DDNetError(`${message}: ${error.message}`, {
      code: error.code,
      status: error.status,
      url: error.url,
      cause: error.cause ?? error
    });
  }

  const detail = error instanceof Error ? error.message : String(error);
  return new DDNetError(`${message}: ${detail}`, {
    code: 'UNKNOWN',
    cause: error
  });
}

/**
 * Returns true when a value is a non-array, non-null object with no own keys.
 */
export function isEmptyObject(value: unknown): value is Record<string, never> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0;
}
