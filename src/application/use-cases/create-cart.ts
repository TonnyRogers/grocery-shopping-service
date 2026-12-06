import { ShoppingCart } from '../../domain/cart/shopping-cart.js';
import { parseCalendarDate } from '../../domain/shared/guards.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { IdGenerator } from '../ports/id-generator.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';

export interface CreateCartInput {
  /** Usuário autenticado; vira o DONO do carrinho. */
  userId: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
}

export class CreateCartUseCase implements UseCase<CreateCartInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateCartInput): Promise<CartOutput> {
    const cart = ShoppingCart.create({
      id: this.ids.next(),
      ownerId: input.userId,
      name: input.name,
      shoppingDate: parseCalendarDate(input.date),
      now: this.clock.now(),
    });
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
