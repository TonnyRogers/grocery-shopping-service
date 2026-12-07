import { Writable } from 'node:stream';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildLoggerOptions } from '../../../src/adapters/inbound/http/logger.js';

/** Cria um Fastify com o logger de produção gravando num buffer em memória. */
function captureLogs() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const app = Fastify({
    logger: { ...buildLoggerOptions({ logLevel: 'info', prettyLogs: false }), stream },
  });
  const entries = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  return { app, entries };
}

describe('HTTP logger', () => {
  it('writes the level as a label so log aggregators classify errors correctly', async () => {
    const { app, entries } = captureLogs();
    app.log.error({ err: new Error('boom') }, 'Unhandled error');
    app.log.info('ready');
    await app.close();

    expect(entries().find((entry) => entry.msg === 'Unhandled error')?.level).toBe('error');
    expect(entries().find((entry) => entry.msg === 'ready')?.level).toBe('info');
  });
});
