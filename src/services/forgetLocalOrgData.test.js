import { describe, it, expect, vi, beforeEach } from 'vitest';

/*
 * Signing out must erase every company's cached copy (edgeos_org_<id>), which
 * holds employees with pay, bank details, clients and invoices in plain text,
 * and leave this browser's other settings alone.
 */

vi.mock('../lib/supabase', () => ({ supabase: {} }));

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    keys: () => [...map.keys()].sort(),
  };
}

describe('forgetLocalOrgData', () => {
  beforeEach(() => { vi.resetModules(); });

  it('removes every cached company and nothing else', async () => {
    globalThis.localStorage = memoryStorage({
      'edgeos_org_aaa': '{"employees":{}}',
      'edgeos_org_bbb': '{"_profile":{"account_number":"1"}}',
      'op-theme': 'dark',
      'sb-project-auth-token': 'x',
    });
    const { forgetLocalOrgData } = await import('./orgStore');
    forgetLocalOrgData();
    expect(globalThis.localStorage.keys()).toEqual(['op-theme', 'sb-project-auth-token']);
  });

  it('does not throw when storage is unavailable', async () => {
    globalThis.localStorage = { get length() { throw new Error('blocked'); } };
    const { forgetLocalOrgData } = await import('./orgStore');
    expect(() => forgetLocalOrgData()).not.toThrow();
  });
});
