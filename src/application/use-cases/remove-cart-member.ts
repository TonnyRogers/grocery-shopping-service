import type { Clock } from '../ports/clock.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface RemoveCartMemberInput {
  userId: string;
  cartId: string;
  /** Igual a userId = "sair do carrinho"; diferente = o dono removendo o parceiro. */
  memberId: string;
}

/** Desfaz o compartilhamento. As regras (quem pode remover quem) ficam no agregado. */
export class RemoveCartMemberUseCase implements UseCase<RemoveCartMemberInput, void> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: RemoveCartMemberInput): Promise<void> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    cart.removeMember(input.userId, input.memberId, this.clock.now());
    await this.carts.save(cart);
  }
}
