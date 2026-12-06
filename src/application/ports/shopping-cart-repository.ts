import type { CartStatus, ShoppingCart } from '../../domain/cart/shopping-cart.js';

export interface FindCartsFilter {
  status?: CartStatus | undefined;
  limit: number;
}

/**
 * Porta de SAÍDA (driven port) do lado de escrita. A aplicação define o contrato;
 * a infraestrutura (Firestore, memória...) o implementa — Dependency Inversion.
 *
 * Toda consulta recebe o ownerId: o isolamento entre usuários é garantido
 * pelo contrato, não pela boa vontade de quem chama.
 */
export interface ShoppingCartRepository {
  findById(ownerId: string, cartId: string): Promise<ShoppingCart | null>;
  findByOwner(ownerId: string, filter: FindCartsFilter): Promise<ShoppingCart[]>;
  /**
   * Persiste o agregado inteiro. Lança ConcurrencyConflictError se a versão
   * armazenada for diferente de cart.version (concorrência otimista).
   */
  save(cart: ShoppingCart): Promise<void>;
  delete(ownerId: string, cartId: string): Promise<void>;
}
