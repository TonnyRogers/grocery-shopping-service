import { Product } from '../../../domain/cart/product.js';
import { ShoppingCart, type CartStatus } from '../../../domain/cart/shopping-cart.js';
import { Money } from '../../../domain/shared/money.js';
import { Quantity } from '../../../domain/shared/quantity.js';

/**
 * Representação primitiva do agregado, compartilhada pelos adapters de
 * persistência (Data Mapper). O domínio não conhece esse formato.
 */
export interface ProductSnapshot {
  id: string;
  name: string;
  quantity: number;
  priceCents: number;
  completed: boolean;
}

export interface CartInviteSnapshot {
  codeHash: string;
  expiresAt: Date;
}

export interface CartSnapshot {
  id: string;
  ownerId: string;
  memberIds: string[];
  invite: CartInviteSnapshot | null;
  name: string;
  shoppingDate: Date;
  status: CartStatus;
  products: ProductSnapshot[];
  /** Desnormalizados: permitem consultas de leitura sem reidratar o agregado. */
  totalCents: number;
  itemCount: number;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  version: number;
}

export function toSnapshot(cart: ShoppingCart, version: number): CartSnapshot {
  return {
    id: cart.id,
    ownerId: cart.ownerId,
    memberIds: [...cart.memberIds],
    invite: cart.invite ? { ...cart.invite } : null,
    name: cart.name,
    shoppingDate: cart.shoppingDate,
    status: cart.status,
    products: cart.products.map((p) => ({
      id: p.id,
      name: p.name,
      quantity: p.quantity.value,
      priceCents: p.price.cents,
      completed: p.completed,
    })),
    totalCents: cart.total.cents,
    itemCount: cart.itemCount,
    createdAt: cart.createdAt,
    updatedAt: cart.updatedAt,
    completedAt: cart.completedAt,
    version,
  };
}

export function fromSnapshot(snapshot: CartSnapshot): ShoppingCart {
  return ShoppingCart.restore({
    id: snapshot.id,
    ownerId: snapshot.ownerId,
    memberIds: snapshot.memberIds,
    invite: snapshot.invite,
    name: snapshot.name,
    shoppingDate: snapshot.shoppingDate,
    status: snapshot.status,
    products: snapshot.products.map((p) =>
      Product.restore({
        id: p.id,
        name: p.name,
        quantity: Quantity.of(p.quantity),
        price: Money.fromCents(p.priceCents),
        completed: p.completed,
      }),
    ),
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    completedAt: snapshot.completedAt,
    version: snapshot.version,
  });
}
