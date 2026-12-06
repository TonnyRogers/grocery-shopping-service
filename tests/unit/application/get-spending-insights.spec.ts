import { describe, expect, it } from 'vitest';
import { InMemoryShoppingCartRepository } from '../../../src/adapters/outbound/persistence/in-memory/in-memory-shopping-cart-repository.js';
import type { Clock } from '../../../src/application/ports/clock.js';
import { GetSpendingInsightsUseCase } from '../../../src/application/use-cases/get-spending-insights.js';
import { Product } from '../../../src/domain/cart/product.js';
import { ShoppingCart } from '../../../src/domain/cart/shopping-cart.js';
import { InvalidValueError } from '../../../src/domain/shared/errors.js';
import { Money } from '../../../src/domain/shared/money.js';
import { Quantity } from '../../../src/domain/shared/quantity.js';

const fixedClock = (iso: string): Clock => ({ now: () => new Date(iso) });

async function seedCompletedCart(
  repo: InMemoryShoppingCartRepository,
  id: string,
  ownerId: string,
  price: number,
  completedAt: string,
) {
  const date = new Date(completedAt);
  const cart = ShoppingCart.create({ id, ownerId, name: id, shoppingDate: date, now: date });
  cart.addProduct(
    Product.create({ id: `${id}-p`, name: 'Arroz', quantity: Quantity.of(1), price: Money.fromDecimal(price) }),
    date,
  );
  cart.complete(date);
  await repo.save(cart);
}

describe('GetSpendingInsightsUseCase', () => {
  it('groups completed carts by month and compares with the previous month', async () => {
    const repo = new InMemoryShoppingCartRepository();
    await seedCompletedCart(repo, 'a', 'user-1', 320, '2026-11-10T10:00:00Z');
    await seedCompletedCart(repo, 'b', 'user-1', 300, '2026-12-02T10:00:00Z');
    await seedCompletedCart(repo, 'c', 'user-1', 150, '2026-12-05T10:00:00Z');
    await seedCompletedCart(repo, 'other-user', 'user-2', 999, '2026-12-05T10:00:00Z');
    await seedCompletedCart(repo, 'too-old', 'user-1', 50, '2026-08-31T23:00:00Z');

    const useCase = new GetSpendingInsightsUseCase(repo, fixedClock('2026-12-06T12:00:00Z'));
    const result = await useCase.execute({ ownerId: 'user-1', months: 3 });

    expect(result.monthly).toEqual([
      { month: '2026-10', total: 0, cartCount: 0 },
      { month: '2026-11', total: 320, cartCount: 1 },
      { month: '2026-12', total: 450, cartCount: 2 },
    ]);
    expect(result.currentMonthTotal).toBe(450);
    expect(result.previousMonthTotal).toBe(320);
    expect(result.changeFromPreviousMonth).toBe(40.6);
  });

  it('returns null change when there was no spending in the previous month', async () => {
    const useCase = new GetSpendingInsightsUseCase(
      new InMemoryShoppingCartRepository(),
      fixedClock('2026-12-06T12:00:00Z'),
    );
    const result = await useCase.execute({ ownerId: 'user-1', months: 2 });
    expect(result.changeFromPreviousMonth).toBeNull();
  });

  it('rejects an invalid period', async () => {
    const useCase = new GetSpendingInsightsUseCase(new InMemoryShoppingCartRepository(), fixedClock('2026-12-06T12:00:00Z'));
    await expect(useCase.execute({ ownerId: 'u', months: 1 })).rejects.toThrow(InvalidValueError);
  });
});
