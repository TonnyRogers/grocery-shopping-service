import { Product } from '../../domain/cart/product.js';
import { Money } from '../../domain/shared/money.js';
import { Quantity } from '../../domain/shared/quantity.js';
import { toCartOutput, type CartOutput } from '../dtos/cart-output.js';
import type { Clock } from '../ports/clock.js';
import type { IdGenerator } from '../ports/id-generator.js';
import type { ShoppingCartRepository } from '../ports/shopping-cart-repository.js';
import type { UseCase } from '../ports/use-case.js';
import { loadCartOrFail } from './load-cart.js';

export interface AddProductInput {
  /** Usuário autenticado: dono ou parceiro do carrinho. */
  userId: string;
  cartId: string;
  name: string;
  quantity: number;
  /** Preço unitário em reais (decimal). */
  price: number;
}

export class AddProductUseCase implements UseCase<AddProductInput, CartOutput> {
  constructor(
    private readonly carts: ShoppingCartRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(input: AddProductInput): Promise<CartOutput> {
    const cart = await loadCartOrFail(this.carts, input.userId, input.cartId);
    const product = Product.create({
      id: this.ids.next(),
      name: input.name,
      quantity: Quantity.of(input.quantity),
      price: Money.fromDecimal(input.price),
    });
    cart.addProduct(product, this.clock.now());
    await this.carts.save(cart);
    return toCartOutput(cart, input.userId);
  }
}
