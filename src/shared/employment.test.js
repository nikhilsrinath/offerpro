import { describe, it, expect } from 'vitest';
import { stintsFor, stintSpan, stintLabel, servedLabel, dayAfter } from './employment';

const now = new Date('2026-11-29T10:00:00');

describe('stintSpan', () => {
    it('counts an ended stint to its last day', () => {
        expect(stintSpan({ started_on: '2025-02-01', ended_on: '2025-06-30' }, now)).toEqual({ months: 5, days: 0 });
    });
    it('runs an open stint to today', () => {
        expect(stintSpan({ started_on: '2026-05-01', ended_on: null }, now)).toEqual({ months: 6, days: 28 });
    });
    it('is nothing for a stint that has not begun', () => {
        expect(stintSpan({ started_on: '2027-01-01' }, now)).toEqual({ months: 0, days: 0 });
    });
});

describe('labels', () => {
    it('labels one stint', () => {
        expect(stintLabel({ started_on: '2025-02-01', ended_on: '2025-06-30' }, now)).toBe('5m');
        expect(stintLabel({ started_on: '2026-11-20' }, now)).toBe('9d');
    });
    it('adds stints and leaves the gap out', () => {
        const stints = [
            { started_on: '2025-02-01', ended_on: '2025-06-30' },
            { started_on: '2026-05-01', ended_on: null },
        ];
        expect(servedLabel(stints, now)).toBe('11m');
        expect(servedLabel([{ started_on: '2024-01-01', ended_on: '2024-12-31' }, ...stints], now)).toBe('1y 11m');
    });
    it('is null with no stints', () => {
        expect(servedLabel([], now)).toBe(null);
    });
});

describe('stintsFor', () => {
    const emp = { id: 'e1', startDate: '2026-05-01', role: 'Marketer' };
    it('lists only their stints, earliest first', () => {
        const list = stintsFor([
            { id: 'b', employee_id: 'e1', started_on: '2026-05-01' },
            { id: 'x', employee_id: 'e2', started_on: '2020-01-01' },
            { id: 'a', employee_id: 'e1', started_on: '2025-02-01', ended_on: '2025-06-30' },
        ], emp);
        expect(list.map((s) => s.id)).toEqual(['a', 'b']);
    });
    it('stands their record in before stints load', () => {
        expect(stintsFor([], emp)).toEqual([expect.objectContaining({ started_on: '2026-05-01', ended_on: null, synthetic: true })]);
        expect(stintsFor([], { ...emp, exited_at: '2026-09-30T00:00:00Z' })[0].ended_on).toBe('2026-09-30');
    });
});

it('dayAfter', () => {
    expect(dayAfter('2025-06-30')).toBe('2025-07-01');
    expect(dayAfter('2025-12-31')).toBe('2026-01-01');
    expect(dayAfter('')).toBe('');
});
