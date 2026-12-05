import { PrismaClient } from '@prisma/client';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ZodError, ZodTypeAny, z } from 'zod';

export const prisma = new PrismaClient();

export const config = {
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me',
  jwtExpiresInSeconds: 60 * 60,
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:4200',
};

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

/** Error with an HTTP status that is safe to show to clients. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export interface AuthUser {
  id: number;
  role: 'ADMIN' | 'MEMBER';
}
export type AuthedRequest = Request & { user: AuthUser };

export const signToken = (u: AuthUser) =>
  jwt.sign({ sub: u.id, role: u.role }, config.jwtSecret, { expiresIn: config.jwtExpiresInSeconds });

/** Authentication: requires a valid Bearer token. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Missing token'));
  try {
    const p = jwt.verify(header.slice(7), config.jwtSecret) as unknown as { sub: number; role: AuthUser['role'] };
    (req as AuthedRequest).user = { id: p.sub, role: p.role };
    next();
  } catch {
    next(new HttpError(401, 'Invalid or expired token'));
  }
};

/** Authorization: restrict a route to given roles. */
export const requireRole =
  (...roles: AuthUser['role'][]): RequestHandler =>
  (req, _res, next) =>
    roles.includes((req as AuthedRequest).user.role) ? next() : next(new HttpError(403, 'Forbidden'));

/** Validate and parse part of the request with a zod schema (input validation at the boundary). */
export const validate =
  <T extends ZodTypeAny>(schema: T, part: 'body' | 'query' | 'params' = 'body') =>
  (req: Request, _res: Response, next: NextFunction) => {
    const r = schema.safeParse(req[part]);
    if (!r.success) return next(r.error);
    Object.defineProperty(req, part, { value: r.data, writable: true, configurable: true });
    next();
  };

/** Lets async handlers throw without crashing; errors flow to the central handler. */
export const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

export const idParam = z.object({ id: z.coerce.number().int().positive() });

/** Central error handler: one response format, no internals leaked. */
export const errorHandler = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  const code = (err as { code?: string })?.code;
  if (code === 'P2002') return res.status(409).json({ error: 'Already exists' });
  if (code === 'P2025') return res.status(404).json({ error: 'Not found' });
  (req as Request & { log?: { error: (o: unknown, m: string) => void } }).log?.error({ err }, 'Unhandled error');
  return res.status(500).json({ error: 'Internal server error' });
};
