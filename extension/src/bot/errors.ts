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

/** Application should be marked closed (job not applyable / no guest apply path). */
export class ClosedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClosedError";
  }
}

export function isClosedError(error: unknown): boolean {
  return error instanceof ClosedError;
}
