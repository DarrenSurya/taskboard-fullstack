import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash('password123', 10);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@demo.dev' },
    update: {},
    create: { email: 'admin@demo.dev', name: 'Demo Admin', role: 'ADMIN', passwordHash: hash },
  });
  const member = await prisma.user.upsert({
    where: { email: 'member@demo.dev' },
    update: {},
    create: { email: 'member@demo.dev', name: 'Demo Member', passwordHash: hash },
  });

  if ((await prisma.project.count()) > 0) return;
  const project = await prisma.project.create({
    data: {
      name: 'Website Relaunch',
      description: 'Sample project so the demo is not empty.',
      ownerId: admin.id,
      members: { create: [{ userId: admin.id }, { userId: member.id }] },
    },
  });
  await prisma.task.createMany({
    data: [
      { projectId: project.id, title: 'Write API docs', status: 'TODO', priority: 'MEDIUM', assigneeId: member.id },
      { projectId: project.id, title: 'Set up CI pipeline', status: 'IN_PROGRESS', priority: 'HIGH', assigneeId: admin.id },
      { projectId: project.id, title: 'Design database schema', status: 'DONE', priority: 'HIGH', assigneeId: admin.id },
    ],
  });
}

main().finally(() => prisma.$disconnect());
