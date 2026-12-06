import type { Auth } from 'firebase-admin/auth';
import type { AuthenticatedUser, TokenVerifier } from './token-verifier.js';

/**
 * Valida o ID Token emitido pelo Firebase Authentication no frontend
 * (assinatura, expiração, audience = projeto).
 */
export class FirebaseTokenVerifier implements TokenVerifier {
  /**
   * @param checkRevoked true consulta o Firebase Auth a cada requisição para
   * detectar tokens revogados (mais seguro, porém +latência e custo).
   */
  constructor(
    private readonly auth: Auth,
    private readonly checkRevoked = false,
  ) {}

  async verify(token: string): Promise<AuthenticatedUser> {
    const decoded = await this.auth.verifyIdToken(token, this.checkRevoked);
    return { id: decoded.uid };
  }
}
