import { describe, it, expect } from 'vitest';
import { countOf } from './plural';

describe('countOf', () => {
    it('puts the noun in the right number', () => {
        expect(countOf(1, 'file', 'files')).toBe('1 file');
        expect(countOf(0, 'file', 'files')).toBe('0 files');
        expect(countOf(3, 'person', 'people')).toBe('3 people');
        expect(countOf('1', 'day')).toBe('1 day');
        expect(countOf('1,204', 'entry', 'entries')).toBe('1,204 entries');
    });
});
