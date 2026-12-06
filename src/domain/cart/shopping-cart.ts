import { BusinessRuleViolationError, NotFoundError } from '../shared/errors.js';
import { requireText } from '../shared/guards.js';
import { Money } from '../shared/money.js';
import type { Product, ProductChanges } from './product.js';

export const CART_STATUSES = ['active', 'completed'] as const;
export type CartStatus = (typeof CART_STATUSES)[number];

export interface ShoppingCartProps {
  id: string;
  ownerId: string;
  name: string;
  /** Dia planejado para a compra (data civil, meia-noite UTC). */
  shoppingDate: Date;
  status: CartStatus;
  products: Product[];
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  /** Versão para controle de concorrência otimista (gerida pelo repositório). */
  version: number;
}

export interface CartDetailsChanges {
  name?: string | undefined;
  shoppingDate?: Date | undefined;
}

const NAME_MAX_LENGTH = 80;

/**
 * Raiz do agregado (DDD). Toda mudança passa por aqui, então as regras
 * de negócio ficam num único lugar e o agregado nunca fica inválido.
 *
 * Regras:
 *  - carrinho finalizado é somente leitura;
 *  - carrinho vazio não pode ser finalizado;
 *  - no máximo MAX_PRODUCTS produtos (o agregado é salvo como um único
 *    documento no Firestore, limitado a 1 MiB).
 *  - total e itemCount são DERIVADOS, nunca informados pelo cliente.
 */
export class ShoppingCart {
  static readonly MAX_PRODUCTS = 200;

  private constructor(private readonly props: ShoppingCartProps) {}

  static create(input: {
    id: string;
    ownerId: string;
    name: string;
    shoppingDate: Date;
    now: Date;
  }): ShoppingCart {
    return new ShoppingCart({
      id: input.id,
      ownerId: input.ownerId,
      name: requireText(input.name, 'Cart name', NAME_MAX_LENGTH),
      shoppingDate: input.shoppingDate,
      status: 'active',
      products: [],
      createdAt: input.now,
      updatedAt: input.now,
      completedAt: null,
      version: 0,
    });
  }

  static restore(props: ShoppingCartProps): ShoppingCart {
    return new ShoppingCart({ ...props, products: [...props.products] });
  }

  get id(): string {
    return this.props.id;
  }

  get ownerId(): string {
    return this.props.ownerId;
  }

  get name(): string {
    return this.props.name;
  }

  get shoppingDate(): Date {
    return this.props.shoppingDate;
  }

  get status(): CartStatus {
    return this.props.status;
  }

  get products(): readonly Product[] {
    return this.props.products;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  get completedAt(): Date | null {
    return this.props.completedAt;
  }

  get version(): number {
    return this.props.version;
  }

  get itemCount(): number {
    return this.props.products.length;
  }

  get total(): Money {
    return this.props.products.reduce((sum, product) => sum.add(product.subtotal), Money.zero());
  }

  updateDetails(changes: CartDetailsChanges, now: Date): void {
    this.ensureActive();
    if (changes.name !== undefined) {
      this.props.name = requireText(changes.name, 'Cart name', NAME_MAX_LENGTH);
    }
    if (changes.shoppingDate !== undefined) {
      this.props.shoppingDate = changes.shoppingDate;
    }
    this.touch(now);
  }

  addProduct(product: Product, now: Date): void {
    this.ensureActive();
    if (this.props.products.length >= ShoppingCart.MAX_PRODUCTS) {
      throw new BusinessRuleViolationError(
        `A cart cannot have more than ${ShoppingCart.MAX_PRODUCTS} products`,
      );
    }
    this.props.products.push(product);
    this.touch(now);
  }

  updateProduct(productId: string, changes: ProductChanges, now: Date): Product {
    this.ensureActive();
    const product = this.findProduct(productId);
    product.applyChanges(changes);
    this.touch(now);
    return product;
  }

  removeProduct(productId: string, now: Date): void {
    this.ensureActive();
    const product = this.findProduct(productId);
    this.props.products = this.props.products.filter((p) => p !== product);
    this.touch(now);
  }

  complete(now: Date): void {
    this.ensureActive();
    if (this.props.products.length === 0) {
      throw new BusinessRuleViolationError('An empty cart cannot be completed');
    }
    this.props.status = 'completed';
    this.props.completedAt = now;
    this.touch(now);
  }

  private findProduct(productId: string): Product {
    const product = this.props.products.find((p) => p.id === productId);
    if (!product) {
      throw new NotFoundError(`Product ${productId} not found in cart ${this.props.id}`);
    }
    return product;
  }

  private ensureActive(): void {
    if (this.props.status === 'completed') {
      throw new BusinessRuleViolationError('A completed cart cannot be modified');
    }
  }

  private touch(now: Date): void {
    this.props.updatedAt = now;
  }
}
