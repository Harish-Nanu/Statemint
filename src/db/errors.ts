export type RuleErrorCode =
  | 'NOT_FOUND'
  | 'INVALID'
  | 'ACCOUNT_HAS_RECORDS'
  | 'CATEGORY_HAS_RECORDS'
  | 'CATEGORY_IN_USE'
  | 'GRID_FULL';

/**
 * A rule about the data was broken. `code` lets the UI show the right message.
 * Not named DataError: Dexie converts errors with that name (an IndexedDB error name) into its own.
 */
export class RuleError extends Error {
  readonly code: RuleErrorCode;

  constructor(code: RuleErrorCode, message: string) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}

export function invalid(message: string): RuleError {
  return new RuleError('INVALID', message);
}

export function notFound(what: string, id: string): RuleError {
  return new RuleError('NOT_FOUND', `${what} ${id} not found`);
}
