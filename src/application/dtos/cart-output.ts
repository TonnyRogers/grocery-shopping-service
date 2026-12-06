import type { CartStatus, ShoppingCart } from '../../domain/cart/shopping-cart.js';
import { toCalendarDate } from '../../domain/shared/guards.js';

/**
 * DTO de saída: dados primitivos e serializáveis. Entidades de domínio nunca
 * "vazam" para fora da aplicação — assim o domínio evolui sem quebrar a API.
 * Os nomes seguem o contrato que o frontend já usa (products, price, completed...).
 */
export interface ProductOutput {
  id: string;
  name: string;
  quantity: number;
  price: number;
  subtotal: number;
  completed: boolean;
}

export interface CartOutput {
  id: string;
  name: string;
  date: string;
  status: CartStatus;
  completed: boolean;
  total: number;
  itemCount: number;
  products: ProductOutput[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export function toCartOutput(cart: ShoppingCart): CartOutput {
  return {
    id: cart.id,
    name: cart.name,
    date: toCalendarDate(cart.shoppingDate),
    status: cart.status,
    completed: cart.status === 'completed',
    total: cart.total.toDecimal(),
    itemCount: cart.itemCount,
    products: cart.products.map((product) => ({
      id: product.id,
      name: product.name,
      quantity: product.quantity.value,
      price: product.price.toDecimal(),
      subtotal: product.subtotal.toDecimal(),
      completed: product.completed,
    })),
    createdAt: cart.createdAt.toISOString(),
    updatedAt: cart.updatedAt.toISOString(),
    completedAt: cart.completedAt?.toISOString() ?? null,
  };
}
