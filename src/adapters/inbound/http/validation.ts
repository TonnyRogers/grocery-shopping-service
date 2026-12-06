import type { z } from 'zod';

export interface ValidationIssue {
  path: string;
  message: string;
}

export class RequestValidationError extends Error {
  readonly code = 'INVALID_REQUEST';

  constructor(readonly issues: ValidationIssue[]) {
    super('Request validation failed');
    this.name = 'RequestValidationError';
  }
}

/**
 * Valida o FORMATO da requisição (tipos, campos obrigatórios).
 * Regras de NEGÓCIO (nome vazio, preço negativo...) ficam no domínio:
 * uma única fonte da verdade, válida para qualquer adapter de entrada.
 */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new RequestValidationError(
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}
