import type { FastifyPluginAsync } from 'fastify';
import type { CartOutput } from '../../../../application/dtos/cart-output.js';
import type { UseCase } from '../../../../application/ports/use-case.js';
import type { AddProductInput } from '../../../../application/use-cases/add-product.js';
import type { CompleteCartInput } from '../../../../application/use-cases/complete-cart.js';
import type { CreateCartInput } from '../../../../application/use-cases/create-cart.js';
import type { DeleteCartInput } from '../../../../application/use-cases/delete-cart.js';
import type { GetCartInput } from '../../../../application/use-cases/get-cart.js';
import type { ListCartsInput } from '../../../../application/use-cases/list-carts.js';
import type { RemoveProductInput } from '../../../../application/use-cases/remove-product.js';
import type { UpdateCartInput } from '../../../../application/use-cases/update-cart.js';
import type { UpdateProductInput } from '../../../../application/use-cases/update-product.js';
import { currentUser } from '../auth/authenticate.js';
import {
  addProductBody,
  cartParams,
  createCartBody,
  listCartsQuery,
  productParams,
  updateCartBody,
  updateProductBody,
} from '../schemas.js';
import { parse } from '../validation.js';

/** O adapter declara só os casos de uso de que precisa (Interface Segregation). */
export interface CartUseCases {
  createCart: UseCase<CreateCartInput, CartOutput>;
  listCarts: UseCase<ListCartsInput, CartOutput[]>;
  getCart: UseCase<GetCartInput, CartOutput>;
  updateCart: UseCase<UpdateCartInput, CartOutput>;
  completeCart: UseCase<CompleteCartInput, CartOutput>;
  deleteCart: UseCase<DeleteCartInput, void>;
  addProduct: UseCase<AddProductInput, CartOutput>;
  updateProduct: UseCase<UpdateProductInput, CartOutput>;
  removeProduct: UseCase<RemoveProductInput, CartOutput>;
}

/**
 * Controllers "magros": traduzem HTTP -> input do caso de uso -> HTTP.
 * Nenhuma regra de negócio aqui.
 */
export function cartRoutes(useCases: CartUseCases): FastifyPluginAsync {
  return async (app) => {
    app.post('/carts', async (request, reply) => {
      const body = parse(createCartBody, request.body);
      const cart = await useCases.createCart.execute({ ownerId: currentUser(request).id, ...body });
      return reply.status(201).header('location', `/v1/carts/${cart.id}`).send(cart);
    });

    app.get('/carts', async (request) => {
      const query = parse(listCartsQuery, request.query);
      return useCases.listCarts.execute({ ownerId: currentUser(request).id, ...query });
    });

    app.get('/carts/:cartId', async (request) => {
      const { cartId } = parse(cartParams, request.params);
      return useCases.getCart.execute({ ownerId: currentUser(request).id, cartId });
    });

    app.patch('/carts/:cartId', async (request) => {
      const { cartId } = parse(cartParams, request.params);
      const body = parse(updateCartBody, request.body);
      return useCases.updateCart.execute({ ownerId: currentUser(request).id, cartId, ...body });
    });

    app.delete('/carts/:cartId', async (request, reply) => {
      const { cartId } = parse(cartParams, request.params);
      await useCases.deleteCart.execute({ ownerId: currentUser(request).id, cartId });
      return reply.status(204).send();
    });

    app.post('/carts/:cartId/complete', async (request) => {
      const { cartId } = parse(cartParams, request.params);
      return useCases.completeCart.execute({ ownerId: currentUser(request).id, cartId });
    });

    app.post('/carts/:cartId/products', async (request, reply) => {
      const { cartId } = parse(cartParams, request.params);
      const body = parse(addProductBody, request.body);
      const cart = await useCases.addProduct.execute({
        ownerId: currentUser(request).id,
        cartId,
        ...body,
      });
      return reply.status(201).send(cart);
    });

    app.patch('/carts/:cartId/products/:productId', async (request) => {
      const params = parse(productParams, request.params);
      const body = parse(updateProductBody, request.body);
      return useCases.updateProduct.execute({
        ownerId: currentUser(request).id,
        ...params,
        ...body,
      });
    });

    app.delete('/carts/:cartId/products/:productId', async (request) => {
      const params = parse(productParams, request.params);
      return useCases.removeProduct.execute({ ownerId: currentUser(request).id, ...params });
    });
  };
}
