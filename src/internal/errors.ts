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
