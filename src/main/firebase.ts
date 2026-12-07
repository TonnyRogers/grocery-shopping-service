import { cert, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { ServiceAccountCredential } from './config.js';

/**
 * Credenciais, em ordem de preferência:
 *  1. Application Default Credentials (ADC) — sem chave: service account anexada
 *     ao serviço (Cloud Run/GKE), `gcloud auth application-default login` ou emulador;
 *  2. service account explícita (FIREBASE_SERVICE_ACCOUNT_BASE64) — para hosts
 *     fora do GCP (ex.: Railway), onde não existe ADC. Use uma service account
 *     dedicada, só com o papel "Cloud Datastore User", e rotacione a chave.
 */
export function createFirebaseApp(
  projectId: string,
  serviceAccount?: ServiceAccountCredential,
): App {
  return initializeApp({
    projectId,
    ...(serviceAccount ? { credential: cert(serviceAccount) } : {}),
  });
}

export function createFirestore(app: App): Firestore {
  const db = getFirestore(app);
  db.settings({ ignoreUndefinedProperties: true });
  return db;
}

/**
 * Leitura mínima para provar que credencial e rede funcionam. Executada no boot:
 * melhor falhar ao subir, com mensagem clara, do que na primeira requisição.
 */
export async function checkFirestoreAccess(db: Firestore, timeoutMs = 10_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Firestore did not respond in ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    await Promise.race([db.collection('_health').limit(1).get(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
