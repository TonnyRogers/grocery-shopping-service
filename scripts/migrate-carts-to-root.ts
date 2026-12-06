/**
 * Migração ÚNICA do modelo de dados para o compartilhamento de carrinhos:
 *
 *   users/{ownerId}/carts/{cartId}   ->   carts/{cartId}  (+ memberIds: [ownerId])
 *
 * Uso (ADC ou emulador; nunca chave de service account em arquivo):
 *   FIREBASE_PROJECT_ID=<projeto> npm run migrate:carts                         # dry-run: só conta
 *   FIREBASE_PROJECT_ID=<projeto> npm run migrate:carts -- --apply              # copia
 *   FIREBASE_PROJECT_ID=<projeto> npm run migrate:carts -- --apply --delete-legacy
 *
 * Propriedades:
 *  - idempotente: carrinho que já existe em carts/{id} não é sobrescrito;
 *  - cópia e exclusão são etapas separadas: rode --apply, valide a API em
 *    produção e só depois rode com --delete-legacy (ação destrutiva: faça
 *    backup/export antes e registre a execução em chamado com aprovação);
 *  - não loga ids de usuário (dado pessoal pseudonimizado), só contagens.
 *
 * Premissa: volume pequeno (projeto de estudo); lê todos os documentos de uma
 * vez. Para volumes grandes, paginar com startAfter/limit.
 */
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { createFirebaseApp, createFirestore } from '../src/main/firebase.js';

interface Counters {
  found: number;
  copied: number;
  alreadyMigrated: number;
  legacyDeleted: number;
  skippedInconsistent: number;
}

async function migrate(db: Firestore, apply: boolean, deleteLegacy: boolean): Promise<Counters> {
  const counters: Counters = {
    found: 0,
    copied: 0,
    alreadyMigrated: 0,
    legacyDeleted: 0,
    skippedInconsistent: 0,
  };

  // collectionGroup('carts') também traz a coleção raiz nova: filtramos só
  // os documentos cujo caminho é users/{ownerId}/carts/{cartId}.
  const all = await db.collectionGroup('carts').get();
  const legacyDocs = all.docs.filter((doc) => doc.ref.parent.parent?.parent.id === 'users');
  counters.found = legacyDocs.length;

  for (const legacy of legacyDocs) {
    const pathOwnerId = legacy.ref.parent.parent!.id;
    const data = legacy.data();
    if (data.ownerId !== pathOwnerId) {
      // Nunca "adivinhe" o dono: documento inconsistente fica para análise manual.
      counters.skippedInconsistent += 1;
      console.warn(`Inconsistent owner, skipped: cart ${legacy.id}`);
      continue;
    }

    const target = db.collection('carts').doc(legacy.id);
    if (!apply) {
      const exists = (await target.get()).exists;
      if (exists) counters.alreadyMigrated += 1;
      continue;
    }

    const outcome = await db.runTransaction(async (tx) => {
      const current = await tx.get(target);
      if (current.exists) {
        if (current.get('ownerId') !== pathOwnerId) return 'conflict' as const;
        if (deleteLegacy) tx.delete(legacy.ref);
        return 'already' as const;
      }
      tx.set(target, toRootDocument(data, pathOwnerId));
      if (deleteLegacy) tx.delete(legacy.ref);
      return 'copied' as const;
    });

    if (outcome === 'conflict') {
      counters.skippedInconsistent += 1;
      console.warn(`Cart id already used by another owner, skipped: cart ${legacy.id}`);
      continue;
    }
    if (outcome === 'copied') counters.copied += 1;
    if (outcome === 'already') counters.alreadyMigrated += 1;
    if (deleteLegacy) counters.legacyDeleted += 1;
  }
  return counters;
}

/** Mesmo documento, acrescido dos campos de compartilhamento. */
function toRootDocument(data: DocumentData, ownerId: string): DocumentData {
  return {
    ...data,
    memberIds: Array.isArray(data.memberIds) ? data.memberIds : [ownerId],
    inviteCodeHash: null,
    inviteExpiresAt: null,
    migratedAt: FieldValue.serverTimestamp(),
  };
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const deleteLegacy = args.has('--delete-legacy');
  const projectId = process.env.FIREBASE_PROJECT_ID;

  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required');
  if (deleteLegacy && !apply) throw new Error('--delete-legacy requires --apply');

  const db = createFirestore(createFirebaseApp(projectId));
  const target = process.env.FIRESTORE_EMULATOR_HOST ? 'emulator' : 'REAL project';
  console.info(`Migrating carts on ${target} "${projectId}" (apply=${apply}, deleteLegacy=${deleteLegacy})`);

  try {
    const counters = await migrate(db, apply, deleteLegacy);
    console.table(counters);
    if (!apply) console.info('Dry-run only. Re-run with --apply to copy the documents.');
  } finally {
    await db.terminate();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
