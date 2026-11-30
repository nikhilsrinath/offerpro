import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { useOrg } from '../../context/OrgContext';
import { documentStore } from '../../services/documentStore';
import { MONO } from '../../theme/edge';
import { useEdgeTheme } from '../../theme/EdgeTheme';
import CountryDialog from '../CountryDialog';
import { useAssistant } from '../assistant/assistantStore';
import { useHubData } from '../hub/useHubData';
import { useWidgetLayout } from '../hub/useWidgetLayout';
import { WIDGETS, WIDGET_BY_ID, DEFAULT_LAYOUT, WIDGET_GROUPS } from '../hub/widgetCatalog';
import { previewHubData } from '../hub/previewData';
import WidgetBoard from '../hub/WidgetBoard';
import '../../theme/surface.css';
import '../hub/hub.css';
import { inrShort } from '../hub/format';
import { countOf } from '../../utils/plural';

/* ══════════════════════════════════════════════════════════════════════════
   Dashboard → Overview: the workspace's first page. What used to be the hub,
   inside the Dashboard module: the company's name, a board of widgets the
   person chooses. The activity calendar is in the Logs panel (Activity).

   The board is the person's own: ten widgets by default, any of the catalog
   addable, each removable, resizable and movable (menu, keyboard or drag).
   The greeting names the company, never the person's email.
   ══════════════════════════════════════════════════════════════════════════ */

const GEO_PERIODS = [
    { id: '30D', api: '30d' },
    { id: '3M', api: '3m' },
    { id: '6M', api: '6m' },
    { id: '12M', api: '12m' },
];

function useWindowWidth() {
    const [w, setW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1440));
    useEffect(() => {
        const fn = () => setW(window.innerWidth);
        window.addEventListener('resize', fn);
        return () => window.removeEventListener('resize', fn);
    }, []);
    return w;
}

function useNow(every) {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), every);
        return () => clearInterval(id);
    }, [every]);
    return now;
}

export default function OverviewPage() {
    const { theme, t } = useEdgeTheme();
    const { activeOrg } = useOrg();
    const navigate = useNavigate();
    const assistant = useAssistant();
    // One period for the map, the markets list and the country dialog.
    const [geoPeriod, setGeoPeriod] = useState('12M');
    const d = useHubData(activeOrg, geoPeriod);
    const [layout, lay] = useWidgetLayout(activeOrg?.id);

    const isMobile = useWindowWidth() < 760;
    const now = useNow(60000);

    const [openCountry, setOpenCountry] = useState(null);
    const [geoMap, setGeoMap] = useState(null);
    const [galleryOpen, setGalleryOpen] = useState(false); // the widget gallery previews the map too
    const [announce, setAnnounce] = useState('');
    const say = (msg) => setAnnounce(msg);

    // World geometry is its own chunk; only fetch it once something needs it.
    const needsMap = layout.some((w) => w.id === 'geomap') || !!openCountry || galleryOpen;
    useEffect(() => {
        if (!needsMap || geoMap) return undefined;
        let cancelled = false;
        import('../../data/worldMap.js')
            .then((m) => { if (!cancelled) setGeoMap(m); })
            .catch(() => { if (!cancelled) setGeoMap(false); });
        return () => { cancelled = true; };
    }, [needsMap, geoMap]);

    // Markets lists names before the map chunk arrives; Intl covers that gap.
    const names = useMemo(() => {
        if (geoMap) return geoMap.COUNTRY_NAMES;
        let dn = null;
        try { dn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* old browser */ }
        return new Proxy({}, { get: (_, code) => { try { return dn?.of(String(code)) || code; } catch { return code; } } });
    }, [geoMap]);

    /** A question from a widget: EdgeAI opens full screen with it. */
    const askCopilot = useCallback((text) => {
        const ok = assistant.askNew(text);
        if (ok) assistant.setOpen(true);
        return ok;
    }, [assistant]);

    const hour = now.getHours();
    const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
    const orgName = activeOrg?.company_name || activeOrg?.name || 'Your company';

    const widgetProps = {
        d, nav: navigate, ask: askCopilot, geoMap, countryNames: names,
        openCountry: (code) => setOpenCountry(code),
        geoPeriod, setGeoPeriod,
    };
    // What the widget gallery draws each widget with: the same props on sample
    // figures, and every action a no-op.
    const previewProps = {
        ...widgetProps, d: previewHubData(), nav: () => {}, ask: () => false,
        openCountry: () => {}, setGeoPeriod: () => {},
    };

    return (
        <div className="nm-root eo-surface eo-v2" data-theme={theme} style={{
            display: 'grid', gap: isMobile ? 12 : 16, alignContent: 'start',
            // One column that may shrink below its content, so the widget grid
            // always sees the real width and re-flows.
            gridTemplateColumns: 'minmax(0, 1fr)',
            background: 'transparent', fontFamily: MONO, color: t.text,
        }}>
            <div className="eo-sr" role="status" aria-live="polite">{announce}</div>

            {/* greeting */}
            <div style={{ padding: '2px 2px 2px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 12.5, fontWeight: 500, color: t.faint }}>{greeting}</p>
                    <h2 style={{
                        margin: '2px 0 0', fontSize: isMobile ? 18 : 20, fontWeight: 600,
                        letterSpacing: '-0.02em', color: t.text, lineHeight: 1.15,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>{orgName}</h2>
                    {d.ready && <TodayLine d={d} t={t} />}
                </div>
                {!isMobile && (
                    <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: 7, height: 32, padding: '0 11px',
                        borderRadius: 8, border: '1px solid ' + t.line, background: t.card,
                        fontSize: 12.5, color: t.dim, whiteSpace: 'nowrap',
                    }}>
                        <CalendarDays size={14} strokeWidth={1.8} aria-hidden="true" style={{ color: t.faint }} />
                        {now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
                    </span>
                )}
            </div>

            {d.loadError && <div className="hx-alert" role="alert">Some data could not be loaded: {d.loadError}</div>}

            <WidgetBoard
                layout={layout} lay={lay} widgets={WIDGETS} byId={WIDGET_BY_ID}
                defaultCount={DEFAULT_LAYOUT.length}
                widgetProps={widgetProps} metaArgs={{ geoPeriod }}
                isMobile={isMobile} say={say}
                emptyText="Add widgets to keep revenue, cash, clients and Neurals in one view."
                pickerNote="Choose what the overview shows"
                groups={WIDGET_GROUPS} previewProps={previewProps} onGallery={setGalleryOpen}
            />

            {openCountry && (
                <CountryDialog
                    t={t} font={MONO} code={openCountry}
                    name={names[openCountry] || openCountry}
                    path={geoMap ? geoMap.COUNTRY_PATHS[openCountry] : null}
                    geoRow={d.geo.byCode.get(openCountry) || null}
                    rank={d.geo.ranked.findIndex((r) => r.code === openCountry) + 1 || null}
                    marketCount={d.geo.ranked.length}
                    period={geoPeriod} periods={GEO_PERIODS} onPeriod={setGeoPeriod}
                    finDocs={d.finDocs} clients={documentStore.getSavedClients() || []}
                    income={d.income} expenses={d.expenses}
                    isMobile={isMobile}
                    onClose={() => setOpenCountry(null)}
                    onNavigate={navigate}
                />
            )}

            {/* The country dialog's hovers, as the hub drew them. */}
            <style>{`
                .nm-scroll::-webkit-scrollbar-thumb { background: ${t.lineStrong}; background-clip: content-box; }
                .nm-seg:hover { color: ${t.text} !important; }
                .nm-nav:hover { color: ${t.text} !important; background: ${t.panelAlt}; }
            `}</style>
        </div>
    );
}

/** Under the company's name: what is owed, what is late, what is due today. */
function TodayLine({ d, t }) {
    const m = d.money || {};
    const tasks = d.team?.tasks || {};
    const late = m.overdue?.length || 0;
    const bold = (x) => <b style={{ color: t.text, fontWeight: 600 }}>{x}</b>;
    const parts = [
        m.receivable > 0 ? <>{bold(inrShort(m.receivable))} to collect</> : 'Nothing to collect',
        late ? <>{bold(countOf(late, 'invoice', 'invoices'))} overdue</> : 'No overdue invoices',
        tasks.today ? <>{bold(countOf(tasks.today, 'task', 'tasks'))} due today</> : 'No tasks due today',
    ];
    return (
        <p style={{ margin: '5px 0 0', fontSize: 13, color: t.dim, display: 'flex', flexWrap: 'wrap', columnGap: 8, rowGap: 2 }}>
            {parts.map((x, i) => (
                <React.Fragment key={i}>
                    {i > 0 && <span aria-hidden="true" style={{ color: t.ghost }}>·</span>}
                    <span>{x}</span>
                </React.Fragment>
            ))}
        </p>
    );
}
