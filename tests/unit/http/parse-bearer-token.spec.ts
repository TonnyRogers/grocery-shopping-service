import { describe, expect, it } from 'vitest';
import { parseBearerToken } from '../../../src/adapters/inbound/http/auth/authenticate.js';
import { UnauthorizedError } from '../../../src/adapters/inbound/http/auth/token-verifier.js';

describe('parseBearerToken', () => {
  it.each([
    ['Bearer abc123', 'abc123'],
    ['bearer abc123', 'abc123'],
    ['BEARER abc123', 'abc123'],
    ['Bearer   abc123', 'abc123'],
    // Formato de um JWT (ID Token do Firebase) — valor fictício
    ['Bearer eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl', 'eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl'],
    ['Bearer abc-_~+/def==', 'abc-_~+/def=='],
  ])('accepts %j', (header, token) => {
    expect(parseBearerToken(header)).toBe(token);
  });

  it('rejects a missing header', () => {
    expect(() => parseBearerToken(undefined)).toThrow('Missing bearer token');
  });

  it.each([
    'Bearer abc xyz', // partes extras: antes virava o token "abc"
    'Bearer token inválido!',
    'Bearer',
    'Bearer ',
    'Basic dXNlcjpwYXNz',
    'abc123',
    'Bearer inv@lido',
    'Bearer =abc',
    'Bearer\tabc',
  ])('rejects %j', (header) => {
    expect(() => parseBearerToken(header)).toThrow(UnauthorizedError);
  });
});
