import type { FastifyPluginAsync } from 'fastify';
import type { CartOutput } from '../../../../application/dtos/cart-output.js';
import type { UseCase } from '../../../../application/ports/use-case.js';
import type { AcceptCartInviteInput } from '../../../../application/use-cases/accept-cart-invite.js';
import type {
  CartInviteOutput,
  CreateCartInviteInput,
} from '../../../../application/use-cases/create-cart-invite.js';
import type { RemoveCartMemberInput } from '../../../../application/use-cases/remove-cart-member.js';
import { currentUser } from '../auth/authenticate.js';
import { acceptInviteBody, cartParams, memberParams } from '../schemas.js';
import { parse } from '../validation.js';

export interface SharingUseCases {
  createCartInvite: UseCase<CreateCartInviteInput, CartInviteOutput>;
  acceptCartInvite: UseCase<AcceptCartInviteInput, CartOutput>;
  removeCartMember: UseCase<RemoveCartMemberInput, void>;
}

/**
 * Compartilhamento de carrinhos (convite de uso único).
 *  1. o dono cria o convite e envia o link ao parceiro;
 *  2. o parceiro, autenticado, aceita com o código;
 *  3. qualquer um dos dois desfaz (dono remove / parceiro sai).
 */
export function sharingRoutes(useCases: SharingUseCases): FastifyPluginAsync {
  return async (app) => {
    app.post('/carts/:cartId/invites', async (request, reply) => {
      const { cartId } = parse(cartParams, request.params);
      const invite = await useCases.createCartInvite.execute({
        userId: currentUser(request).id,
        cartId,
      });
      // O código é uma credencial: não deve ficar em cache de navegador/proxy.
      return reply.status(201).header('cache-control', 'no-store').send(invite);
    });

    app.post('/cart-invites/accept', async (request) => {
      const { code } = parse(acceptInviteBody, request.body);
      return useCases.acceptCartInvite.execute({ userId: currentUser(request).id, code });
    });

    app.delete('/carts/:cartId/members/:memberId', async (request, reply) => {
      const params = parse(memberParams, request.params);
      await useCases.removeCartMember.execute({ userId: currentUser(request).id, ...params });
      return reply.status(204).send();
    });
  };
}
