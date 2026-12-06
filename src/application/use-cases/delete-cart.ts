import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface DeleteCartInput {
  ownerId: string;
  cartId: string;
}

export class DeleteCartUseCase implements UseCase<DeleteCartInput, void> {
  constructor(private readonly carts: ShoppingCartRepository) {}

  async execute(input: DeleteCartInput): Promise<void> {
    await loadCartOrFail(this.carts, input.ownerId, input.cartId);
    await this.carts.delete(input.ownerId, input.cartId);
  }
}
