import type { ShoppingCart } from '../../domain/cart/shopping-cart.js';
import { NotFoundError } from '../../domain/shared/errors.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';

/**
 * Carrega o carrinho se userId for membro (dono ou parceiro); senão, NotFound.
 * Não revela a terceiros que o carrinho existe (404, nunca 403).
 */
export async function loadCartOrFail(
  carts: ShoppingCartRepository,
  userId: string,
  cartId: string,
): Promise<ShoppingCart> {
  const cart = await carts.findById(userId, cartId);
  if (!cart) {
    throw new NotFoundError(`Cart ${cartId} not found`);
  }
  return cart;
}
