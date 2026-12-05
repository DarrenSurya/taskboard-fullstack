import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { getProjectForUser, getTaskForUser } from '../access';
import { AuthedRequest, HttpError, idParam, prisma, validate, wrap } from '../lib';

const r = Router();
const me = (req: unknown) => (req as AuthedRequest).user;

const status = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);

const taskBody = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullish(),
  status: status.optional(),
  priority: priority.optional(),
  dueDate: z.coerce.date().nullish(),
  assigneeId: z.number().int().positive().nullish(),
});

const listQuery = z.object({
  status: status.optional(),
  assigneeId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Assignee must belong to the project. */
async function assertAssigneeIsMember(projectId: number, assigneeId?: number | null) {
  if (!assigneeId) return;
  const m = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: assigneeId } } });
  if (!m) throw new HttpError(400, 'Assignee is not a member of this project');
}

const withAssignee = { assignee: { select: { id: true, name: true } } } as const;

// --- Tasks under a project -------------------------------------------------
r.get(
  '/projects/:id/tasks',
  validate(idParam, 'params'),
  validate(listQuery, 'query'),
  wrap(async (req, res) => {
    const projectId = Number(req.params.id);
    await getProjectForUser(projectId, me(req));
    const { status, assigneeId, q, page, pageSize } = req.query as unknown as z.infer<typeof listQuery>;
    const where: Prisma.TaskWhereInput = {
      projectId,
      ...(status && { status }),
      ...(assigneeId && { assigneeId }),
      ...(q && { title: { contains: q, mode: 'insensitive' } }),
    };
    // Server-side pagination: never ship the whole table to the browser.
    const [items, total] = await prisma.$transaction([
      prisma.task.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: withAssignee,
      }),
      prisma.task.count({ where }),
    ]);
    res.json({ items, total, page, pageSize });
  }),
);

r.post(
  '/projects/:id/tasks',
  validate(idParam, 'params'),
  validate(taskBody),
  wrap(async (req, res) => {
    const projectId = Number(req.params.id);
    await getProjectForUser(projectId, me(req));
    await assertAssigneeIsMember(projectId, req.body.assigneeId);
    const task = await prisma.task.create({ data: { ...req.body, projectId }, include: withAssignee });
    res.status(201).json(task);
  }),
);

// --- Single task -----------------------------------------------------------
r.get(
  '/tasks/:id',
  validate(idParam, 'params'),
  wrap(async (req, res) => {
    const base = await getTaskForUser(Number(req.params.id), me(req));
    const task = await prisma.task.findUnique({
      where: { id: base.id },
      include: {
        ...withAssignee,
        comments: { orderBy: { createdAt: 'asc' }, include: { author: { select: { id: true, name: true } } } },
      },
    });
    res.json(task);
  }),
);

r.patch(
  '/tasks/:id',
  validate(idParam, 'params'),
  validate(taskBody.partial()),
  wrap(async (req, res) => {
    const task = await getTaskForUser(Number(req.params.id), me(req));
    await assertAssigneeIsMember(task.projectId, req.body.assigneeId);
    res.json(await prisma.task.update({ where: { id: task.id }, data: req.body, include: withAssignee }));
  }),
);

r.delete(
  '/tasks/:id',
  validate(idParam, 'params'),
  wrap(async (req, res) => {
    const task = await getTaskForUser(Number(req.params.id), me(req));
    await prisma.task.delete({ where: { id: task.id } });
    res.status(204).end();
  }),
);

// --- Comments --------------------------------------------------------------
r.post(
  '/tasks/:id/comments',
  validate(idParam, 'params'),
  validate(z.object({ body: z.string().trim().min(1).max(1000) })),
  wrap(async (req, res) => {
    const task = await getTaskForUser(Number(req.params.id), me(req));
    const comment = await prisma.comment.create({
      data: { body: req.body.body, taskId: task.id, authorId: me(req).id },
      include: { author: { select: { id: true, name: true } } },
    });
    res.status(201).json(comment);
  }),
);

export default r;
