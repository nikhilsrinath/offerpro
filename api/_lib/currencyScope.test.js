import { describe, it, expect } from 'vitest';
import { setBaseCurrency, baseCurrency, currencySymbol, formatCurrency } from '../../src/shared/currency.js';
import { withCurrencyScope } from './currencyScope.js';

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('withCurrencyScope', () => {
  it('keeps each request\'s base currency to itself across awaits', async () => {
    const seen = await Promise.all([
      withCurrencyScope(async () => { setBaseCurrency('USD'); await tick(); return [baseCurrency(), formatCurrency(5)]; }),
      withCurrencyScope(async () => { await tick(); setBaseCurrency('EUR'); await tick(); return [baseCurrency(), formatCurrency(5)]; }),
      withCurrencyScope(async () => { await tick(); await tick(); return [baseCurrency(), currencySymbol()]; }),
    ]);
    expect(seen[0]).toEqual(['USD', '$5.00']);
    expect(seen[1][0]).toBe('EUR');
    expect(seen[2]).toEqual(['INR', '₹']); // a request that never sets one starts at INR, like a fresh instance
  });

  it('leaves the module-level value (the browser\'s) untouched outside a scope', async () => {
    setBaseCurrency('GBP');
    await withCurrencyScope(async () => { setBaseCurrency('USD'); });
    expect(baseCurrency()).toBe('GBP');
    setBaseCurrency('INR');
  });
});
