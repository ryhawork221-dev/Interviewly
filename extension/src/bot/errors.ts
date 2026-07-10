/** Application should be marked withheld (not retried as a generic error). */
export class WithheldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WithheldError";
  }
}

export function isWithheldError(error: unknown): boolean {
  return error instanceof WithheldError;
}
