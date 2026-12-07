import type { CartStatus } from '../../domain/cart/shopping-cart.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';

export interface ListCartsInput {
  userId: string;
  status?: CartStatus | undefined;
  limit: number;
}

/** Lista os carrinhos do usuário E os compartilhados com ele, numa única consulta. */
export class ListCartsUseCase implements UseCase<ListCartsInput, CartOutput[]> {
  constructor(private readonly carts: ShoppingCartRepository) {}

  async execute(input: ListCartsInput): Promise<CartOutput[]> {
    const carts = await this.carts.findByMember(input.userId, {
      status: input.status,
      limit: input.limit,
    });
    return carts.map((cart) => toCartOutput(cart, input.userId));
  }
}
