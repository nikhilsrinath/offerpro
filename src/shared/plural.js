/**
 * A count with its noun in the right number: countOf(1, 'file', 'files') is
 * "1 file", countOf(3, 'file', 'files') "3 files". The count is shown as
 * given (a formatted "1,204" stays so).
 */
export function countOf(n, one, many = `${one}s`) {
    const k = typeof n === 'number' ? n : Number(String(n).replace(/[,\s]/g, ''));
    return `${n} ${k === 1 ? one : many}`;
}
