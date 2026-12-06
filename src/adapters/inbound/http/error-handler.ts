import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ConcurrencyConflictError } from '../../../application/errors.js';
import {
  BusinessRuleViolationError,
  ForbiddenError,
  InvalidValueError,
  NotFoundError,
} from '../../../domain/shared/errors.js';
import { UnauthorizedError } from './auth/token-verifier.js';
import { RequestValidationError, type ValidationIssue } from './validation.js';

/** Corpo de erro no padrão RFC 9457 (Problem Details for HTTP APIs). */
interface Problem {
  type: 'about:blank';
  status: number;
  title: string;
  detail?: string;
  code?: string;
  errors?: ValidationIssue[];
}

function toProblem(error: Error): Problem {
  const problem = (status: number, title: string, code?: string): Problem => ({
    type: 'about:blank',
    status,
    title,
    detail: error.message,
    ...(code ? { code } : {}),
  });

  if (error instanceof RequestValidationError) {
    return { ...problem(400, 'Invalid request', error.code), errors: error.issues };
  }
  if (error instanceof InvalidValueError) return problem(400, 'Invalid value', error.code);
  if (error instanceof UnauthorizedError) return problem(401, 'Unauthorized', error.code);
  // 403 só para quem JÁ enxerga o recurso (membro sem o papel necessário).
  if (error instanceof ForbiddenError) return problem(403, 'Forbidden', error.code);
  if (error instanceof NotFoundError) return problem(404, 'Not found', error.code);
  if (error instanceof ConcurrencyConflictError) return problem(409, 'Conflict', error.code);
  if (error instanceof BusinessRuleViolationError) {
    return problem(422, 'Business rule violation', error.code);
  }

  // Erros do próprio Fastify/plugins (JSON malformado, payload grande, 429...)
  const statusCode = (error as FastifyError).statusCode;
  if (statusCode && statusCode >= 400 && statusCode < 500) {
    return problem(statusCode, error.name, (error as FastifyError).code);
  }

  // Nunca exponha detalhes internos (stack, mensagens de driver) ao cliente.
  return { type: 'about:blank', status: 500, title: 'Internal Server Error' };
}

export function errorHandler(error: Error, request: FastifyRequest, reply: FastifyReply) {
  const problem = toProblem(error);
  if (problem.status >= 500) {
    request.log.error({ err: error }, 'Unhandled error');
  }
  return reply.status(problem.status).type('application/problem+json').send(problem);
}
