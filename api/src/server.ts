import { createApp, logger } from './app';
import { prisma } from './lib';

const port = Number(process.env.PORT ?? 3000);
const server = createApp().listen(port, () => logger.info(`API listening on :${port}`));

// Graceful shutdown so in-flight requests finish on deploys.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}
