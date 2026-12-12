import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../../config/env.js';

export function createCsrfMiddleware(_config: AppConfig) {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    next();
  };
}
