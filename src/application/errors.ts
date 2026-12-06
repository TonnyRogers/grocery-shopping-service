/** Outra requisição alterou o mesmo agregado entre a leitura e a escrita. */
export class ConcurrencyConflictError extends Error {
  readonly code = 'CONCURRENCY_CONFLICT';

  constructor(message = 'The resource was modified by another request, please retry') {
    super(message);
    this.name = 'ConcurrencyConflictError';
  }
}
