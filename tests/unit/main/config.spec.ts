import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/main/config.js';

// Chave descartável gerada só para o teste — não pertence a nenhuma conta real.
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const toBase64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');

// Dados fictícios
const serviceAccount = {
  type: 'service_account',
  project_id: 'projeto-ficticio',
  client_email: 'grocery-api@projeto-ficticio.iam.gserviceaccount.com',
  private_key: privateKeyPem,
};

const baseEnv = {
  NODE_ENV: 'production',
  AUTH_PROVIDER: 'firebase',
  PERSISTENCE_DRIVER: 'firestore',
  FIREBASE_PROJECT_ID: 'projeto-ficticio',
};

describe('loadConfig: FIREBASE_SERVICE_ACCOUNT_BASE64', () => {
  it('is optional (falls back to Application Default Credentials)', () => {
    expect(loadConfig(baseEnv).firebaseServiceAccount).toBeUndefined();
  });

  it('decodes a base64 service account key', () => {
    const config = loadConfig({ ...baseEnv, FIREBASE_SERVICE_ACCOUNT_BASE64: toBase64(serviceAccount) });
    expect(config.firebaseServiceAccount).toEqual({
      projectId: 'projeto-ficticio',
      clientEmail: serviceAccount.client_email,
      privateKey: privateKeyPem,
    });
  });

  it('rejects a value that is not base64 JSON, without echoing it', () => {
    const secretLooking = 'nao-e-base64-json';
    const load = () => loadConfig({ ...baseEnv, FIREBASE_SERVICE_ACCOUNT_BASE64: secretLooking });
    expect(load).toThrow('FIREBASE_SERVICE_ACCOUNT_BASE64: is not valid base64-encoded JSON');
    expect(load).not.toThrow(secretLooking);
  });

  it('rejects JSON that is not a service account key, without echoing the key', () => {
    const notAServiceAccount = { ...serviceAccount, type: 'authorized_user' };
    const load = () =>
      loadConfig({ ...baseEnv, FIREBASE_SERVICE_ACCOUNT_BASE64: toBase64(notAServiceAccount) });
    expect(load).toThrow('must be a service account key JSON');
  });

  it('never includes the private key in validation errors', () => {
    const wrongProject = toBase64({ ...serviceAccount, project_id: 'outro-projeto' });
    try {
      loadConfig({ ...baseEnv, FIREBASE_SERVICE_ACCOUNT_BASE64: wrongProject });
      expect.unreachable();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('belongs to project "outro-projeto"');
      expect(message).not.toContain('PRIVATE KEY');
      expect(message).not.toContain(wrongProject);
    }
  });
});
