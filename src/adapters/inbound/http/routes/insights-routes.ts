import type { FastifyPluginAsync } from 'fastify';
import type { UseCase } from '../../../../application/ports/use-case.js';
import type {
  GetSpendingInsightsInput,
  SpendingInsightsOutput,
} from '../../../../application/use-cases/get-spending-insights.js';
import { currentUser } from '../auth/authenticate.js';
import { insightsQuery } from '../schemas.js';
import { parse } from '../validation.js';

export interface InsightsUseCases {
  getSpendingInsights: UseCase<GetSpendingInsightsInput, SpendingInsightsOutput>;
}

export function insightsRoutes(useCases: InsightsUseCases): FastifyPluginAsync {
  return async (app) => {
    app.get('/insights/spending', async (request) => {
      const { months } = parse(insightsQuery, request.query);
      return useCases.getSpendingInsights.execute({ ownerId: currentUser(request).id, months });
    });
  };
}
