import { expect, it } from 'vitest';
import { parseAmount } from '../packages/sdk/src/index';

it('preserves per-token precision and rejects amounts the token cannot represent', () => {
  expect(parseAmount('1.234567', 6)).toBe(1_234_567n);
  expect(parseAmount('0.000000000000000001', 18)).toBe(1n);
  for (const value of ['1.2345678', '4e3', '0', '-3']) expect(() => parseAmount(value, 6)).toThrow();
});
