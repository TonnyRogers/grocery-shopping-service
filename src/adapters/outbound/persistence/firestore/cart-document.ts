import { Timestamp } from 'firebase-admin/firestore';
import type { CartStatus } from '../../../../domain/cart/shopping-cart.js';
import type { CartSnapshot, ProductSnapshot } from '../cart-snapshot.js';

/**
 * Formato do documento em users/{ownerId}/carts/{cartId}.
 * Produtos ficam EMBUTIDOS: o agregado é lido e gravado atomicamente
 * num único documento (1 leitura por operação, sem joins).
 */
export interface CartDocument {
  ownerId: string;
  name: string;
  shoppingDate: Timestamp;
  status: CartStatus;
  products: ProductSnapshot[];
  totalCents: number;
  itemCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  completedAt: Timestamp | null;
  version: number;
}

export function toDocument(snapshot: CartSnapshot): CartDocument {
  return {
    ownerId: snapshot.ownerId,
    name: snapshot.name,
    shoppingDate: Timestamp.fromDate(snapshot.shoppingDate),
    status: snapshot.status,
    products: snapshot.products,
    totalCents: snapshot.totalCents,
    itemCount: snapshot.itemCount,
    createdAt: Timestamp.fromDate(snapshot.createdAt),
    updatedAt: Timestamp.fromDate(snapshot.updatedAt),
    completedAt: snapshot.completedAt ? Timestamp.fromDate(snapshot.completedAt) : null,
    version: snapshot.version,
  };
}

export function fromDocument(id: string, doc: CartDocument): CartSnapshot {
  return {
    id,
    ownerId: doc.ownerId,
    name: doc.name,
    shoppingDate: doc.shoppingDate.toDate(),
    status: doc.status,
    products: doc.products,
    totalCents: doc.totalCents,
    itemCount: doc.itemCount,
    createdAt: doc.createdAt.toDate(),
    updatedAt: doc.updatedAt.toDate(),
    completedAt: doc.completedAt?.toDate() ?? null,
    version: doc.version,
  };
}
