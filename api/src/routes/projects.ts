import { Router } from 'express';
import { z } from 'zod';
import { getProjectForManage, getProjectForUser } from '../access';
import { AuthedRequest, HttpError, idParam, prisma, validate, wrap } from '../lib';

const r = Router();
const me = (req: unknown) => (req as AuthedRequest).user;

const projectBody = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
});

r.get(
  '/',
  wrap(async (req, res) => {
    const u = me(req);
    const projects = await prisma.project.findMany({
      where: u.role === 'ADMIN' ? {} : { members: { some: { userId: u.id } } },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { tasks: true, members: true } } },
    });
    res.json(projects);
  }),
);

r.post(
  '/',
  validate(projectBody),
  wrap(async (req, res) => {
    const u = me(req);
    const project = await prisma.project.create({
      data: { ...req.body, ownerId: u.id, members: { create: { userId: u.id } } },
    });
    res.status(201).json(project);
  }),
);

r.get(
  '/:id',
  validate(idParam, 'params'),
  wrap(async (req, res) => {
    const project = await getProjectForUser(Number(req.params.id), me(req));
    const members = await prisma.projectMember.findMany({
      where: { projectId: project.id },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
    res.json({ ...project, members: members.map((m) => m.user) });
  }),
);

r.patch(
  '/:id',
  validate(idParam, 'params'),
  validate(projectBody.partial()),
  wrap(async (req, res) => {
    const project = await getProjectForManage(Number(req.params.id), me(req));
    res.json(await prisma.project.update({ where: { id: project.id }, data: req.body }));
  }),
);

r.delete(
  '/:id',
  validate(idParam, 'params'),
  wrap(async (req, res) => {
    const project = await getProjectForManage(Number(req.params.id), me(req));
    await prisma.project.delete({ where: { id: project.id } });
    res.status(204).end();
  }),
);

r.post(
  '/:id/members',
  validate(idParam, 'params'),
  validate(z.object({ email: z.string().email().toLowerCase() })),
  wrap(async (req, res) => {
    const project = await getProjectForManage(Number(req.params.id), me(req));
    const user = await prisma.user.findUnique({ where: { email: req.body.email } });
    if (!user) throw new HttpError(404, 'User not found');
    await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: project.id, userId: user.id } },
      create: { projectId: project.id, userId: user.id },
      update: {},
    });
    res.status(201).json({ id: user.id, name: user.name, email: user.email });
  }),
);

export default r;
