import { HttpException, HttpStatus } from '@nestjs/common';

const REASONS: Partial<Record<HttpStatus, string>> = {
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'Unprocessable Entity',
};

/** An error the web app can explain: `messageKey` is one of its translation keys, `message` is for developers. */
export class WebError extends HttpException {
  constructor(status: HttpStatus, messageKey: string, message: string) {
    super({ statusCode: status, error: REASONS[status], message, messageKey }, status);
  }
}

export const notFound = (message: string, messageKey = 'errors.notFound') =>
  new WebError(HttpStatus.NOT_FOUND, messageKey, message);
export const forbidden = (message: string, messageKey = 'errors.forbidden') =>
  new WebError(HttpStatus.FORBIDDEN, messageKey, message);
export const conflict = (messageKey: string, message: string) => new WebError(HttpStatus.CONFLICT, messageKey, message);
export const invalid = (messageKey: string, message: string) =>
  new WebError(HttpStatus.UNPROCESSABLE_ENTITY, messageKey, message);
