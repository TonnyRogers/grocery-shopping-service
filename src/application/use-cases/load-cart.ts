import type { ShoppingCart } from '../../domain/cart/shopping-cart.js';
import { NotFoundError } from '../../domain/shared/errors.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';

/** Carrega o carrinho do dono ou falha com NotFound (não revela carrinhos de terceiros). */
export async function loadCartOrFail(
  carts: ShoppingCartRepository,
  ownerId: string,
  cartId: string,
): Promise<ShoppingCart> {
  const cart = await carts.findById(ownerId, cartId);
  if (!cart) {
    throw new NotFoundError(`Cart ${cartId} not found`);
  }
  return cart;
}
