import { randomUUID } from 'node:crypto';
import type { App } from 'firebase-admin/app';
import { deleteApp } from 'firebase-admin/app';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FirestoreShoppingCartRepository } from '../../../src/adapters/outbound/persistence/firestore/firestore-shopping-cart-repository.js';
import { FirestoreSpendingQuery } from '../../../src/adapters/outbound/persistence/firestore/firestore-spending-query.js';
import { ConcurrencyConflictError } from '../../../src/application/errors.js';
import { Product } from '../../../src/domain/cart/product.js';
import { ShoppingCart } from '../../../src/domain/cart/shopping-cart.js';
import { Money } from '../../../src/domain/shared/money.js';
import { Quantity } from '../../../src/domain/shared/quantity.js';
import { createFirebaseApp, createFirestore } from '../../../src/main/firebase.js';

/**
 * Teste de contrato do adapter contra o EMULADOR do Firestore.
 * Rode com `npm run test:firestore` (sobe e derruba o emulador automaticamente).
 * Atenção: o emulador NÃO acusa índice composto faltando; confira
 * firestore.indexes.json sempre que mudar uma consulta.
 */
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('Firestore adapters', () => {
  let app: App;
  let db: Firestore;
  let carts: FirestoreShoppingCartRepository;
  let spending: FirestoreSpendingQuery;
  // Ids aleatórios por execução: os testes não interferem entre si (dados fictícios).
  const ownerId = `user-${randomUUID()}`;
  const partnerId = `user-${randomUUID()}`;
  const now = new Date('2026-12-06T12:00:00Z');

  beforeAll(() => {
    app = createFirebaseApp('demo-grocery');
    db = createFirestore(app);
    carts = new FirestoreShoppingCartRepository(db);
    spending = new FirestoreSpendingQuery(db);
  });

  afterAll(async () => {
    await db.terminate();
    await deleteApp(app);
  });

  const newCart = (id = randomUUID()) =>
    ShoppingCart.create({ id, ownerId, name: 'Feira', shoppingDate: now, now });

  const arroz = (price = 25) =>
    Product.create({ id: randomUUID(), name: 'Arroz', quantity: Quantity.of(1), price: Money.fromDecimal(price) });

  it('round-trips the aggregate with embedded products', async () => {
    const cart = newCart();
    cart.addProduct(
      Product.create({ id: 'p1', name: 'Feijão', quantity: Quantity.of(2), price: Money.fromDecimal(8.49) }),
      now,
    );
    await carts.save(cart);

    const loaded = await carts.findById(ownerId, cart.id);
    expect(loaded?.version).toBe(1);
    expect(loaded?.total.cents).toBe(1698);
    expect(loaded?.products[0]?.name).toBe('Feijão');
    expect(loaded?.memberIds).toEqual([ownerId]);
    expect(await carts.findById('someone-else', cart.id)).toBeNull();
  });

  it('detects concurrent modifications (optimistic locking)', async () => {
    const cart = newCart();
    await carts.save(cart);

    const first = await carts.findById(ownerId, cart.id);
    const second = await carts.findById(ownerId, cart.id);
    first!.updateDetails({ name: 'Device A' }, now);
    second!.updateDetails({ name: 'Device B' }, now);

    await carts.save(first!);
    await expect(carts.save(second!)).rejects.toThrow(ConcurrencyConflictError);
  });

  it('lists by status and queries completed totals', async () => {
    const done = newCart();
    done.addProduct(arroz(), now);
    done.complete(now);
    await carts.save(done);

    const completed = await carts.findByMember(ownerId, { status: 'completed', limit: 10 });
    expect(completed.map((c) => c.id)).toEqual([done.id]);

    const totals = await spending.findCompletedCartTotals(ownerId, new Date('2026-12-01T00:00:00Z'), now);
    expect(totals).toEqual([{ completedAt: now, totalCents: 2500 }]);
  });

  it('shares a cart through an invite: partner lists, loads and sees spending', async () => {
    const cart = newCart();
    cart.addProduct(arroz(10), now);
    cart.createInvite(ownerId, `hash-${randomUUID()}`, now);
    await carts.save(cart);

    const byCode = await carts.findByInviteCodeHash(cart.invite!.codeHash);
    expect(byCode?.id).toBe(cart.id);
    byCode!.acceptInvite(partnerId, cart.invite!.codeHash, now);
    byCode!.complete(now);
    await carts.save(byCode!);

    expect((await carts.findById(partnerId, cart.id))?.memberIds).toEqual([ownerId, partnerId]);
    // Convite é de uso único: o hash some do documento.
    expect(await carts.findByInviteCodeHash(cart.invite!.codeHash)).toBeNull();

    const partnerCarts = await carts.findByMember(partnerId, { limit: 10 });
    expect(partnerCarts.map((c) => c.id)).toEqual([cart.id]);

    const partnerTotals = await spending.findCompletedCartTotals(partnerId, new Date('2026-12-01T00:00:00Z'), now);
    expect(partnerTotals).toEqual([{ completedAt: now, totalCents: 1000 }]);
  });

  it('reads documents written before sharing existed (no memberIds)', async () => {
    const id = randomUUID();
    const legacy = newCart(id);
    await carts.save(legacy);
    // Simula um documento antigo: apaga os campos novos.
    await db.collection('carts').doc(id).update({
      memberIds: FieldValue.delete(),
      inviteCodeHash: FieldValue.delete(),
      inviteExpiresAt: FieldValue.delete(),
    });

    expect((await carts.findById(ownerId, id))?.memberIds).toEqual([ownerId]);
  });

  it('deletes a cart only for its owner', async () => {
    const cart = newCart();
    await carts.save(cart);
    await carts.delete(partnerId, cart.id);
    expect(await carts.findById(ownerId, cart.id)).not.toBeNull();

    await carts.delete(ownerId, cart.id);
    expect(await carts.findById(ownerId, cart.id)).toBeNull();
  });
});
