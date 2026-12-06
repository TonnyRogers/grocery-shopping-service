import { NotFoundError } from '../../domain/shared/errors.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { InviteCodes } from '../ports/invite-codes.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';

export interface AcceptCartInviteInput {
  /** Quem está entrando no carrinho (vem do token, como sempre). */
  userId: string;
  code: string;
}

/**
 * O parceiro entra no carrinho com o código recebido.
 *
 * Concorrência: se duas pessoas aceitarem o mesmo convite ao mesmo tempo,
 * as duas leem a mesma versão e só o primeiro save passa; o segundo recebe
 * 409. Assim o limite de membros nunca é furado (lock otimista do agregado).
 */
export class AcceptCartInviteUseCase implements UseCase<AcceptCartInviteInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly inviteCodes: InviteCodes,
    private readonly clock: Clock,
  ) {}

  async execute(input: AcceptCartInviteInput): Promise<CartOutput> {
    const codeHash = this.inviteCodes.hash(input.code);
    const cart = await this.carts.findByInviteCodeHash(codeHash);
    if (!cart) {
      throw new NotFoundError('Invite not found or expired');
    }
    cart.acceptInvite(input.userId, codeHash, this.clock.now());
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
