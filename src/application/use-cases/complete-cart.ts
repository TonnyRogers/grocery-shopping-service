import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface CompleteCartInput {
  userId: string;
  cartId: string;
}

/** Qualquer membro pode finalizar: o casal faz a compra junto. */
export class CompleteCartUseCase implements UseCase<CompleteCartInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: CompleteCartInput): Promise<CartOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    cart.complete(this.clock.now());
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
