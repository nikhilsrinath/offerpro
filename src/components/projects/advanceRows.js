/**
 * The ledger rows (oldest first) a party's money in advance came from, as a
 * Set of those rows. `sign` is the ledger's: what a row does to what is owed
 * is (credit ? value : -value) * sign, more owed (an invoice, a bill) or less
 * (a receipt, a payment). Each party's charges and payments are matched oldest
 * first; payments with something left at the end are the advance, and with
 * them every row linked to them through what they paid.
 */
export function advanceRows(list, sign) {
    const partyOf = (r) => r.s?.client_id || r.s?.vendor_id || '';
    const byParty = {};
    list.forEach((r) => {
        // Miscellaneous, Internal Purpose and the like are no party's; a cancelled invoice counts nothing.
        if (r.settles || !partyOf(r) || !(r.value > 0.005)) return;
        (byParty[partyOf(r)] ||= []).push(r);
    });
    const links = new Map();
    const link = (x, y) => {
        if (!links.has(x)) links.set(x, new Set());
        if (!links.has(y)) links.set(y, new Set());
        links.get(x).add(y);
        links.get(y).add(x);
    };
    const seeds = [];
    Object.values(byParty).forEach((entries) => {
        const open = [];
        const spare = [];
        entries.forEach((r) => {
            const charge = (r.credit ? r.value : -r.value) * sign > 0;
            // A charge is met by money already in hand; a payment pays what is open.
            const [mine, theirs] = charge ? [open, spare] : [spare, open];
            let left = r.value;
            while (left > 0.005 && theirs.length) {
                const q = theirs[0];
                const take = Math.min(left, q.left);
                q.left -= take;
                left -= take;
                link(r, q.r);
                if (q.left <= 0.005) theirs.shift();
            }
            if (left > 0.005) mine.push({ r, left });
        });
        spare.forEach((q) => seeds.push(q.r));
    });
    const keep = new Set(seeds);
    const stack = [...seeds];
    while (stack.length) {
        (links.get(stack.pop()) || []).forEach((y) => {
            if (!keep.has(y)) { keep.add(y); stack.push(y); }
        });
    }
    return keep;
}
