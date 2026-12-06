import { buildHttpServer } from '../adapters/inbound/http/server.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const config = loadConfig();
const container = createContainer(config);
const app = await buildHttpServer(container.http);

/**
 * Graceful shutdown: o orquestrador (Docker/Cloud Run/K8s) envia SIGTERM;
 * paramos de aceitar conexões, terminamos as requisições em andamento e
 * fechamos o Firestore antes de sair.
 */
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  app.log.info({ signal }, 'Shutting down');
  const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  try {
    await app.close();
    await container.dispose();
    clearTimeout(forceExit);
    process.exit(0);
  } catch (error) {
    app.log.error({ err: error }, 'Error during shutdown');
    process.exit(1);
  }
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

await app.listen({ host: config.host, port: config.port });
