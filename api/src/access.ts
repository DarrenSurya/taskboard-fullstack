import { AuthUser, HttpError, prisma } from './lib';

/** Returns the project if the user may access it (member or ADMIN). Otherwise 404 to avoid leaking existence. */
export async function getProjectForUser(projectId: number, user: AuthUser) {
  const project = await prisma.project.findFirst({
    where: user.role === 'ADMIN' ? { id: projectId } : { id: projectId, members: { some: { userId: user.id } } },
  });
  if (!project) throw new HttpError(404, 'Project not found');
  return project;
}

/** Only the project owner or an ADMIN can manage the project itself. */
export async function getProjectForManage(projectId: number, user: AuthUser) {
  const project = await getProjectForUser(projectId, user);
  if (user.role !== 'ADMIN' && project.ownerId !== user.id) throw new HttpError(403, 'Only the owner can do this');
  return project;
}

export async function getTaskForUser(taskId: number, user: AuthUser) {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) throw new HttpError(404, 'Task not found');
  await getProjectForUser(task.projectId, user);
  return task;
}
