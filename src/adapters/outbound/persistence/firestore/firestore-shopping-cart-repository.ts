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

  async findById(ownerId: string, cartId: string): Promise<ShoppingCart | null> {
    const doc = await cartsCollection(this.db, ownerId).doc(cartId).get();
    const data = doc.data();
    return data ? fromSnapshot(fromDocument(doc.id, data)) : null;
  }

  async findByOwner(ownerId: string, filter: FindCartsFilter): Promise<ShoppingCart[]> {
    let query = cartsCollection(this.db, ownerId).orderBy('createdAt', 'desc');
    if (filter.status) {
      // Igualdade + ordenação em campos diferentes exige o índice composto
      // declarado em firestore.indexes.json.
      query = query.where('status', '==', filter.status);
    }
    const result = await query.limit(filter.limit).get();
    return result.docs.map((doc) => fromSnapshot(fromDocument(doc.id, doc.data())));
  }

  /**
   * Concorrência otimista: dentro de uma transação, confere se a versão
   * armazenada é a mesma que foi lida. Evita "lost update" quando dois
   * dispositivos editam o mesmo carrinho ao mesmo tempo.
   */
  async save(cart: ShoppingCart): Promise<void> {
    const ref = cartsCollection(this.db, cart.ownerId).doc(cart.id);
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
    await cartsCollection(this.db, ownerId).doc(cartId).delete();
  }
}
