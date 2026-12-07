import { parseCalendarDate } from '../../domain/shared/guards.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface UpdateCartInput {
  userId: string;
  cartId: string;
  name?: string | undefined;
  date?: string | undefined;
}

export class UpdateCartUseCase implements UseCase<UpdateCartInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: UpdateCartInput): Promise<CartOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    cart.updateDetails(
      {
        name: input.name,
        shoppingDate: input.date === undefined ? undefined : parseCalendarDate(input.date),
      },
      this.clock.now(),
    );
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
