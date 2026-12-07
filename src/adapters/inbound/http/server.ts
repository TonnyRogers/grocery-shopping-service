import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { authenticate } from './auth/authenticate.js';
import type { TokenVerifier } from './auth/token-verifier.js';
import { errorHandler } from './error-handler.js';
import { cartRoutes, type CartUseCases } from './routes/cart-routes.js';
import { healthRoutes, type ReadinessProbe } from './routes/health-routes.js';
import { insightsRoutes, type InsightsUseCases } from './routes/insights-routes.js';
import { sharingRoutes, type SharingUseCases } from './routes/sharing-routes.js';

export interface HttpServerOptions {
  logLevel: string;
  prettyLogs: boolean;
  corsOrigins: string[];
  rateLimitMax: number;
  trustProxy: boolean;
}

export interface HttpServerDependencies {
  options: HttpServerOptions;
  tokenVerifier: TokenVerifier;
  readinessProbe: ReadinessProbe;
  useCases: CartUseCases & SharingUseCases & InsightsUseCases;
}

/**
 * Factory do adapter HTTP. Recebe tudo por injeção — não instancia
 * repositórios nem SDKs (isso é papel da composition root).
 */
export async function buildHttpServer(deps: HttpServerDependencies): Promise<FastifyInstance> {
  const { options } = deps;

  const app = Fastify({
    logger: {
      level: options.logLevel,
      // Tokens nunca devem aparecer em logs.
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      ...(options.prettyLogs ? { transport: { target: 'pino-pretty' } } : {}),
    },
    trustProxy: options.trustProxy,
    bodyLimit: 64 * 1024,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });

  app.decorateRequest('user', null);
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((request, reply) =>
    reply.status(404).type('application/problem+json').send({
      type: 'about:blank',
      status: 404,
      title: 'Not found',
      detail: `Route ${request.method} ${request.url} not found`,
    }),
  );

  await app.register(helmet);
  await app.register(cors, {
    origin: options.corsOrigins.length > 0 ? options.corsOrigins : false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  });
  await app.register(rateLimit, { max: options.rateLimitMax, timeWindow: '1 minute' });

  await app.register(healthRoutes(deps.readinessProbe));

  // Tudo sob /v1 exige autenticação (secure by default).
  await app.register(
    async (v1) => {
      v1.addHook('onRequest', authenticate(deps.tokenVerifier));
      await v1.register(cartRoutes(deps.useCases));
      await v1.register(sharingRoutes(deps.useCases));
      await v1.register(insightsRoutes(deps.useCases));
    },
    { prefix: '/v1' },
  );

  return app;
}
