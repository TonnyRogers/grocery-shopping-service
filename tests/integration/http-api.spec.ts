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

  describe('cart sharing', () => {
    const carol = { authorization: 'Bearer carol' };

    async function createCart(name: string) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/carts',
        headers: alice,
        payload: { name, date: '2026-12-07' },
      });
      return response.json().id as string;
    }

    async function invite(cartId: string, headers = alice) {
      return app.inject({ method: 'POST', url: `/v1/carts/${cartId}/invites`, headers });
    }

    async function accept(code: string, headers = bob) {
      return app.inject({ method: 'POST', url: '/v1/cart-invites/accept', headers, payload: { code } });
    }

    it('shares a cart with the partner, who can view, edit and complete it', async () => {
      const cartId = await createCart('Compras do casal');

      const invited = await invite(cartId);
      expect(invited.statusCode).toBe(201);
      expect(invited.headers['cache-control']).toBe('no-store');
      const { code, expiresAt } = invited.json();
      expect(code).toEqual(expect.any(String));
      expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());

      const joined = await accept(code);
      expect(joined.statusCode).toBe(200);
      expect(joined.json()).toMatchObject({
        id: cartId,
        shared: true,
        role: 'member',
        members: [
          { id: 'alice', role: 'owner' },
          { id: 'bob', role: 'member' },
        ],
      });

      // O parceiro adiciona e marca itens; o dono vê as mudanças.
      const added = await app.inject({
        method: 'POST',
        url: `/v1/carts/${cartId}/products`,
        headers: bob,
        payload: { name: 'Pão', quantity: 1, price: 8 },
      });
      expect(added.statusCode).toBe(201);
      const productId = added.json().products[0].id;
      await app.inject({
        method: 'PATCH',
        url: `/v1/carts/${cartId}/products/${productId}`,
        headers: bob,
        payload: { completed: true },
      });
      const seenByAlice = await app.inject({ method: 'GET', url: `/v1/carts/${cartId}`, headers: alice });
      expect(seenByAlice.json()).toMatchObject({ role: 'owner', shared: true, products: [{ completed: true }] });

      // A listagem do parceiro inclui o carrinho compartilhado, marcado como tal.
      const bobList = await app.inject({ method: 'GET', url: '/v1/carts', headers: bob });
      expect(bobList.json()).toEqual([expect.objectContaining({ id: cartId, shared: true, role: 'member' })]);

      const completed = await app.inject({ method: 'POST', url: `/v1/carts/${cartId}/complete`, headers: bob });
      expect(completed.statusCode).toBe(200);

      // O gasto compartilhado aparece nos insights do parceiro.
      const insights = await app.inject({ method: 'GET', url: '/v1/insights/spending', headers: bob });
      expect(insights.json().currentMonthTotal).toBe(8);
    });

    it('keeps owner-only actions with the owner', async () => {
      const cartId = await createCart('Só da Alice decide');
      await accept((await invite(cartId)).json().code);

      expect((await invite(cartId, bob)).statusCode).toBe(403);
      const deleted = await app.inject({ method: 'DELETE', url: `/v1/carts/${cartId}`, headers: bob });
      expect(deleted.statusCode).toBe(403);
      expect(deleted.json().code).toBe('FORBIDDEN');

      // Carrinho cheio: não aceita um terceiro.
      expect((await invite(cartId)).statusCode).toBe(422);
    });

    it('rejects unknown, reused and own invites', async () => {
      expect((await accept('codigo-inexistente')).statusCode).toBe(404);

      const cartId = await createCart('Convite único');
      const { code } = (await invite(cartId)).json();
      expect((await accept(code, alice)).statusCode).toBe(422);
      expect((await accept(code, bob)).statusCode).toBe(200);
      expect((await accept(code, carol)).statusCode).toBe(404);
    });

    it('lets the partner leave, after which the cart is private again', async () => {
      const cartId = await createCart('Vamos desfazer');
      await accept((await invite(cartId)).json().code);

      const left = await app.inject({ method: 'DELETE', url: `/v1/carts/${cartId}/members/bob`, headers: bob });
      expect(left.statusCode).toBe(204);
      expect((await app.inject({ method: 'GET', url: `/v1/carts/${cartId}`, headers: bob })).statusCode).toBe(404);

      const seenByAlice = await app.inject({ method: 'GET', url: `/v1/carts/${cartId}`, headers: alice });
      expect(seenByAlice.json()).toMatchObject({ shared: false, members: [{ id: 'alice', role: 'owner' }] });
    });

    it('does not let strangers touch membership', async () => {
      const cartId = await createCart('Privado');
      const response = await app.inject({
        method: 'DELETE',
        url: `/v1/carts/${cartId}/members/alice`,
        headers: carol,
      });
      expect(response.statusCode).toBe(404);
    });
  });
});
