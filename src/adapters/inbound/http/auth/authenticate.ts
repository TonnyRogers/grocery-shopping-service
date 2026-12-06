import type { FastifyRequest } from 'fastify';
import { UnauthorizedError, type AuthenticatedUser, type TokenVerifier } from './token-verifier.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthenticatedUser | null;
  }
}

/**
 * Formato estrito da RFC 6750: "Bearer" + espaço(s) + b64token, e nada mais.
 * O esquema não diferencia maiúsculas (RFC 7235). Headers com partes extras
 * (ex.: "Bearer abc xyz") são recusados, em vez de aproveitar só uma parte.
 */
const BEARER_HEADER = /^Bearer +([A-Za-z0-9\-._~+/]+=*)$/i;

export function parseBearerToken(header: string | undefined): string {
  if (!header) {
    throw new UnauthorizedError('Missing bearer token');
  }
  const token = BEARER_HEADER.exec(header)?.[1];
  if (!token) {
    throw new UnauthorizedError('Malformed authorization header');
  }
  return token;
}

/** Hook onRequest: extrai o Bearer token e resolve o usuário autenticado. */
export function authenticate(verifier: TokenVerifier) {
  return async (request: FastifyRequest): Promise<void> => {
    const token = parseBearerToken(request.headers.authorization);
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
