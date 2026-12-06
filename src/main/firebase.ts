import { initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

/**
 * Credenciais via Application Default Credentials (ADC):
 *  - produção (Cloud Run/GKE): service account anexada ao serviço — sem chave em arquivo;
 *  - local: emulador (FIRESTORE_EMULATOR_HOST) ou `gcloud auth application-default login`.
 */
export function createFirebaseApp(projectId: string): App {
  return initializeApp({ projectId });
}

export function createFirestore(app: App): Firestore {
  const db = getFirestore(app);
  db.settings({ ignoreUndefinedProperties: true });
  return db;
}
