import { Timestamp } from 'firebase-admin/firestore';
import type { CartStatus } from '../../../../domain/cart/shopping-cart.js';
import type { CartSnapshot, ProductSnapshot } from '../cart-snapshot.js';

/**
 * Formato do documento em carts/{cartId} (coleção de nível raiz).
 * Produtos ficam EMBUTIDOS: o agregado é lido e gravado atomicamente
 * num único documento (1 leitura por operação, sem joins).
 *
 * Compartilhamento: `memberIds` é o campo de ACESSO (consultado com
 * array-contains). O convite fica "achatado" em dois campos para que
 * `inviteCodeHash` seja consultável por igualdade (índice automático).
 */
export interface CartDocument {
  ownerId: string;
  /** Opcional só na LEITURA: documentos gravados antes do compartilhamento não têm. */
  memberIds?: string[];
  inviteCodeHash?: string | null;
  inviteExpiresAt?: Timestamp | null;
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
    memberIds: snapshot.memberIds,
    inviteCodeHash: snapshot.invite?.codeHash ?? null,
    inviteExpiresAt: snapshot.invite ? Timestamp.fromDate(snapshot.invite.expiresAt) : null,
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
    // Default para documentos antigos: o único membro é o dono.
    memberIds: doc.memberIds ?? [doc.ownerId],
    invite:
      doc.inviteCodeHash && doc.inviteExpiresAt
        ? { codeHash: doc.inviteCodeHash, expiresAt: doc.inviteExpiresAt.toDate() }
        : null,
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
