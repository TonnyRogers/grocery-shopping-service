import type { FastifyServerOptions } from 'fastify';

/** A forma objeto da opção `logger` (sem o atalho `true`/`false`). */
type LoggerOptions = Exclude<NonNullable<FastifyServerOptions['logger']>, boolean>;

/**
 * Opções do logger (pino) do Fastify.
 *
 * Por padrão o pino grava o nível como número (`"level":50` = error). Agregadores
 * de log (Railway, Cloud Logging, Datadog...) esperam o nome do nível; sem ele,
 * classificam tudo como `info` e um erro 500 não dispara alerta. Por isso o
 * nível sai como texto (`"level":"error"`).
 *
 * Com `pino-pretty` (dev) mantemos o formato padrão: ali o leitor é humano.
 */
export function buildLoggerOptions(options: {
  logLevel: string;
  prettyLogs: boolean;
}): LoggerOptions {
  return {
    level: options.logLevel,
    // Tokens nunca devem aparecer em logs.
    redact: ['req.headers.authorization', 'req.headers.cookie'],
    ...(options.prettyLogs
      ? { transport: { target: 'pino-pretty' } }
      : { formatters: { level: (label: string) => ({ level: label }) } }),
  };
}
