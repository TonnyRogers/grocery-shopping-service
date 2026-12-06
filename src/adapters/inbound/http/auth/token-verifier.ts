export interface AuthenticatedUser {
  id: string;
}

/**
 * Porta do adapter HTTP para autenticação. Os casos de uso não sabem COMO o
 * usuário foi autenticado — recebem apenas o ownerId já confiável.
 */
export interface TokenVerifier {
  verify(token: string): Promise<AuthenticatedUser>;
}

export class UnauthorizedError extends Error {
  readonly code = 'UNAUTHORIZED';

  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}
