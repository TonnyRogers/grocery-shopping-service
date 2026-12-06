import { describe, expect, it } from 'vitest';
import { Product } from '../../../src/domain/cart/product.js';
import { ShoppingCart } from '../../../src/domain/cart/shopping-cart.js';
import {
  BusinessRuleViolationError,
  ForbiddenError,
  NotFoundError,
} from '../../../src/domain/shared/errors.js';
import { Money } from '../../../src/domain/shared/money.js';
import { Quantity } from '../../../src/domain/shared/quantity.js';

// Dados fictícios.
const OWNER = 'owner-1';
const PARTNER = 'partner-1';
const STRANGER = 'stranger-1';
const now = new Date('2026-12-06T12:00:00Z');
const later = (ms: number) => new Date(now.getTime() + ms);

const newCart = () =>
  ShoppingCart.create({ id: 'cart-1', ownerId: OWNER, name: 'Feira', shoppingDate: now, now });

const sharedCart = () => {
  const cart = newCart();
  cart.createInvite(OWNER, 'hash-1', now);
  cart.acceptInvite(PARTNER, 'hash-1', now);
  return cart;
};

describe('ShoppingCart sharing', () => {
  it('starts private, with the owner as the only member', () => {
    const cart = newCart();
    expect(cart.memberIds).toEqual([OWNER]);
    expect(cart.isShared).toBe(false);
    expect(cart.roleOf(OWNER)).toBe('owner');
  });

  it('lets the partner join with a valid invite, only once', () => {
    const cart = sharedCart();
    expect(cart.memberIds).toEqual([OWNER, PARTNER]);
    expect(cart.isShared).toBe(true);
    expect(cart.roleOf(PARTNER)).toBe('member');
    expect(cart.invite).toBeNull();
    expect(() => cart.acceptInvite(STRANGER, 'hash-1', now)).toThrow(NotFoundError);
  });

  it('rejects a wrong or expired invite as not found', () => {
    const cart = newCart();
    const invite = cart.createInvite(OWNER, 'hash-1', now);
    expect(invite.expiresAt).toEqual(later(ShoppingCart.INVITE_TTL_MS));

    expect(() => cart.acceptInvite(PARTNER, 'wrong', now)).toThrow(NotFoundError);
    expect(() => cart.acceptInvite(PARTNER, 'hash-1', later(ShoppingCart.INVITE_TTL_MS))).toThrow(
      NotFoundError,
    );
  });

  it('replaces the previous invite when a new one is created', () => {
    const cart = newCart();
    cart.createInvite(OWNER, 'old', now);
    cart.createInvite(OWNER, 'new', now);
    expect(() => cart.acceptInvite(PARTNER, 'old', now)).toThrow(NotFoundError);
    cart.acceptInvite(PARTNER, 'new', now);
    expect(cart.isMember(PARTNER)).toBe(true);
  });

  it('does not let the owner accept their own invite', () => {
    const cart = newCart();
    cart.createInvite(OWNER, 'hash-1', now);
    expect(() => cart.acceptInvite(OWNER, 'hash-1', now)).toThrow(BusinessRuleViolationError);
  });

  it(`limits a cart to ${ShoppingCart.MAX_MEMBERS} members`, () => {
    expect(() => sharedCart().createInvite(OWNER, 'hash-2', now)).toThrow(BusinessRuleViolationError);
  });

  it('only the owner invites and deletes', () => {
    const cart = sharedCart();
    cart.removeMember(OWNER, PARTNER, now);
    expect(() => cart.createInvite(PARTNER, 'hash-2', now)).toThrow(ForbiddenError);
    expect(() => sharedCart().ensureCanBeDeletedBy(PARTNER)).toThrow(ForbiddenError);
    expect(() => sharedCart().ensureCanBeDeletedBy(OWNER)).not.toThrow();
  });

  it('cannot be shared once completed', () => {
    const cart = newCart();
    cart.addProduct(
      Product.create({ id: 'p1', name: 'Café', quantity: Quantity.of(1), price: Money.fromDecimal(10) }),
      now,
    );
    cart.complete(now);
    expect(() => cart.createInvite(OWNER, 'hash-1', now)).toThrow(BusinessRuleViolationError);
  });

  it('lets the partner leave and the owner remove the partner', () => {
    const leaving = sharedCart();
    leaving.removeMember(PARTNER, PARTNER, now);
    expect(leaving.memberIds).toEqual([OWNER]);

    const removing = sharedCart();
    removing.removeMember(OWNER, PARTNER, now);
    expect(removing.isShared).toBe(false);
  });

  it('protects the owner membership', () => {
    const cart = sharedCart();
    expect(() => cart.removeMember(OWNER, OWNER, now)).toThrow(BusinessRuleViolationError);
    expect(() => cart.removeMember(PARTNER, OWNER, now)).toThrow(BusinessRuleViolationError);
    expect(() => cart.removeMember(OWNER, STRANGER, now)).toThrow(NotFoundError);
  });
});
