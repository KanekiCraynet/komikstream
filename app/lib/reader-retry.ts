/** Reader image auto-retry plan: alternate primary/alternate sources
 *  with exponential backoff instead of hammering a flaky host three
 *  times instantly and giving up. Attempt 0 is the first load. */
export const READER_MAX_ATTEMPTS = 6;

export function readerRetryDelay(attempt: number): number {
  // Delay before attempt n (n>=1): 600ms, 1.2s, 2.4s, 4.8s, 8s cap.
  if (attempt < 1) return 0;
  return Math.min(600 * 2 ** (attempt - 1), 8000);
}

export function readerAttemptSource(
  attempt: number,
  primary: string,
  alternate: string,
): string {
  return attempt % 2 === 0 ? primary : alternate;
}

export const readerAttemptsExhausted = (attempt: number) =>
  attempt >= READER_MAX_ATTEMPTS - 1;
