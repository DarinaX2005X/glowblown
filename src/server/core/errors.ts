import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorCode } from '../../shared/api';

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  bad_request: 400,
  stale_client: 409,
  not_logged_in: 401,
  not_found: 404,
  day_closed: 410,
  rate_limited: 429,
  no_attempt: 409,
  not_allowed: 403,
  server: 500,
};

/** A failure with a message that is safe to show to the player. */
export class Failure extends Error {
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'Failure';
    this.code = code;
    this.status = STATUS[code];
  }
}
