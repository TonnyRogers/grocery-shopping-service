import type { CartStatus, ShoppingCart } from '../../domain/cart/shopping-cart.js';

export interface FindCartsFilter {
  status?: CartStatus | undefined;
  limit: number;
}

/**
 * Porta de SAÍDA (driven port) do lado de escrita. A aplicação define o contrato;
 * a infraestrutura (Firestore, memória...) o implementa — Dependency Inversion.
 *
 * Toda consulta recebe o id de quem pede: o isolamento entre usuários é
 * garantido pelo contrato, não pela boa vontade de quem chama. Com o
 * compartilhamento, o critério deixou de ser "é o dono" e passou a ser
 * "é MEMBRO do carrinho" (dono ou parceiro convidado).
 */
export interface ShoppingCartRepository {
  /** Devolve null se o carrinho não existe OU se userId não é membro dele. */
  findById(userId: string, cartId: string): Promise<ShoppingCart | null>;
  /** Carrinhos próprios e compartilhados com userId, do mais novo para o mais antigo. */
  findByMember(userId: string, filter: FindCartsFilter): Promise<ShoppingCart[]>;
  /**
   * Única busca sem id de usuário, e de propósito: o código do convite É a
   * credencial (capability). Quem aceita o convite ainda não é membro.
   * A validade (expiração, uso único) é checada pelo agregado.
   */
  findByInviteCodeHash(codeHash: string): Promise<ShoppingCart | null>;
  /**
   * Persiste o agregado inteiro. Lança ConcurrencyConflictError se a versão
   * armazenada for diferente de cart.version (concorrência otimista).
   */
  save(cart: ShoppingCart): Promise<void>;
  /** Remove o carrinho somente se ownerId for o DONO (defesa em profundidade). */
  delete(ownerId: string, cartId: string): Promise<void>;
}
