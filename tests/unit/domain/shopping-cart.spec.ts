import { describe, expect, it } from 'vitest';
import { Product } from '../../../src/domain/cart/product.js';
import { ShoppingCart } from '../../../src/domain/cart/shopping-cart.js';
import {
  BusinessRuleViolationError,
  InvalidValueError,
  NotFoundError,
} from '../../../src/domain/shared/errors.js';
import { Money } from '../../../src/domain/shared/money.js';
import { Quantity } from '../../../src/domain/shared/quantity.js';

const now = new Date('2026-12-06T12:00:00Z');

const newCart = () =>
  ShoppingCart.create({
    id: 'cart-1',
    ownerId: 'user-1',
    name: '  Feira da semana  ',
    shoppingDate: new Date('2026-12-07T00:00:00Z'),
    now,
  });

const product = (id: string, quantity: number, price: number) =>
  Product.create({ id, name: `Produto ${id}`, quantity: Quantity.of(quantity), price: Money.fromDecimal(price) });

describe('ShoppingCart', () => {
  it('is created active, empty and with a trimmed name', () => {
    const cart = newCart();
    expect(cart.status).toBe('active');
    expect(cart.name).toBe('Feira da semana');
    expect(cart.itemCount).toBe(0);
    expect(cart.total.cents).toBe(0);
  });

  it('rejects an empty name', () => {
    expect(() =>
      ShoppingCart.create({ id: 'x', ownerId: 'u', name: '   ', shoppingDate: now, now }),
    ).toThrow(InvalidValueError);
  });

  it('derives total and itemCount from its products', () => {
    const cart = newCart();
    cart.addProduct(product('p1', 2, 4.5), now);
    cart.addProduct(product('p2', 1.5, 10), now);
    expect(cart.itemCount).toBe(2);
    expect(cart.total.toDecimal()).toBe(24);
  });

  it('updates and removes products through the aggregate root', () => {
    const cart = newCart();
    cart.addProduct(product('p1', 1, 5), now);
    cart.updateProduct('p1', { completed: true, quantity: Quantity.of(3) }, now);
    expect(cart.products[0]?.completed).toBe(true);
    expect(cart.total.toDecimal()).toBe(15);

    cart.removeProduct('p1', now);
    expect(cart.itemCount).toBe(0);
  });

  it('fails when the product does not exist', () => {
    expect(() => newCart().removeProduct('missing', now)).toThrow(NotFoundError);
  });

  it('cannot complete an empty cart', () => {
    expect(() => newCart().complete(now)).toThrow(BusinessRuleViolationError);
  });

  it('becomes read-only once completed', () => {
    const cart = newCart();
    cart.addProduct(product('p1', 1, 5), now);
    cart.complete(now);

    expect(cart.status).toBe('completed');
    expect(cart.completedAt).toEqual(now);
    expect(() => cart.addProduct(product('p2', 1, 1), now)).toThrow(BusinessRuleViolationError);
    expect(() => cart.updateDetails({ name: 'Outro' }, now)).toThrow(BusinessRuleViolationError);
  });

  it(`limits the cart to ${ShoppingCart.MAX_PRODUCTS} products`, () => {
    const cart = newCart();
    for (let i = 0; i < ShoppingCart.MAX_PRODUCTS; i++) cart.addProduct(product(`p${i}`, 1, 1), now);
    expect(() => cart.addProduct(product('extra', 1, 1), now)).toThrow(BusinessRuleViolationError);
  });
});
