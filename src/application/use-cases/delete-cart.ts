import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface DeleteCartInput {
  userId: string;
  cartId: string;
}

/**
 * Exclui o carrinho para TODOS os membros, por isso só o dono pode.
 * O parceiro que não quer mais ver o carrinho usa RemoveCartMember (sair).
 */
export class DeleteCartUseCase implements UseCase<DeleteCartInput, void> {
  constructor(private readonly carts: ShoppingCartRepository) {}

  async execute(input: DeleteCartInput): Promise<void> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    cart.ensureCanBeDeletedBy(input.userId);
    await this.carts.delete(input.userId, input.cartId);
  }
}
