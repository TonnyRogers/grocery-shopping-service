import { requireText } from '../shared/guards.js';
import type { Money } from '../shared/money.js';
import type { Quantity } from '../shared/quantity.js';

export interface ProductProps {
  id: string;
  name: string;
  quantity: Quantity;
  /** Preço unitário. */
  price: Money;
  /** Item já colocado no carrinho físico. */
  completed: boolean;
}

export interface ProductChanges {
  name?: string | undefined;
  quantity?: Quantity | undefined;
  price?: Money | undefined;
  completed?: boolean | undefined;
}

const NAME_MAX_LENGTH = 100;

/**
 * Entidade interna do agregado ShoppingCart: tem identidade, mas só é
 * alterada através da raiz do agregado (ShoppingCart), que garante as invariantes.
 */
export class Product {
  private constructor(private readonly props: ProductProps) {}

  static create(input: Omit<ProductProps, 'completed'>): Product {
    return new Product({
      ...input,
      name: requireText(input.name, 'Product name', NAME_MAX_LENGTH),
      completed: false,
    });
  }

  /** Reidrata um produto já persistido (as invariantes foram checadas na criação). */
  static restore(props: ProductProps): Product {
    return new Product({ ...props });
  }

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get quantity(): Quantity {
    return this.props.quantity;
  }

  get price(): Money {
    return this.props.price;
  }

  get completed(): boolean {
    return this.props.completed;
  }

  get subtotal(): Money {
    return this.props.price.multiply(this.props.quantity.value);
  }

  /** Deve ser chamado apenas pela raiz do agregado (ShoppingCart.updateProduct). */
  applyChanges(changes: ProductChanges): void {
    if (changes.name !== undefined) {
      this.props.name = requireText(changes.name, 'Product name', NAME_MAX_LENGTH);
    }
    if (changes.quantity !== undefined) this.props.quantity = changes.quantity;
    if (changes.price !== undefined) this.props.price = changes.price;
    if (changes.completed !== undefined) this.props.completed = changes.completed;
  }
}
