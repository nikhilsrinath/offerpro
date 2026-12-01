import { describe, it, expect } from 'vitest';
import { inOrgFolder } from '../library.js';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('inOrgFolder (api/library.js)', () => {
  it('accepts the layout uploads use: <org_id>/<uuid>.<ext>', () => {
    expect(inOrgFolder(`${ORG}/3b1f0c2e-9f7a-4d55-8a1e-0c2b7d9e4f11.pdf`, ORG)).toBe(true);
  });

  it('refuses another org\'s folder, a bare file, traversal and a missing org', () => {
    expect(inOrgFolder(`${OTHER}/x.pdf`, ORG)).toBe(false);
    expect(inOrgFolder('x.pdf', ORG)).toBe(false);
    expect(inOrgFolder(`${ORG}x/y.pdf`, ORG)).toBe(false);
    expect(inOrgFolder(`${ORG}/../${OTHER}/x.pdf`, ORG)).toBe(false);
    expect(inOrgFolder(`${ORG}/./x.pdf`, ORG)).toBe(false);
    expect(inOrgFolder(`${ORG}/x.pdf`, '')).toBe(false);
    expect(inOrgFolder(null, ORG)).toBe(false);
  });
});
