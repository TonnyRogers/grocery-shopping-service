import { describe, expect, it } from 'vitest';
import { InvalidValueError } from '../../../src/domain/shared/errors.js';
import { Money } from '../../../src/domain/shared/money.js';

describe('Money', () => {
  it('stores cents to avoid floating point errors', () => {
    const total = Money.fromDecimal(0.1).add(Money.fromDecimal(0.2));
    expect(total.cents).toBe(30);
    expect(total.toDecimal()).toBe(0.3);
  });

  it('rounds half cents correctly', () => {
    expect(Money.fromDecimal(1.005).cents).toBe(101);
  });

  it('multiplies by fractional quantities', () => {
    expect(Money.fromDecimal(10).multiply(1.5).toDecimal()).toBe(15);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s', (value) => {
    expect(() => Money.fromDecimal(value)).toThrow(InvalidValueError);
  });
});
