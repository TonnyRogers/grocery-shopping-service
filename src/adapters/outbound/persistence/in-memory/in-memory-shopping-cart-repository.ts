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
 */
export class InMemoryShoppingCartRepository implements ShoppingCartRepository, SpendingQuery {
  private readonly store = new Map<string, CartSnapshot>();

  async findById(ownerId: string, cartId: string): Promise<ShoppingCart | null> {
    const snapshot = this.store.get(key(ownerId, cartId));
    return snapshot ? fromSnapshot(structuredClone(snapshot)) : null;
  }

  async findByOwner(ownerId: string, filter: FindCartsFilter): Promise<ShoppingCart[]> {
    return [...this.store.values()]
      .filter((s) => s.ownerId === ownerId && (!filter.status || s.status === filter.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, filter.limit)
      .map((s) => fromSnapshot(structuredClone(s)));
  }

  async save(cart: ShoppingCart): Promise<void> {
    const id = key(cart.ownerId, cart.id);
    const stored = this.store.get(id);
    const expectedVersion = stored?.version ?? 0;
    if (cart.version !== expectedVersion) {
      throw new ConcurrencyConflictError();
    }
    this.store.set(id, toSnapshot(cart, cart.version + 1));
  }

  async delete(ownerId: string, cartId: string): Promise<void> {
    this.store.delete(key(ownerId, cartId));
  }

  async findCompletedCartTotals(ownerId: string, from: Date, to: Date): Promise<CompletedCartTotal[]> {
    return [...this.store.values()]
      .filter(
        (s) => s.ownerId === ownerId && s.completedAt && s.completedAt >= from && s.completedAt <= to,
      )
      .map((s) => ({ completedAt: s.completedAt as Date, totalCents: s.totalCents }));
  }
}

function key(ownerId: string, cartId: string): string {
  return `${ownerId}/${cartId}`;
}
