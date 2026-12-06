import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import type { CartDocument } from './cart-document.js';

/** Subcoleção por usuário: isolamento natural e consultas sem filtro de ownerId. */
export function cartsCollection(db: Firestore, ownerId: string): CollectionReference<CartDocument> {
  return db
    .collection('users')
    .doc(ownerId)
    .collection('carts') as CollectionReference<CartDocument>;
}
