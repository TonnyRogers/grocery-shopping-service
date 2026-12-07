import type { Clock } from '../ports/clock.js';
import type { InviteCodes } from '../ports/invite-codes.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface CreateCartInviteInput {
  userId: string;
  cartId: string;
}

export interface CartInviteOutput {
  /**
   * Código em claro. Só existe NESTA resposta: no banco fica apenas o hash.
   * O frontend monta o link e o dono envia ao parceiro.
   */
  code: string;
  expiresAt: string;
}

/**
 * Compartilhar = gerar um convite de uso único que o parceiro aceita.
 *
 * Por que convite (link) e não "compartilhar com o e-mail X"?
 *  - consentimento: o parceiro decide entrar, ninguém é adicionado à revelia;
 *  - privacidade/LGPD: a API não precisa receber nem buscar e-mail de terceiros;
 *  - segurança: buscar usuário por e-mail permitiria descobrir quem tem conta
 *    (enumeração). Com convite, a API nada revela sobre outros usuários.
 */
export class CreateCartInviteUseCase implements UseCase<CreateCartInviteInput, CartInviteOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly inviteCodes: InviteCodes,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateCartInviteInput): Promise<CartInviteOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    const code = this.inviteCodes.generate();
    const invite = cart.createInvite(input.userId, this.inviteCodes.hash(code), this.clock.now());
    await this.carts.save(cart);
    return { code, expiresAt: invite.expiresAt.toISOString() };
  }
}
