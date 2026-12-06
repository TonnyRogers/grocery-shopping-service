import type { CartStatus } from '../../domain/cart/shopping-cart.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';

export interface ListCartsInput {
  ownerId: string;
  status?: CartStatus | undefined;
  limit: number;
}

export class ListCartsUseCase implements UseCase<ListCartsInput, CartOutput[]> {
  constructor(private readonly carts: ShoppingCartRepository) {}

  async execute(input: ListCartsInput): Promise<CartOutput[]> {
    const carts = await this.carts.findByOwner(input.ownerId, {
      status: input.status,
      limit: input.limit,
    });
    return carts.map(toCartOutput);
  }
}
