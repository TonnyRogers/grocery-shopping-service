import type { CollectionReference, Firestore } from 'firebase-admin/firestore';
import type { CartDocument } from './cart-document.js';

/**
 * Coleção de nível RAIZ: carts/{cartId}.
 *
 * Antes era users/{ownerId}/carts/{cartId}. A hierarquia por dono dava
 * isolamento "de graça", mas deixou de casar com o padrão de acesso: um
 * carrinho compartilhado pertence a DUAS pessoas. Em NoSQL modelamos pelo
 * acesso, então o carrinho sobe para a raiz e o acesso passa a ser o campo
 * `memberIds` (consulta array-contains). O isolamento continua garantido:
 * toda leitura do repositório filtra/confere `memberIds`.
 *
 * Migração dos documentos antigos: scripts/migrate-carts-to-root.ts.
 */
export function cartsCollection(db: Firestore): CollectionReference<CartDocument> {
  return db.collection('carts') as CollectionReference<CartDocument>;
}

/** Caminho antigo, usado apenas pelo script de migração. */
export const LEGACY_CARTS_PATH = 'users/{ownerId}/carts/{cartId}';
