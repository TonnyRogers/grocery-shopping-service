import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildHttpServer } from '../../src/adapters/inbound/http/server.js';
import { loadConfig } from '../../src/main/config.js';
import { createContainer } from '../../src/main/container.js';

/**
 * Teste de ponta a ponta do adapter HTTP com a composition root real,
 * trocando apenas os adapters de saída (memória + auth de dev).
 */
describe('HTTP API', () => {
  let app: FastifyInstance;
  const alice = { authorization: 'Bearer alice' };
  const bob = { authorization: 'Bearer bob' };

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      PERSISTENCE_DRIVER: 'memory',
      AUTH_PROVIDER: 'dev',
    });
    app = await buildHttpServer(createContainer(config).http);
  });

  afterAll(() => app.close());

  it('exposes health checks without authentication', async () => {
    expect((await app.inject({ method: 'GET', url: '/health/live' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode).toBe(200);
  });

  it('requires a bearer token', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/carts' });
    expect(response.statusCode).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
  });

  it('rejects a malformed authorization header instead of using part of it', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/carts',
      headers: { authorization: 'Bearer alice extra-part' },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().detail).toBe('Malformed authorization header');
  });

  it('runs the full shopping flow', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/carts',
      headers: alice,
      payload: { name: 'Feira', date: '2026-12-07' },
    });
    expect(created.statusCode).toBe(201);
    const cart = created.json();
    expect(created.headers.location).toBe(`/v1/carts/${cart.id}`);

    const withProduct = await app.inject({
      method: 'POST',
      url: `/v1/carts/${cart.id}/products`,
      headers: alice,
      payload: { name: 'Café', quantity: 2, price: 18.9 },
    });
    expect(withProduct.statusCode).toBe(201);
    const productId = withProduct.json().products[0].id;

    const updated = await app.inject({
      method: 'PATCH',
      url: `/v1/carts/${cart.id}/products/${productId}`,
      headers: alice,
      payload: { completed: true },
    });
    expect(updated.json()).toMatchObject({ total: 37.8, itemCount: 1, products: [{ completed: true }] });

    const completed = await app.inject({
      method: 'POST',
      url: `/v1/carts/${cart.id}/complete`,
      headers: alice,
    });
    expect(completed.json()).toMatchObject({ status: 'completed', completed: true });

    const list = await app.inject({ method: 'GET', url: '/v1/carts?status=completed', headers: alice });
    expect(list.json()).toHaveLength(1);

    const insights = await app.inject({ method: 'GET', url: '/v1/insights/spending', headers: alice });
    expect(insights.json().currentMonthTotal).toBe(37.8);
  });

  it('isolates carts between users', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/carts',
      headers: alice,
      payload: { name: 'Privado', date: '2026-12-07' },
    });
    const response = await app.inject({ method: 'GET', url: `/v1/carts/${created.json().id}`, headers: bob });
    expect(response.statusCode).toBe(404);
  });

  it('maps errors to problem details', async () => {
    const badShape = await app.inject({
      method: 'POST',
      url: '/v1/carts',
      headers: alice,
      payload: { name: 'X', date: 'amanhã' },
    });
    expect(badShape.statusCode).toBe(400);
    expect(badShape.json().errors[0].path).toBe('date');

    const created = await app.inject({
      method: 'POST',
      url: '/v1/carts',
      headers: alice,
      payload: { name: 'Vazio', date: '2026-12-07' },
    });
    const badValue = await app.inject({
      method: 'POST',
      url: `/v1/carts/${created.json().id}/products`,
      headers: alice,
      payload: { name: 'Leite', quantity: 1, price: -5 },
    });
    expect(badValue.statusCode).toBe(400);
    expect(badValue.json().code).toBe('INVALID_VALUE');

    const businessRule = await app.inject({
      method: 'POST',
      url: `/v1/carts/${created.json().id}/complete`,
      headers: alice,
    });
    expect(businessRule.statusCode).toBe(422);
  });
});
