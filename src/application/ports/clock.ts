/** Abstrai o tempo para que regras dependentes de data sejam testáveis. */
export interface Clock {
  now(): Date;
}
