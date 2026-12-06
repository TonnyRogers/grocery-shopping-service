import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface RemoveProductInput {
  userId: string;
  cartId: string;
  productId: string;
}

export class RemoveProductUseCase implements UseCase<RemoveProductInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: RemoveProductInput): Promise<CartOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    cart.removeProduct(input.productId, this.clock.now());
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
