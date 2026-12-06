import { BusinessRuleViolationError, ForbiddenError, NotFoundError } from '../shared/errors.js';
import { requireText } from '../shared/guards.js';
import { Money } from '../shared/money.js';
import type { Product, ProductChanges } from './product.js';

export const CART_STATUSES = ['active', 'completed'] as const;
export type CartStatus = (typeof CART_STATUSES)[number];

export type CartRole = 'owner' | 'member';

/**
 * Convite pendente para entrar no carrinho. Guardamos só o HASH do código:
 * quem lê o banco (backup, log, console) não consegue usar o convite.
 */
export interface CartInvite {
  codeHash: string;
  expiresAt: Date;
}

export interface ShoppingCartProps {
  id: string;
  /** Quem criou o carrinho. Só o dono convida, remove o parceiro e exclui. */
  ownerId: string;
  /** Todos que acessam o carrinho, incluindo o dono (sempre o primeiro). */
  memberIds: string[];
  invite: CartInvite | null;
  name: string;
  /** Dia planejado para a compra (data civil, meia-noite UTC). */
  shoppingDate: Date;
  status: CartStatus;
  products: Product[];
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  /** Versão para controle de concorrência otimista (gerida pelo repositório). */
  version: number;
}

export interface CartDetailsChanges {
  name?: string | undefined;
  shoppingDate?: Date | undefined;
}

const NAME_MAX_LENGTH = 80;

/**
 * Raiz do agregado (DDD). Toda mudança passa por aqui, então as regras
 * de negócio ficam num único lugar e o agregado nunca fica inválido.
 *
 * Regras:
 *  - carrinho finalizado é somente leitura;
 *  - carrinho vazio não pode ser finalizado;
 *  - no máximo MAX_PRODUCTS produtos (o agregado é salvo como um único
 *    documento no Firestore, limitado a 1 MiB).
 *  - total e itemCount são DERIVADOS, nunca informados pelo cliente;
 *  - no máximo MAX_MEMBERS pessoas (dono + parceiro) compartilham o carrinho;
 *  - só o dono convida, remove o parceiro e exclui o carrinho. Qualquer membro
 *    vê, edita, marca itens e finaliza (o objetivo é o casal comprar junto).
 */
export class ShoppingCart {
  static readonly MAX_PRODUCTS = 200;
  /** O caso de uso é o casal: dono + 1 parceiro. */
  static readonly MAX_MEMBERS = 2;
  /** Convite curto: o link circula por mensageiros, então expira rápido. */
  static readonly INVITE_TTL_MS = 48 * 60 * 60 * 1000;

  private constructor(private readonly props: ShoppingCartProps) {}

  static create(input: {
    id: string;
    ownerId: string;
    name: string;
    shoppingDate: Date;
    now: Date;
  }): ShoppingCart {
    return new ShoppingCart({
      id: input.id,
      ownerId: input.ownerId,
      memberIds: [input.ownerId],
      invite: null,
      name: requireText(input.name, 'Cart name', NAME_MAX_LENGTH),
      shoppingDate: input.shoppingDate,
      status: 'active',
      products: [],
      createdAt: input.now,
      updatedAt: input.now,
      completedAt: null,
      version: 0,
    });
  }

  static restore(props: ShoppingCartProps): ShoppingCart {
    return new ShoppingCart({
      ...props,
      memberIds: [...props.memberIds],
      invite: props.invite ? { ...props.invite } : null,
      products: [...props.products],
    });
  }

  get id(): string {
    return this.props.id;
  }

  get ownerId(): string {
    return this.props.ownerId;
  }

  get memberIds(): readonly string[] {
    return this.props.memberIds;
  }

  get invite(): CartInvite | null {
    return this.props.invite;
  }

  /** Compartilhado = há alguém além do dono. */
  get isShared(): boolean {
    return this.props.memberIds.length > 1;
  }

  isMember(userId: string): boolean {
    return this.props.memberIds.includes(userId);
  }

  roleOf(userId: string): CartRole {
    return userId === this.props.ownerId ? 'owner' : 'member';
  }

  get name(): string {
    return this.props.name;
  }

  get shoppingDate(): Date {
    return this.props.shoppingDate;
  }

  get status(): CartStatus {
    return this.props.status;
  }

  get products(): readonly Product[] {
    return this.props.products;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  get completedAt(): Date | null {
    return this.props.completedAt;
  }

  get version(): number {
    return this.props.version;
  }

  get itemCount(): number {
    return this.props.products.length;
  }

  get total(): Money {
    return this.props.products.reduce((sum, product) => sum.add(product.subtotal), Money.zero());
  }

  updateDetails(changes: CartDetailsChanges, now: Date): void {
    this.ensureActive();
    if (changes.name !== undefined) {
      this.props.name = requireText(changes.name, 'Cart name', NAME_MAX_LENGTH);
    }
    if (changes.shoppingDate !== undefined) {
      this.props.shoppingDate = changes.shoppingDate;
    }
    this.touch(now);
  }

  addProduct(product: Product, now: Date): void {
    this.ensureActive();
    if (this.props.products.length >= ShoppingCart.MAX_PRODUCTS) {
      throw new BusinessRuleViolationError(
        `A cart cannot have more than ${ShoppingCart.MAX_PRODUCTS} products`,
      );
    }
    this.props.products.push(product);
    this.touch(now);
  }

  updateProduct(productId: string, changes: ProductChanges, now: Date): Product {
    this.ensureActive();
    const product = this.findProduct(productId);
    product.applyChanges(changes);
    this.touch(now);
    return product;
  }

  removeProduct(productId: string, now: Date): void {
    this.ensureActive();
    const product = this.findProduct(productId);
    this.props.products = this.props.products.filter((p) => p !== product);
    this.touch(now);
  }

  complete(now: Date): void {
    this.ensureActive();
    if (this.props.products.length === 0) {
      throw new BusinessRuleViolationError('An empty cart cannot be completed');
    }
    this.props.status = 'completed';
    this.props.completedAt = now;
    this.touch(now);
  }

  /**
   * Gera (ou substitui) o convite. O código em si é criado fora do domínio
   * (porta de criptografia); aqui só entra o hash. Um convite novo invalida
   * o anterior, o que também serve para "revogar" um link vazado.
   */
  createInvite(actorId: string, codeHash: string, now: Date): CartInvite {
    this.ensureActive();
    this.ensureOwner(actorId, 'Only the cart owner can share it');
    this.ensureHasRoomForMember();
    const invite = {
      codeHash,
      expiresAt: new Date(now.getTime() + ShoppingCart.INVITE_TTL_MS),
    };
    this.props.invite = invite;
    this.touch(now);
    return { ...invite };
  }

  /**
   * Entra no carrinho com o código do convite. Convite inválido ou expirado
   * vira NotFound: não confirmamos a quem chuta códigos que algo existe.
   * O convite é de USO ÚNICO.
   */
  acceptInvite(userId: string, codeHash: string, now: Date): void {
    const invite = this.props.invite;
    if (!invite || invite.codeHash !== codeHash || invite.expiresAt.getTime() <= now.getTime()) {
      throw new NotFoundError('Invite not found or expired');
    }
    this.ensureActive();
    if (this.isMember(userId)) {
      throw new BusinessRuleViolationError('You are already a member of this cart');
    }
    this.ensureHasRoomForMember();
    this.props.memberIds.push(userId);
    this.props.invite = null;
    this.touch(now);
  }

  /**
   * O dono remove o parceiro, ou o parceiro sai por conta própria.
   * Funciona também em carrinho finalizado: a lista de membros não é conteúdo
   * da compra, e o parceiro precisa poder tirar um carrinho antigo da sua lista.
   */
  removeMember(actorId: string, memberId: string, now: Date): void {
    if (memberId === this.props.ownerId) {
      throw new BusinessRuleViolationError('The owner cannot leave the cart; delete it instead');
    }
    if (actorId !== this.props.ownerId && actorId !== memberId) {
      throw new ForbiddenError('Only the owner can remove other members');
    }
    if (!this.isMember(memberId)) {
      throw new NotFoundError(`Member ${memberId} not found in cart ${this.props.id}`);
    }
    this.props.memberIds = this.props.memberIds.filter((id) => id !== memberId);
    this.touch(now);
  }

  /** Excluir apaga o carrinho para os dois: só o dono decide. */
  ensureCanBeDeletedBy(actorId: string): void {
    this.ensureOwner(actorId, 'Only the cart owner can delete it; leave the cart instead');
  }

  private ensureOwner(actorId: string, message: string): void {
    if (actorId !== this.props.ownerId) {
      throw new ForbiddenError(message);
    }
  }

  private ensureHasRoomForMember(): void {
    if (this.props.memberIds.length >= ShoppingCart.MAX_MEMBERS) {
      throw new BusinessRuleViolationError(
        `A cart can be shared by at most ${ShoppingCart.MAX_MEMBERS} people`,
      );
    }
  }

  private findProduct(productId: string): Product {
    const product = this.props.products.find((p) => p.id === productId);
    if (!product) {
      throw new NotFoundError(`Product ${productId} not found in cart ${this.props.id}`);
    }
    return product;
  }

  private ensureActive(): void {
    if (this.props.status === 'completed') {
      throw new BusinessRuleViolationError('A completed cart cannot be modified');
    }
  }

  private touch(now: Date): void {
    this.props.updatedAt = now;
  }
}
