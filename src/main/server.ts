import { buildHttpServer } from '../adapters/inbound/http/server.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const config = loadConfig();
const container = createContainer(config);
const app = await buildHttpServer(container.http);

const FIRESTORE_ACCESS_HINT =
  'Cannot access Firestore. Outside Google Cloud, set FIREBASE_SERVICE_ACCOUNT_BASE64 ' +
  '(base64 of a service account key JSON); on Cloud Run, check the service account roles.';

let checkingDependencies = true;

/**
 * Rede de segurança: rejeições não tratadas (o SDK do Google rejeita promises
 * internas quando não acha credencial) viram log estruturado antes de encerrar.
 */
process.on('unhandledRejection', (reason) => {
  const message = checkingDependencies ? FIRESTORE_ACCESS_HINT : 'Unhandled promise rejection, exiting';
  app.log.fatal({ err: reason }, message);
  process.exit(1);
});

// Fail fast: sem acesso ao Firestore o serviço não sobe (o orquestrador mostra o
// erro no deploy), em vez de subir e cair na primeira requisição.
try {
  await container.checkDependencies();
  checkingDependencies = false;
} catch (error) {
  app.log.fatal({ err: error }, FIRESTORE_ACCESS_HINT);
  process.exit(1);
}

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
