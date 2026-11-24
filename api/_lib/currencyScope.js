import { AsyncLocalStorage } from 'node:async_hooks';
import { setCurrencyScope } from '../../src/shared/currency.js';

/**
 * Per-request base currency for the serverless functions.
 *
 * src/shared/currency.js keeps the org's currency in a module variable, which
 * is right in a browser tab (one org at a time) and wrong on the server: a
 * warm function instance serves many requests at once, so one org's
 * setBaseCurrency() could change the symbol another org's request was in the
 * middle of formatting, or the agent's "is this a foreign-currency entry?"
 * check. Wrapping a handler in withCurrencyScope() gives each request its own
 * value, starting at INR exactly as a fresh instance did.
 */
const als = new AsyncLocalStorage();
setCurrencyScope(() => als.getStore());

export function withCurrencyScope(fn) {
  return als.run({ base: 'INR' }, fn);
}
