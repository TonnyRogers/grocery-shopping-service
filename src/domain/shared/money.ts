import { InvalidValueError } from './errors.js';

/**
 * Value Object: imutável, comparado por valor e sempre válido.
 * Guarda centavos inteiros para evitar erros de ponto flutuante (0.1 + 0.2 !== 0.3).
 */
export class Money {
  private constructor(readonly cents: number) {}

  static zero(): Money {
    return new Money(0);
  }

  static fromCents(cents: number): Money {
    if (!Number.isSafeInteger(cents) || cents < 0) {
      throw new InvalidValueError('Amount must be a non-negative integer number of cents');
    }
    return new Money(cents);
  }

  static fromDecimal(amount: number): Money {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new InvalidValueError('Amount must be a non-negative number');
    }
    // toFixed corrige representações como 1.005 * 100 = 100.49999999999999
    return Money.fromCents(Math.round(Number((amount * 100).toFixed(4))));
  }

  add(other: Money): Money {
    return new Money(this.cents + other.cents);
  }

  multiply(factor: number): Money {
    return Money.fromCents(Math.round(this.cents * factor));
  }

  toDecimal(): number {
    return this.cents / 100;
  }

  equals(other: Money): boolean {
    return this.cents === other.cents;
  }
}
