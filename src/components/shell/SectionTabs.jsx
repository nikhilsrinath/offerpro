import React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Seg } from '../ui/edge';
import { useT } from '../ui/edgeUtils';

/* ══════════════════════════════════════════════════════════════════════════
   A page with more than one way of working, one offer or a batch of them,
   switched by a segmented control under the shell header.

   The page is registered as flush in App.jsx, so this owns the whole body:
   a `flush` tab (the form-beside-preview editors) fills it edge to edge; any
   other tab scrolls inside it with the padding the shell gives a normal page.
   The chosen tab is part of the path, named as the tab reads:
   `<base>/<path>` (/documents/offer-letters/bulk-offers), so links and
   refreshes land on it and the URL always says which tab is open. A tab
   named like the page itself (Attendance › Attendance) has `path: ''` and
   is the page's own path. `was` lists the paths a tab used to have.
   ══════════════════════════════════════════════════════════════════════════ */

const pathOf = (tab) => (tab.path ?? tab.id);
/** Where a tab of the page at `base` lives. */
const tabPath = (base, tabs, id) => {
    const p = pathOf(tabs.find((x) => x.id === id) || tabs[0]);
    return p ? `${base}/${p}` : base;
};

export default function SectionTabs({ tabs, label, base }) {
    const t = useT();
    const location = useLocation();
    const navigate = useNavigate();
    const sub = location.pathname.slice(base.length + 1).split('/')[0];
    const exact = tabs.find((x) => pathOf(x) === sub);
    const active = exact || tabs.find((x) => sub && x.was?.includes(sub)) || tabs[0];
    const select = (id) => navigate(tabPath(base, tabs, id), { replace: true });

    // Older links named the tab in ?mode=.
    const mode = new URLSearchParams(location.search).get('mode');
    if (mode && tabs.some((x) => x.id === mode)) {
        const rest = new URLSearchParams(location.search);
        rest.delete('mode');
        const q = rest.toString();
        return <Navigate to={tabPath(base, tabs, mode) + (q ? '?' + q : '')} replace />;
    }
    // The bare page, or a tab's older path: on to the path of the tab shown.
    if (!exact) {
        return <Navigate to={tabPath(base, tabs, active.id) + location.search + location.hash} replace state={location.state} />;
    }

    const switcher = (
        <Seg label={label} value={active.id} onChange={select}
            options={tabs.map((x) => ({ id: x.id, label: x.label }))} />
    );

    // A tab with its own header (`ownsBar`) is handed the switcher to set in
    // it, so the page does not spend a whole row on two buttons.
    if (active.ownsBar) {
        return (
            <div key={active.id} style={{ height: '100%', minHeight: 0, position: 'relative', overflow: 'hidden' }}>
                {active.render({ switcher })}
            </div>
        );
    }

    return (
        <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <div className="edge-scroll section-tabs-bar" style={{
                display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
                padding: '10px clamp(12px, 2vw, 20px)', overflowX: 'auto',
                borderBottom: '1px solid ' + t.line, background: t.panel,
            }}>
                {switcher}
                {active.note && (
                    <span className="section-tabs-note" style={{ fontSize: 12, color: t.faint, whiteSpace: 'nowrap' }}>{active.note}</span>
                )}
            </div>
            <div
                key={active.id}
                className={active.flush ? undefined : 'edge-scroll'}
                style={{
                    flex: 1, minHeight: 0, position: 'relative',
                    overflow: active.flush ? 'hidden' : 'auto',
                    padding: active.flush ? 0 : 'clamp(12px, 2vw, 20px)',
                }}
            >
                {active.render()}
            </div>
        </div>
    );
}
