import type { ContentfulStatusCode } from "hono/utils/http-status";

/** A refusal the user can act on; becomes `{ error, code }` in the response. */
export class StudioError extends Error {
  constructor(
    message: string,
    readonly status: ContentfulStatusCode,
    /** Lets the UI offer a specific way out. */
    readonly code?: "conflict" | "shared",
  ) {
    super(message);
  }
}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
