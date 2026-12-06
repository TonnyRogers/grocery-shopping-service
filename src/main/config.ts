import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3333),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    PERSISTENCE_DRIVER: z.enum(['firestore', 'memory']).default('firestore'),
    AUTH_PROVIDER: z.enum(['firebase', 'dev']).default('firebase'),
    FIREBASE_PROJECT_ID: z.string().min(1).optional(),
    CORS_ORIGINS: csv,
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
    TRUST_PROXY: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    // Fail closed: configurações inseguras impedem o boot em produção.
    if (env.NODE_ENV === 'production' && env.AUTH_PROVIDER === 'dev') {
      ctx.addIssue({ code: 'custom', path: ['AUTH_PROVIDER'], message: 'dev auth is forbidden in production' });
    }
    if (env.NODE_ENV === 'production' && env.PERSISTENCE_DRIVER === 'memory') {
      ctx.addIssue({ code: 'custom', path: ['PERSISTENCE_DRIVER'], message: 'memory persistence is forbidden in production' });
    }
    const needsFirebase = env.PERSISTENCE_DRIVER === 'firestore' || env.AUTH_PROVIDER === 'firebase';
    if (needsFirebase && !env.FIREBASE_PROJECT_ID) {
      ctx.addIssue({ code: 'custom', path: ['FIREBASE_PROJECT_ID'], message: 'required when using Firestore or Firebase Auth' });
    }
  });

export type AppConfig = ReturnType<typeof loadConfig>;

/** Lê e valida o ambiente uma única vez, no boot (fail fast). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  const e = result.data;
  return {
    env: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    persistenceDriver: e.PERSISTENCE_DRIVER,
    authProvider: e.AUTH_PROVIDER,
    firebaseProjectId: e.FIREBASE_PROJECT_ID,
    corsOrigins: e.CORS_ORIGINS,
    rateLimitMax: e.RATE_LIMIT_MAX,
    trustProxy: e.TRUST_PROXY,
  };
}
