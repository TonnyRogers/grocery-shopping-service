import { ConcurrencyConflictError } from '../../../../application/errors.js';
import type {
  FindCartsFilter,
  ShoppingCartRepository,
} from '../../../../application/ports/shopping-cart-repository.js';
import type {
  CompletedCartTotal,
  SpendingQuery,
} from '../../../../application/ports/spending-query.js';
import type { ShoppingCart } from '../../../../domain/cart/shopping-cart.js';
import { fromSnapshot, toSnapshot, type CartSnapshot } from '../cart-snapshot.js';

/**
 * Adapter em memória: mesmo contrato do Firestore (Liskov Substitution).
 * Usado em testes e para rodar a API sem banco. Guarda snapshots (cópias),
 * nunca referências, para se comportar como um banco de verdade.
 * Chave = cartId, como na coleção raiz `carts` do Firestore.
 */
export class InMemoryShoppingCartRepository implements ShoppingCartRepository, SpendingQuery {
  private readonly store = new Map<string, CartSnapshot>();

  async findById(userId: string, cartId: string): Promise<ShoppingCart | null> {
    const snapshot = this.store.get(cartId);
    return snapshot?.memberIds.includes(userId) ? restore(snapshot) : null;
  }

  async findByMember(userId: string, filter: FindCartsFilter): Promise<ShoppingCart[]> {
    return [...this.store.values()]
      .filter((s) => s.memberIds.includes(userId) && (!filter.status || s.status === filter.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, filter.limit)
      .map(restore);
  }

  async findByInviteCodeHash(codeHash: string): Promise<ShoppingCart | null> {
    const snapshot = [...this.store.values()].find((s) => s.invite?.codeHash === codeHash);
    return snapshot ? restore(snapshot) : null;
  }

  async save(cart: ShoppingCart): Promise<void> {
    const stored = this.store.get(cart.id);
    const expectedVersion = stored?.version ?? 0;
    if (cart.version !== expectedVersion) {
      throw new ConcurrencyConflictError();
    }
    this.store.set(cart.id, toSnapshot(cart, cart.version + 1));
  }

  async delete(ownerId: string, cartId: string): Promise<void> {
    if (this.store.get(cartId)?.ownerId === ownerId) {
      this.store.delete(cartId);
    }
  }

  async findCompletedCartTotals(userId: string, from: Date, to: Date): Promise<CompletedCartTotal[]> {
    return [...this.store.values()]
      .filter(
        (s) =>
          s.memberIds.includes(userId) && s.completedAt && s.completedAt >= from && s.completedAt <= to,
      )
      .map((s) => ({ completedAt: s.completedAt as Date, totalCents: s.totalCents }));
  }
}

function restore(snapshot: CartSnapshot): ShoppingCart {
  return fromSnapshot(structuredClone(snapshot));
}
