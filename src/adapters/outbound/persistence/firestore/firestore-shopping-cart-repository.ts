import type { Firestore } from 'firebase-admin/firestore';
import { ConcurrencyConflictError } from '../../../../application/errors.js';
import type {
  FindCartsFilter,
  ShoppingCartRepository,
} from '../../../../application/ports/shopping-cart-repository.js';
import type { ShoppingCart } from '../../../../domain/cart/shopping-cart.js';
import { fromSnapshot, toSnapshot } from '../cart-snapshot.js';
import { fromDocument, toDocument } from './cart-document.js';
import { cartsCollection } from './collections.js';

export class FirestoreShoppingCartRepository implements ShoppingCartRepository {
  constructor(private readonly db: Firestore) {}

  async findById(userId: string, cartId: string): Promise<ShoppingCart | null> {
    const doc = await cartsCollection(this.db).doc(cartId).get();
    const data = doc.data();
    if (!data) return null;
    const snapshot = fromDocument(doc.id, data);
    // Isolamento: quem não é membro recebe "não existe" (vira 404 na API).
    return snapshot.memberIds.includes(userId) ? fromSnapshot(snapshot) : null;
  }

  async findByMember(userId: string, filter: FindCartsFilter): Promise<ShoppingCart[]> {
    // array-contains em memberIds traz próprios E compartilhados numa só consulta.
    // array-contains + orderBy (e + status) em campos diferentes exigem os
    // índices compostos declarados em firestore.indexes.json.
    let query = cartsCollection(this.db)
      .where('memberIds', 'array-contains', userId)
      .orderBy('createdAt', 'desc');
    if (filter.status) {
      query = query.where('status', '==', filter.status);
    }
    const result = await query.limit(filter.limit).get();
    return result.docs.map((doc) => fromSnapshot(fromDocument(doc.id, doc.data())));
  }

  async findByInviteCodeHash(codeHash: string): Promise<ShoppingCart | null> {
    // Igualdade num único campo: usa o índice automático, sem índice composto.
    const result = await cartsCollection(this.db)
      .where('inviteCodeHash', '==', codeHash)
      .limit(1)
      .get();
    const doc = result.docs[0];
    return doc ? fromSnapshot(fromDocument(doc.id, doc.data())) : null;
  }

  /**
   * Concorrência otimista: dentro de uma transação, confere se a versão
   * armazenada é a mesma que foi lida. Evita "lost update" quando dois
   * dispositivos (ou as duas pessoas do casal) editam ao mesmo tempo.
   */
  async save(cart: ShoppingCart): Promise<void> {
    const ref = cartsCollection(this.db).doc(cart.id);
    await this.db.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      const storedVersion = current.data()?.version ?? 0;
      if (storedVersion !== cart.version) {
        throw new ConcurrencyConflictError();
      }
      tx.set(ref, toDocument(toSnapshot(cart, cart.version + 1)));
    });
  }

  async delete(ownerId: string, cartId: string): Promise<void> {
    const ref = cartsCollection(this.db).doc(cartId);
    await this.db.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      // Defesa em profundidade: o caso de uso já checou, mas o adapter não
      // apaga carrinho de outro dono mesmo se chamado errado.
      if (current.data()?.ownerId === ownerId) {
        tx.delete(ref);
      }
    });
  }
}
