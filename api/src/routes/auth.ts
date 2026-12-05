import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { AuthedRequest, HttpError, prisma, requireAuth, signToken, validate, wrap } from '../lib';

const r = Router();

const credentials = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(100),
});
const registerBody = credentials.extend({ name: z.string().trim().min(1).max(80) });

// Slow down brute-force attempts on credential endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const publicUser = { id: true, email: true, name: true, role: true } as const;

r.post(
  '/register',
  authLimiter,
  validate(registerBody),
  wrap(async (req, res) => {
    const { email, password, name } = req.body;
    // Public registration always creates MEMBER; ADMIN can only be seeded/promoted.
    const user = await prisma.user.create({
      data: { email, name, passwordHash: await bcrypt.hash(password, 10) },
      select: publicUser,
    });
    res.status(201).json({ token: signToken(user), user });
  }),
);

r.post(
  '/login',
  authLimiter,
  validate(credentials),
  wrap(async (req, res) => {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });
    // Same message for unknown email and wrong password (no user enumeration).
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Invalid email or password');
    res.json({ token: signToken(user), user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  }),
);

r.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: (req as AuthedRequest).user.id }, select: publicUser });
    if (!user) throw new HttpError(401, 'User no longer exists');
    res.json(user);
  }),
);

export default r;
