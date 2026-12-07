import { createHash, randomBytes } from 'node:crypto';
import type { InviteCodes } from '../../../application/ports/invite-codes.js';

/**
 * 32 bytes de CSPRNG (256 bits) em base64url: cabe numa URL sem escape e
 * torna força bruta inviável, mesmo sem rate limit específico.
 *
 * SHA-256 sem salt é suficiente AQUI porque o segredo já tem alta entropia
 * (salt/bcrypt servem para segredos fracos, como senhas). E precisa ser
 * determinístico para permitir a busca por igualdade no banco.
 */
export class CryptoInviteCodes implements InviteCodes {
  generate(): string {
    return randomBytes(32).toString('base64url');
  }

  hash(code: string): string {
    return createHash('sha256').update(code, 'utf8').digest('hex');
  }
}
