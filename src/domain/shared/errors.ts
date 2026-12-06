/**
 * Erros de domínio expressam regras de negócio violadas.
 * O domínio não sabe nada de HTTP: cada adapter de entrada traduz esses erros
 * para o seu protocolo (ex.: status code no adapter HTTP).
 */
export abstract class DomainError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Um valor de entrada quebra uma invariante (ex.: preço negativo). */
export class InvalidValueError extends DomainError {
  readonly code = 'INVALID_VALUE';
}

/** Operação válida em si, mas proibida no estado atual do agregado. */
export class BusinessRuleViolationError extends DomainError {
  readonly code = 'BUSINESS_RULE_VIOLATION';
}

/** O recurso procurado não existe (ou não pertence a quem pediu). */
export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';
}
