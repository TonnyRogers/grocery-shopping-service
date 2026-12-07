import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type {
  CompletedCartTotal,
  SpendingQuery,
} from '../../../../application/ports/spending-query.js';
import { cartsCollection } from './collections.js';

/**
 * Lado de leitura otimizado: projeta só 2 campos e usa o total desnormalizado.
 * Como completedAt só é preenchido em carrinhos finalizados, o filtro de range
 * já exclui os ativos (documentos com null não entram em range queries).
 * array-contains em memberIds + range em completedAt exige o índice composto
 * (memberIds CONTAINS, completedAt ASC) de firestore.indexes.json.
 */
export class FirestoreSpendingQuery implements SpendingQuery {
  constructor(private readonly db: Firestore) {}

  async findCompletedCartTotals(userId: string, from: Date, to: Date): Promise<CompletedCartTotal[]> {
    const result = await cartsCollection(this.db)
      .where('memberIds', 'array-contains', userId)
      .where('completedAt', '>=', Timestamp.fromDate(from))
      .where('completedAt', '<=', Timestamp.fromDate(to))
      .select('completedAt', 'totalCents')
      .get();

    return result.docs.map((doc) => ({
      completedAt: (doc.get('completedAt') as Timestamp).toDate(),
      totalCents: doc.get('totalCents') as number,
    }));
  }
}
