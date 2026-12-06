export interface CompletedCartTotal {
  completedAt: Date;
  totalCents: number;
}

/**
 * Porta de SAÍDA do lado de LEITURA (CQRS "leve" + Interface Segregation):
 * insights não precisam reidratar agregados inteiros, só (data, total).
 * Cada adapter pode otimizar essa projeção (ex.: select de 2 campos no Firestore).
 */
export interface SpendingQuery {
  findCompletedCartTotals(ownerId: string, from: Date, to: Date): Promise<CompletedCartTotal[]>;
}
