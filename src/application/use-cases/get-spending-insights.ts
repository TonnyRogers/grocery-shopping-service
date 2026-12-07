import { InvalidValueError } from '../../domain/shared/errors.js';
import type { Clock } from '../ports/clock.js';
import type { SpendingQuery } from '../ports/spending-query.js';
import type { UseCase } from '../ports/use-case.js';

export interface GetSpendingInsightsInput {
  /** Inclui carrinhos próprios e compartilhados (gasto da casa). */
  userId: string;
  /** Quantidade de meses (incluindo o atual) na série histórica. */
  months: number;
}

export interface MonthlySpending {
  /** YYYY-MM */
  month: string;
  total: number;
  cartCount: number;
}

export interface SpendingInsightsOutput {
  monthly: MonthlySpending[];
  currentMonthTotal: number;
  previousMonthTotal: number;
  /** Variação percentual vs. mês anterior; null quando o mês anterior é zero. */
  changeFromPreviousMonth: number | null;
}

export const INSIGHTS_MONTHS_RANGE = { min: 2, max: 24 } as const;

/**
 * Agrega o gasto dos carrinhos FINALIZADOS por mês (pela data de finalização).
 * Premissa/limitação: os meses são calculados em UTC. Para usuários em
 * America/Sao_Paulo, compras finalizadas entre 21h e 0h do último dia do mês
 * caem no mês seguinte. Evolução: receber o timezone do cliente como parâmetro.
 */
export class GetSpendingInsightsUseCase
  implements UseCase<GetSpendingInsightsInput, SpendingInsightsOutput>
{
  constructor(
    private readonly spending: SpendingQuery,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetSpendingInsightsInput): Promise<SpendingInsightsOutput> {
    const { min, max } = INSIGHTS_MONTHS_RANGE;
    if (!Number.isInteger(input.months) || input.months < min || input.months > max) {
      throw new InvalidValueError(`months must be an integer between ${min} and ${max}`);
    }

    const now = this.clock.now();
    const from = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (input.months - 1), 1),
    );

    // Pré-cria todos os meses para que meses sem compras apareçam com zero no gráfico.
    const buckets = new Map<string, { cents: number; cartCount: number }>();
    for (let i = 0; i < input.months; i++) {
      const month = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
      buckets.set(monthKey(month), { cents: 0, cartCount: 0 });
    }

    const totals = await this.spending.findCompletedCartTotals(input.userId, from, now);
    for (const { completedAt, totalCents } of totals) {
      const bucket = buckets.get(monthKey(completedAt));
      if (bucket) {
        bucket.cents += totalCents;
        bucket.cartCount += 1;
      }
    }

    const monthly = [...buckets].map(([month, { cents, cartCount }]) => ({
      month,
      total: cents / 100,
      cartCount,
    }));
    const current = monthly.at(-1)?.total ?? 0;
    const previous = monthly.at(-2)?.total ?? 0;

    return {
      monthly,
      currentMonthTotal: current,
      previousMonthTotal: previous,
      changeFromPreviousMonth:
        previous === 0 ? null : Math.round(((current - previous) / previous) * 1000) / 10,
    };
  }
}

function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}
