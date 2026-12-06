import type { FastifyRequest } from 'fastify';
import { UnauthorizedError, type AuthenticatedUser, type TokenVerifier } from './token-verifier.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthenticatedUser | null;
  }
}

/** Hook onRequest: extrai o Bearer token e resolve o usuário autenticado. */
export function authenticate(verifier: TokenVerifier) {
  return async (request: FastifyRequest): Promise<void> => {
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedError('Missing bearer token');
    }
    try {
      request.user = await verifier.verify(token);
    } catch (error) {
      request.log.info({ err: error }, 'Token verification failed');
      throw new UnauthorizedError('Invalid or expired token');
    }
  };
}

export function currentUser(request: FastifyRequest): AuthenticatedUser {
  if (!request.user) {
    throw new UnauthorizedError();
  }
  return request.user;
}
