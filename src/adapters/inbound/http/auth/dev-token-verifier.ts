import type { AuthenticatedUser, TokenVerifier } from './token-verifier.js';

const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * SOMENTE PARA DESENVOLVIMENTO: "Authorization: Bearer <user-id>".
 * A configuração impede seu uso com NODE_ENV=production (fail closed).
 */
export class DevTokenVerifier implements TokenVerifier {
  async verify(token: string): Promise<AuthenticatedUser> {
    if (!USER_ID.test(token)) {
      throw new Error('Dev token must be a user id ([A-Za-z0-9_-]{1,64})');
    }
    return { id: token };
  }
}
