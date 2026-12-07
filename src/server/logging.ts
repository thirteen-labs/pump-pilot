/**
 * Database drivers can put full SQL statements and bound parameters in error
 * messages. Keep those details out of structured logs.
 */
export function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error';
  if (/Failed query:|params:/i.test(error.message)) {
    return 'Database query failed; SQL and parameters withheld.';
  }
  return error.message;
}
