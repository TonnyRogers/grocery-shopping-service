import { Money } from '../../domain/shared/money.js';
import { Quantity } from '../../domain/shared/quantity.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface UpdateProductInput {
  userId: string;
  cartId: string;
  productId: string;
  name?: string | undefined;
  quantity?: number | undefined;
  price?: number | undefined;
  completed?: boolean | undefined;
}

export class UpdateProductUseCase implements UseCase<UpdateProductInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: UpdateProductInput): Promise<CartOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    cart.updateProduct(
      input.productId,
      {
        name: input.name,
        quantity: input.quantity === undefined ? undefined : Quantity.of(input.quantity),
        price: input.price === undefined ? undefined : Money.fromDecimal(input.price),
        completed: input.completed,
      },
      this.clock.now(),
    );
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
