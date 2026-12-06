import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface GetCartInput {
  userId: string;
  cartId: string;
}

export class GetCartUseCase implements UseCase<GetCartInput, CartOutput> {
  constructor(private readonly carts: ShoppingCartRepository) {}

  async execute(input: GetCartInput): Promise<CartOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    return toCartOutput(cart, input.userId);
  }
}
