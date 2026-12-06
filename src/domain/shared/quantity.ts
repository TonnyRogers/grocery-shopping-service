import { InvalidValueError } from './errors.js';

/**
 * Value Object para quantidades. Aceita frações (ex.: 1.5 kg) com até 3 casas.
 */
export class Quantity {
  static readonly MAX = 9_999;

  private constructor(readonly value: number) {}

  static of(value: number): Quantity {
    if (!Number.isFinite(value) || value <= 0 || value > Quantity.MAX) {
      throw new InvalidValueError(`Quantity must be greater than 0 and at most ${Quantity.MAX}`);
    }
    const scaled = value * 1_000;
    if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
      throw new InvalidValueError('Quantity must have at most 3 decimal places');
    }
    return new Quantity(value);
  }
}
