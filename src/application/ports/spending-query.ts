export interface CompletedCartTotal {
  completedAt: Date;
  totalCents: number;
}

/**
 * Porta de SAÍDA do lado de LEITURA (CQRS "leve" + Interface Segregation):
 * insights não precisam reidratar agregados inteiros, só (data, total).
 * Cada adapter pode otimizar essa projeção (ex.: select de 2 campos no Firestore).
 *
 * Considera todos os carrinhos de que userId é MEMBRO: o gasto de uma compra
 * compartilhada aparece nos insights dos dois (visão do gasto da casa).
 */
export interface SpendingQuery {
  findCompletedCartTotals(userId: string, from: Date, to: Date): Promise<CompletedCartTotal[]>;
}
