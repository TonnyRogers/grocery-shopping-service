import { getAuth } from 'firebase-admin/auth';
import type { App } from 'firebase-admin/app';
import { DevTokenVerifier } from '../adapters/inbound/http/auth/dev-token-verifier.js';
import { FirebaseTokenVerifier } from '../adapters/inbound/http/auth/firebase-token-verifier.js';
import type { TokenVerifier } from '../adapters/inbound/http/auth/token-verifier.js';
import type { ReadinessProbe } from '../adapters/inbound/http/routes/health-routes.js';
import type { HttpServerDependencies } from '../adapters/inbound/http/server.js';
import { FirestoreShoppingCartRepository } from '../adapters/outbound/persistence/firestore/firestore-shopping-cart-repository.js';
import { FirestoreSpendingQuery } from '../adapters/outbound/persistence/firestore/firestore-spending-query.js';
import { InMemoryShoppingCartRepository } from '../adapters/outbound/persistence/in-memory/in-memory-shopping-cart-repository.js';
import { CryptoInviteCodes } from '../adapters/outbound/system/crypto-invite-codes.js';
import { SystemClock } from '../adapters/outbound/system/system-clock.js';
import { UuidGenerator } from '../adapters/outbound/system/uuid-generator.js';
import type { ShoppingCartRepository } from '../application/ports/shopping-cart-repository.js';
import type { SpendingQuery } from '../application/ports/spending-query.js';
import { AcceptCartInviteUseCase } from '../application/use-cases/accept-cart-invite.js';
import { AddProductUseCase } from '../application/use-cases/add-product.js';
import { CompleteCartUseCase } from '../application/use-cases/complete-cart.js';
import { CreateCartInviteUseCase } from '../application/use-cases/create-cart-invite.js';
import { CreateCartUseCase } from '../application/use-cases/create-cart.js';
import { DeleteCartUseCase } from '../application/use-cases/delete-cart.js';
import { GetCartUseCase } from '../application/use-cases/get-cart.js';
import { GetSpendingInsightsUseCase } from '../application/use-cases/get-spending-insights.js';
import { ListCartsUseCase } from '../application/use-cases/list-carts.js';
import { RemoveCartMemberUseCase } from '../application/use-cases/remove-cart-member.js';
import { RemoveProductUseCase } from '../application/use-cases/remove-product.js';
import { UpdateCartUseCase } from '../application/use-cases/update-cart.js';
import { UpdateProductUseCase } from '../application/use-cases/update-product.js';
import type { AppConfig } from './config.js';
import { checkFirestoreAccess, createFirebaseApp, createFirestore } from './firebase.js';

interface Persistence {
  carts: ShoppingCartRepository;
  spending: SpendingQuery;
  readinessProbe: ReadinessProbe;
  checkAccess: () => Promise<void>;
  dispose: () => Promise<void>;
}

export interface Container {
  http: HttpServerDependencies;
  /** Falha se uma dependência externa (Firestore) estiver inacessível. Rodar no boot. */
  checkDependencies: () => Promise<void>;
  dispose: () => Promise<void>;
}

/**
 * Composition Root: o ÚNICO lugar que conhece implementações concretas.
 * Trocar Firestore por outro banco = escrever um adapter e mudar só este arquivo
 * (Open/Closed no nível da arquitetura). Injeção de dependência manual, sem
 * container/IoC framework — explícita e fácil de estudar.
 */
export function createContainer(config: AppConfig): Container {
  const needsFirebase =
    config.persistenceDriver === 'firestore' || config.authProvider === 'firebase';
  const firebaseApp =
    needsFirebase && config.firebaseProjectId
      ? createFirebaseApp(config.firebaseProjectId, config.firebaseServiceAccount)
      : null;

  const persistence = createPersistence(config, firebaseApp);
  const tokenVerifier = createTokenVerifier(config, firebaseApp);
  const clock = new SystemClock();
  const ids = new UuidGenerator();
  const inviteCodes = new CryptoInviteCodes();
  const { carts, spending } = persistence;

  return {
    http: {
      options: {
        logLevel: config.logLevel,
        prettyLogs: config.env === 'development',
        corsOrigins: config.corsOrigins,
        rateLimitMax: config.rateLimitMax,
        trustProxy: config.trustProxy,
      },
      tokenVerifier,
      readinessProbe: persistence.readinessProbe,
      useCases: {
        createCart: new CreateCartUseCase(carts, ids, clock),
        listCarts: new ListCartsUseCase(carts),
        getCart: new GetCartUseCase(carts),
        updateCart: new UpdateCartUseCase(carts, clock),
        completeCart: new CompleteCartUseCase(carts, clock),
        deleteCart: new DeleteCartUseCase(carts),
        addProduct: new AddProductUseCase(carts, ids, clock),
        updateProduct: new UpdateProductUseCase(carts, clock),
        removeProduct: new RemoveProductUseCase(carts, clock),
        createCartInvite: new CreateCartInviteUseCase(carts, inviteCodes, clock),
        acceptCartInvite: new AcceptCartInviteUseCase(carts, inviteCodes, clock),
        removeCartMember: new RemoveCartMemberUseCase(carts, clock),
        getSpendingInsights: new GetSpendingInsightsUseCase(spending, clock),
      },
    },
    checkDependencies: persistence.checkAccess,
    dispose: persistence.dispose,
  };
}

function createPersistence(config: AppConfig, firebaseApp: App | null): Persistence {
  if (config.persistenceDriver === 'memory') {
    const repository = new InMemoryShoppingCartRepository();
    return {
      carts: repository,
      spending: repository,
      readinessProbe: async () => true,
      checkAccess: async () => {},
      dispose: async () => {},
    };
  }

  if (!firebaseApp) throw new Error('Firebase app is required for Firestore persistence');
  const db = createFirestore(firebaseApp);
  return {
    carts: new FirestoreShoppingCartRepository(db),
    spending: new FirestoreSpendingQuery(db),
    readinessProbe: async () => {
      await checkFirestoreAccess(db, 3_000);
      return true;
    },
    checkAccess: () => checkFirestoreAccess(db),
    dispose: () => db.terminate(),
  };
}

function createTokenVerifier(config: AppConfig, firebaseApp: App | null): TokenVerifier {
  if (config.authProvider === 'dev') return new DevTokenVerifier();
  if (!firebaseApp) throw new Error('Firebase app is required for Firebase Auth');
  return new FirebaseTokenVerifier(getAuth(firebaseApp));
}
