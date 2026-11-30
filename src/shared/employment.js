// Employment stints (0123): each time someone worked here. Helpers to list a
// person's stints and to count the time they actually served, gaps left out.

const day = (v) => {
    if (!v) return null;
    const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
    return Number.isNaN(d.getTime()) ? null : d;
};
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * A person's stints, earliest first. Before the stints have loaded (or for
 * someone the database has not reached), their record stands in as one stint.
 */
export function stintsFor(stints, emp) {
    const own = (stints || []).filter((s) => s.employee_id === emp?.id && s.started_on)
        .sort((a, b) => String(a.started_on).localeCompare(String(b.started_on)));
    if (own.length || !emp?.startDate) return own;
    const left = emp.exited_at || emp.terminated_at;
    return [{
        id: null, employee_id: emp.id, started_on: String(emp.startDate).slice(0, 10),
        ended_on: left ? String(left).slice(0, 10) : null, exit_reason: emp.exit_reason || '',
        role: emp.role || '', synthetic: true,
    }];
}

/**
 * Whole months and leftover days of one stint. An ended stint counts its last
 * day (1 Feb – 30 Jun is 5 months); an open one runs to `now`.
 */
export function stintSpan(stint, now = new Date()) {
    const start = day(stint?.started_on);
    if (!start) return { months: 0, days: 0 };
    let end = day(stint.ended_on);
    if (end) end = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
    else end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (end <= start) return { months: 0, days: 0 };
    let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    if (end.getDate() < start.getDate()) months -= 1;
    const from = new Date(start.getFullYear(), start.getMonth() + months, start.getDate());
    const days = Math.max(0, Math.round((end - from) / 86400000));
    return { months, days };
}

const label = ({ months, days }) => {
    if (months < 1) return `${days}d`;
    const y = Math.floor(months / 12);
    const m = months % 12;
    return [y && `${y}y`, m && `${m}m`].filter(Boolean).join(' ');
};

/** "5m", "1y 2m", "12d": one stint. */
export const stintLabel = (stint, now) => label(stintSpan(stint, now));

/** Whole months (and, under a month, days) served across every stint. */
export function servedSpan(stints, now = new Date()) {
    const total = (stints || []).map((s) => stintSpan(s, now))
        .reduce((a, b) => ({ months: a.months + b.months, days: a.days + b.days }), { months: 0, days: 0 });
    return total.months ? { months: total.months, days: 0 } : total;
}

/** Time served across every stint, gaps left out; null with none. */
export function servedLabel(stints, now = new Date()) {
    if (!stints?.length) return null;
    return label(servedSpan(stints, now));
}

/** The day after a date, as YYYY-MM-DD: the earliest someone can join again. */
export function dayAfter(v) {
    const d = day(v);
    return d ? iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) : '';
}
