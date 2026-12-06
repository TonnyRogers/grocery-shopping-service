import { z } from 'zod';
import { INSIGHTS_MONTHS_RANGE } from '../../../application/use-cases/get-spending-insights.js';
import { CART_STATUSES } from '../../../domain/cart/shopping-cart.js';

const atLeastOneField = (obj: object) => Object.keys(obj).length > 0;

export const cartParams = z.object({ cartId: z.string().min(1).max(64) });

export const productParams = cartParams.extend({ productId: z.string().min(1).max(64) });

export const createCartBody = z.strictObject({
  name: z.string(),
  date: z.iso.date(),
});

export const updateCartBody = z
  .strictObject({
    name: z.string().optional(),
    date: z.iso.date().optional(),
  })
  .refine(atLeastOneField, 'At least one field must be provided');

export const listCartsQuery = z.object({
  status: z.enum(CART_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const addProductBody = z.strictObject({
  name: z.string(),
  quantity: z.number(),
  price: z.number(),
});

export const updateProductBody = z
  .strictObject({
    name: z.string().optional(),
    quantity: z.number().optional(),
    price: z.number().optional(),
    completed: z.boolean().optional(),
  })
  .refine(atLeastOneField, 'At least one field must be provided');

export const memberParams = cartParams.extend({ memberId: z.string().min(1).max(128) });

/**
 * O código vai no CORPO, não na URL: URLs aparecem em logs de acesso
 * (inclusive no do próprio Fastify), o corpo não.
 */
export const acceptInviteBody = z.strictObject({
  code: z.string().min(1).max(128),
});

export const insightsQuery = z.object({
  months: z.coerce
    .number()
    .int()
    .min(INSIGHTS_MONTHS_RANGE.min)
    .max(INSIGHTS_MONTHS_RANGE.max)
    .default(6),
});
