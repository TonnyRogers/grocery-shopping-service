import type { FastifyPluginAsync } from 'fastify';

export type ReadinessProbe = () => Promise<boolean>;

/**
 * liveness: o processo está de pé (reiniciar se falhar).
 * readiness: as dependências respondem (tirar do balanceador se falhar).
 */
export function healthRoutes(readinessProbe: ReadinessProbe): FastifyPluginAsync {
  return async (app) => {
    const noRateLimit = { config: { rateLimit: false } };

    app.get('/health/live', noRateLimit, async () => ({ status: 'ok' }));

    app.get('/health/ready', noRateLimit, async (request, reply) => {
      const ready = await readinessProbe().catch((error: unknown) => {
        request.log.warn({ err: error }, 'Readiness probe failed');
        return false;
      });
      return reply.status(ready ? 200 : 503).send({ status: ready ? 'ok' : 'unavailable' });
    });
  };
}
