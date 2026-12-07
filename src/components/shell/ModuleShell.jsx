import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Bell, Sun, Moon, LogOut, Building2, User as UserIcon,
    Check, ChevronDown, Search, History, Lightbulb, LifeBuoy,
} from 'lucide-react';
import { resetGuides } from '../guide/guideState';
import { MONO, makeTokens, railTokens } from '../../theme/edge';
import { EdgeThemeContext } from '../../theme/EdgeTheme';
import { useOrg } from '../../context/OrgContext';
import { useProfileCompletion } from '../../hooks/useProfileCompletion';
import { documentStore } from '../../services/documentStore';
import { getPlanConfig, DEFAULT_PLAN } from '../../services/planConfig';
import { RailSlotContext } from './railSlot';
import { useRailPin, RailPinButton } from './railPin';
import {
    RailIsland, RailHead, RailBrand, RailBack, RailHeading, RailList, RailItem, AccountBtns, RailFoot, RailPlanCard, RailSpacer,
} from './railIsland';
import MobileNav from './MobileNav';
import { MODULES, RAIL_IDS, RAIL_SPLIT_AFTER } from './modules';
import GlobalSearch from './GlobalSearch';
import Copilot from '../assistant/Copilot';
import { useAssistant } from '../assistant/assistantStore';
import './edgeBridge.css';
import '../../theme/surface.css';
import '../assistant/copilot.css';
import '../../theme/delight.css';
import { DELIGHT, useCountUp } from '../../theme/delight';
import { confirmDialog } from '../../services/confirm';
import { titleCaseNode } from '../../utils/titleCase';
import { projectRef } from '../projects/projectSlug';
import RailPinnedProjects from './railPinnedProjects';
import { useToast } from '../shared/Toast';
import { FOCUS_PARAM, findFocusTarget } from './focusTarget';
import { prefSet } from '../../services/userPrefs';

// The Logs panel (credits, debits, documents, people joining) only loads when it is opened.
const CompanyLogs = lazy(() => import('../financial/RecordLogs').then((m) => ({ default: m.CompanyLogs })));

// Shared with the hub, so hiding the dock in one place hides it in both.
const AI_KEY = 'edgeos.hub.ai.hidden';
// The dock needs this much room beside the page; below it EdgeAI opens full
// screen from the launcher instead.
const DOCK_MIN = 1100;
// Where the top-left arrow of the rail leads.
const HUB_BACK = { to: '/dashboard/overview', label: 'Back to dashboard' };
// The rail island's outer widths (its 10px gutter included).
const RAIL_OPEN_W = 220;
const RAIL_SHUT_W = 64;
const RAIL_SLOT_W = 240;
const readFlag = (k) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const writeFlag = (k, v) => prefSet(k, v ? '1' : '0');

/* ══════════════════════════════════════════════════════════════════════════
   The frame a module's pages sit inside: the same rail and top bar the hub
   uses, so moving from the hub into Team is a change of content, not a change
   of application. The rail lists the pages of the module you are in, which is
   what the old sidebar did. And the hub is one click away at the top of it.
   With `topNav` the pages sit in a segmented strip under the top bar and the
   rail is the hub's own: every module. And the way back is the arrow at the
   start of the bar.
   ══════════════════════════════════════════════════════════════════════════ */

function useWindowWidth() {
    const [w, setW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1440));
    useEffect(() => {
        const fn = () => setW(window.innerWidth);
        window.addEventListener('resize', fn);
        return () => window.removeEventListener('resize', fn);
    }, []);
    return w;
}

/**
 * `?focus=<key>` (focusTarget.js): once the page shows the row or card that
 * carries the key, scroll it to the middle and flash it, then drop the key
 * from the address so going there again flashes it again. A page may need a
 * moment (its data, its page of a ledger), so it is looked for a few times.
 */
function useFocusTarget(navigate) {
    const location = useLocation();
    const toast = useToast();
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const key = params.get(FOCUS_PARAM);
        if (!key) return undefined;
        let tries = 0;
        let timer;
        const done = () => {
            params.delete(FOCUS_PARAM);
            const search = params.toString();
            navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash },
                { replace: true, state: location.state });
        };
        const look = () => {
            const el = findFocusTarget(key);
            if (el) {
                el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                el.classList.add('focus-flash');
                setTimeout(() => el.classList.remove('focus-flash'), 2200);
                done();
            } else if (++tries > 50) {
                toast('Could not find it on this page. A filter may be hiding it.', 'info');
                done();
            } else {
                timer = setTimeout(look, 120);
            }
        };
        timer = setTimeout(look, 60);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.pathname, location.search]);
}

function PopRow({ t, icon, label, note, onClick, danger, dot }) {
    return (
        <button type="button" role="menuitem" className="edge-row" onClick={onClick} style={{
            display: 'flex', alignItems: 'center', gap: 10, width: '100%',
            padding: '7px 10px', background: 'transparent', border: 'none',
            cursor: 'pointer', textAlign: 'left', borderRadius: 6,
            fontFamily: MONO, color: danger ? t.down : t.text,
        }}>
            <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', color: danger ? t.down : t.faint, flexShrink: 0 }}>{icon}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 12.5 }}>{label}</span>
                {note && <span style={{ display: 'block', fontSize: 11, color: dot ? t.down : t.faint, marginTop: 1 }}>{note}</span>}
            </span>
            {dot && <span aria-hidden="true" style={{
                width: 6, height: 6, borderRadius: 999, background: t.down, flexShrink: 0,
            }} />}
        </button>
    );
}

/* `workspace` is a project's frame: its sections in the rail, EdgeAI docked
   on the right, and the page carrying its own heading, so the top bar there
   holds only the search and the controls every other page has. */
export default function ModuleShell({
    theme, user, module: mod, items, title, subtitle, note, actions, heading,
    onToggleTheme, onLogout, flush = false, railSlot = false, noRail = false, workspace = false, railLabel,
    topNav = false, back = HUB_BACK, guide = null, children,
}) {
    const isDark = theme === 'dark';
    const t = makeTokens(isDark);
    // The rail is navy in light mode (theme/edge.js railTokens).
    const rt = railTokens(t);
    const { activeOrg } = useOrg();
    const profile = useProfileCompletion();
    const navigate = useNavigate();
    // `back` is where the arrow goes, always: the hub, or, inside a
    // project: the project list (App.jsx). It is the only back control.
    // The module's own page links (rail, tabs, phone strip) replace rather than
    // push: moving between a module's pages is moving within one place.
    const winW = useWindowWidth();
    const isMobile = winW < 760;

    const [hoverRail, setHoverRail] = useState(false);
    // A page that supplies its own rail content keeps the rail open: its
    // sections are the menu, and a menu that hides on mouse-out is not one.
    // Pinning does the same by choice, and the choice follows you everywhere.
    const [railPinned, setRailPinned] = useRailPin();
    const [menu, setMenu] = useState(null);
    const [logsOpen, setLogsOpen] = useState(false);
    useFocusTarget(navigate);
    // On a tablet (1024px and under, or a touch screen up to 1366px: an iPad
    // on its side) the rail stays a strip of icons even when pinned open: its
    // labels would take a quarter of the screen. A computer with a mouse keeps
    // the person's choice at any width.
    const touchTablet = winW <= 1366 && typeof window !== 'undefined'
        && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
    const tablet = winW <= 1024 || touchTablet;
    const rail = railSlot || (railPinned && !tablet) || hoverRail;
    const [slotEl, setSlotEl] = useState(null);
    // Rail items with a sub-list (Projects → each project), open or shut.
    const [expanded, setExpanded] = useState({});
    const [notifs, setNotifs] = useState([]);
    const barRef = useRef(null);
    const notifBtnRef = useRef(null);
    const accountBtnRef = useRef(null);
    const mainRef = useRef(null);
    // Headline figures count up as they appear (theme/delight.js).
    useCountUp(mainRef);

    const assistant = useAssistant();
    const [aiHidden, setAiHidden] = useState(() => readFlag(AI_KEY));
    const showDock = workspace && !aiHidden && winW >= DOCK_MIN;
    const setAi = (hidden) => { setAiHidden(hidden); writeFlag(AI_KEY, hidden); };
    // On desktop a workspace's page carries its own heading, so the top bar's
    // title (the project's name) is a label rather than the page's h1, and the
    // search sits beside it.
    const pageHeads = workspace && !isMobile;
    // Pages as tabs under the bar instead of a rail (desktop; phones already
    // get their strip below).
    // With the pages in tabs, the rail is the hub's: every module, this one
    // lit. Those links push, so Back returns here from the module opened.
    const tabs = topNav && !isMobile;
    const TitleTag = pageHeads ? 'div' : 'h1';
    // A module with tabs names itself in the top bar; the page it is on is
    // the heading inside the card, over its one-line description and the tabs.
    const location = useLocation();
    const pageHead = tabs;
    const onItem = pageHead ? items.find((it) => it.active ?? !!matchPath(
        { path: (it.to || '/' + it.id).split('?')[0], end: !!it.end }, location.pathname)) : null;

    useEffect(() => {
        const read = () => setNotifs(documentStore.getNotifications() || []);
        read();
        const id = setInterval(read, 3000);
        return () => clearInterval(id);
    }, [activeOrg]);

    useEffect(() => {
        if (!menu) return undefined;
        const onDown = (e) => {
            if (barRef.current?.contains(e.target)) return;
            setMenu(null);
        };
        // Escape hands focus back to the button that opened the menu, so the
        // keyboard user continues from where they were.
        const trigger = menu === 'notifs' ? notifBtnRef.current : accountBtnRef.current;
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            setMenu(null);
            trigger?.focus();
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [menu]);

    // Opening a notification dismisses it and goes to the page it is about.
    const openNotif = (n) => {
        documentStore.deleteNotification(n.id);
        setNotifs(documentStore.getNotifications() || []);
        setMenu(null);
        const to = notifTarget(n);
        if (to) navigate(to);
    };
    const clearNotifs = async () => {
        if (!(await confirmDialog({ title: 'Clear notifications', message: 'Delete all notifications? This cannot be undone.', confirmLabel: 'Clear all' }))) return;
        documentStore.clearAllNotifications();
        setNotifs([]);
        notifBtnRef.current?.focus();
        setMenu(null);
    };

    const plan = getPlanConfig(activeOrg?.plan || DEFAULT_PLAN);
    const unread = notifs.filter((n) => !n.read).length;
    // The account is the company's: its name and initials, never a name
    // pulled from the sign-in email.
    const orgName = activeOrg?.company_name || activeOrg?.name || 'Workspace';
    const accountLabel = `Account: ${orgName}`
        + (profile.incomplete ? ` · company profile incomplete, ${profile.summary.toLowerCase()}` : '');


    const avatar = (size, radius) => (activeOrg?.logo_url ? (
        <img src={activeOrg.logo_url} alt="" style={{ width: size, height: size, borderRadius: radius, objectFit: 'cover', display: 'block' }} />
    ) : (
        <span style={{
            width: size, height: size, borderRadius: radius, background: t.selBg, color: t.selText,
            display: 'grid', placeItems: 'center', fontSize: size > 24 ? 12 : 11.5, fontWeight: 600,
        }}>{orgName.slice(0, 2).toUpperCase()}</span>
    ));

    /* The notification list and the account menu: under the top bar, or,
       in a workspace: beside the foot of the rail. */
    const notifPanel = (
        <>
            <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '7px 8px 7px 12px', borderBottom: '1px solid ' + t.lineSoft,
            }}>
                <h2 style={{ margin: 0, fontWeight: 600, fontSize: 12.5, color: t.text, flex: 1 }}>Notifications</h2>
                {unread > 0 && (
                    <span style={{ fontSize: 10.5, padding: '1px 5px', borderRadius: 4, background: t.selBg, color: t.selText }}>
                        {unread} new
                    </span>
                )}
                {notifs.length > 0 && (
                    <button type="button" className="edge-icon" onClick={clearNotifs} style={{
                        height: 26, padding: '0 8px', borderRadius: 6, cursor: 'pointer',
                        border: '1px solid transparent', background: 'transparent',
                        color: t.dim, fontFamily: MONO, fontSize: 12,
                    }}>Clear All</button>
                )}
            </div>
            {notifs.length === 0 ? (
                <div tabIndex={-1} style={{ padding: '22px 12px', textAlign: 'center', fontSize: 12, color: t.faint, outline: 'none' }}>Nothing new</div>
            ) : (
                <ul className="edge-scroll" aria-label="Recent notifications" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 320, overflowY: 'auto' }}>
                    {notifs.slice(0, 20).map((n, i) => (
                        <li key={n.id || i} style={{
                            borderBottom: i < Math.min(notifs.length, 20) - 1 ? '1px solid ' + t.lineSoft : 'none',
                        }}>
                            <button type="button" className="edge-row" onClick={() => openNotif(n)} style={{
                                display: 'block', width: '100%', textAlign: 'left', cursor: 'pointer',
                                padding: '9px 12px', background: 'transparent', border: 'none',
                                borderLeft: '2px solid ' + (n.read ? 'transparent' : t.text),
                                fontFamily: MONO,
                            }}>
                                <span style={{ display: 'block', fontSize: 12.5, color: t.text, marginBottom: 2 }}>
                                    {!n.read && <span style={SR_ONLY}>Unread: </span>}{n.title}
                                </span>
                                <span style={{ display: 'block', fontSize: 11.5, color: t.dim, lineHeight: 1.4 }}>{n.message}</span>
                                {n.created_at && (
                                    <span style={{ display: 'block', fontSize: 11, color: t.faint, marginTop: 3 }}>
                                        {new Date(n.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                                    </span>
                                )}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
    const accountPanel = (
        <>
            <div style={{ padding: '11px 12px', borderBottom: '1px solid ' + t.lineSoft }}>
                <div style={{ fontSize: 13, color: t.text, fontWeight: 500 }}>{orgName}</div>
                <div style={{ fontSize: 11, color: t.faint, marginTop: 2, wordBreak: 'break-all' }}>{user?.email || ''}</div>
            </div>
            <div style={{ padding: 4 }}>
                <PopRow
                    t={t} dot={profile.incomplete}
                    icon={<Building2 size={13} strokeWidth={1.8} />}
                    label={profile.incomplete ? 'Finish your profile' : 'Company profile'}
                    note={profile.incomplete ? profile.summary : undefined}
                    onClick={() => {
                        setMenu(null);
                        navigate(profile.next ? `/profile#${profile.next.section}` : '/profile');
                    }} />
                <PopRow t={t} icon={<UserIcon size={13} strokeWidth={1.8} />} label="My portal"
                    onClick={() => { setMenu(null); navigate('/me'); }} />
                <PopRow t={t} icon={<Check size={13} strokeWidth={1.8} />} label="Plans & billing" note={plan.displayName}
                    onClick={() => { setMenu(null); navigate('/pricing'); }} />
            </div>
            <div style={{ padding: 4, borderTop: '1px solid ' + t.lineSoft }}>
                <PopRow t={t} icon={<Lightbulb size={13} strokeWidth={1.8} />} label="Show page tips again"
                    onClick={() => { setMenu(null); resetGuides(); }} />
                <PopRow t={t} danger icon={<LogOut size={13} strokeWidth={1.8} />} label="Log out"
                    onClick={() => { setMenu(null); onLogout?.(); }} />
            </div>
        </>
    );

    return (
        <EdgeThemeContext.Provider value={theme}>
        <RailSlotContext.Provider value={railSlot && !isMobile ? slotEl : null}>
        <div className={'edge-shell' + (DELIGHT ? ' delight' : '')} data-edge-dark={isDark ? '1' : '0'} data-module={mod?.id || undefined} style={{
            width: '100%', height: '100%', minHeight: 0, display: 'flex', overflow: 'hidden',
            background: t.shell, fontFamily: MONO, color: t.text,
            WebkitFontSmoothing: 'antialiased',
        }}>
            <a href="#edge-main" className="edge-skip" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>
                Skip to content
            </a>
            {!isMobile && !noRail && (
                <RailIsland
                    t={rt} open={rail} label={(mod?.label || 'Module') + ' navigation'}
                    // A page-owned rail is always open, so hover does nothing.
                    onHover={railSlot ? undefined : setHoverRail}
                    widths={railSlot ? { open: RAIL_SLOT_W, shut: RAIL_SLOT_W } : { open: RAIL_OPEN_W, shut: RAIL_SHUT_W }}
                >
                    {/* The open/close control lives in the foot, with the account buttons,
                        so nothing sits beside the logo. */}
                    <RailHead>
                        {/* The hub's rail is headed by the mark (the way back is
                            then the arrow in the top bar); a module's by the way back. */}
                        {tabs ? <RailBrand open={rail} /> : <RailBack t={rt} open={rail} to={back.to} label={back.label} />}
                    </RailHead>
                    {/* Under the Opstead logo, the same line that sets AI apart from
                        Projects, lined up with it (the lists pad 8px each side). */}
                    {tabs && <div style={{ padding: '0 8px', flexShrink: 0 }}><RailSplit t={rt} above={2} below={8} /></div>}

                    {railSlot ? (
                        <div ref={setSlotEl} className="edge-scroll" style={{
                            flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '4px 9px 12px',
                        }} />
                    ) : tabs ? (
                        /* The hub's rail, as on the hub, this module lit. */
                        <RailList label="Modules">
                            {RAIL_IDS.map((id) => {
                                const m = MODULES.find((x) => x.id === id);
                                if (!m) return null;
                                const item = (
                                    <RailItem key={id} t={rt} open={rail} icon={m.icon} label={m.label}
                                        to={'/' + m.defaultPage} active={m.id === mod?.id} />
                                );
                                // A line sets Dashboard · Today · Workspace · AI apart from the rest.
                                if (id !== RAIL_SPLIT_AFTER) return item;
                                return [item, <RailSplit key="rail-split" t={rt} />];
                            })}
                            {/* Under Documents, a line and the pinned projects. */}
                            <RailPinnedProjects t={rt} open={rail} split={<RailSplit t={rt} />} />
                        </RailList>
                    ) : (<>
                    {/* Dashboard · Today · Workspace · AI stay at the top of the
                        rail on every page, a project's included. */}
                    <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column' }}>
                    <RailList label="Main">
                        {RAIL_IDS.slice(0, RAIL_IDS.indexOf(RAIL_SPLIT_AFTER) + 1).map((id) => {
                            const m = MODULES.find((x) => x.id === id);
                            if (!m) return null;
                            return (
                                <RailItem key={id} t={rt} open={rail} icon={m.icon} label={m.label}
                                    to={'/' + m.defaultPage} active={m.id === mod?.id} />
                            );
                        })}
                        {/* A heading follows, with its own room above. */}
                        <RailSplit t={rt} below={2} />
                    </RailList>
                    </div>
                    <RailList label={(mod?.label || 'Module') + ' pages'}>
                        {/* A workspace's page already carries its name in the heading;
                            a project still names its group, apart from the main items above. */}
                        {workspace
                            ? (railLabel ? <RailHeading t={rt} open={rail}>{railLabel}</RailHeading> : null)
                            : <RailHeading t={rt} open={rail}>{mod?.label || 'Module'}</RailHeading>}
                        {(items || []).map((it) => {
                            const link = (
                                <RailItem
                                    key={it.id} t={rt} open={rail} icon={it.icon} label={it.label}
                                    to={it.to || '/' + it.id} end={!!it.end} replace={!it.push} active={it.active}
                                />
                            );
                            if (!it.children) return link;
                            // A group holding the current page starts open (`it.open`).
                            const open = (expanded[it.id] ?? !!it.open) && rail;
                            const listId = 'edge-sub-' + it.id;
                            return (
                                <div key={it.id} style={{ flexShrink: 0 }}>
                                    <div style={{ position: 'relative' }}>
                                        {link}
                                        {rail && (
                                            <button type="button" className="ri-ibtn"
                                                aria-expanded={open} aria-controls={listId}
                                                aria-label={(open ? 'Hide ' : 'Show ') + it.label.toLowerCase() + ' list'}
                                                title={open ? 'Hide list' : 'Show list'}
                                                onClick={() => setExpanded((s) => ({ ...s, [it.id]: !open }))}
                                                style={{
                                                    position: 'absolute', right: 5, top: 5, width: 20, height: 20,
                                                    display: 'grid', placeItems: 'center', padding: 0, cursor: 'pointer',
                                                    borderRadius: 6, border: '1px solid transparent',
                                                    background: 'rgba(127,127,127,.12)', color: 'inherit',
                                                }}>
                                                <ChevronDown aria-hidden="true" size={13} strokeWidth={2} style={{
                                                    color: rt.dim, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .18s',
                                                }} />
                                            </button>
                                        )}
                                    </div>
                                    {open && (
                                        <ul id={listId} aria-label={it.label} className="edge-scroll" style={{
                                            listStyle: 'none', margin: '2px 0 6px 16px', padding: '0 0 0 8px',
                                            borderLeft: '1px solid ' + rt.lineStrong, maxHeight: 280, overflowY: 'auto',
                                        }}>
                                            {it.children.length === 0 && (
                                                <li style={{ fontSize: 12, color: rt.faint, padding: '6px 8px' }}>{it.emptyText || 'No projects yet'}</li>
                                            )}
                                            {it.children.map((c) => (
                                                <li key={c.id}>
                                                    <NavLink to={c.to} title={c.note ? `${c.note} · ${c.label}` : c.label}
                                                        className={({ isActive }) => 'ri-sub' + ((c.active ?? isActive) ? ' is-on' : '')}
                                                        aria-current={c.active === false ? false : 'page'}
                                                        style={({ isActive: routeActive }) => { const isActive = c.active ?? routeActive; return {
                                                            display: 'flex', flexDirection: 'column', gap: 1, marginBottom: 1,
                                                            padding: '5px 8px', borderRadius: 6, textDecoration: 'none',
                                                            fontSize: 12, color: isActive ? rt.accent : rt.dim, fontWeight: isActive ? 500 : 400,
                                                            background: isActive ? rt.accentSoft : 'transparent',
                                                        }; }}>
                                                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{titleCaseNode(c.label)}</span>
                                                        {c.note && <span style={{ fontSize: 11, color: rt.faint, whiteSpace: 'nowrap' }}>{c.note}</span>}
                                                    </NavLink>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            );
                        })}
                        {/* The pinned projects here too: inside a project, the
                            others are a click away, not back through the list. */}
                        <RailPinnedProjects t={rt} open={rail} split={<RailSplit t={rt} />} />
                    </RailList>
                    </>)}

                    {!railSlot && <RailSpacer />}

                    {/* Help & Support, above the plan card on every page. */}
                    {!railSlot && (
                        <div style={{ flexShrink: 0, paddingBottom: 6 }}>
                            <RailList label="Help">
                                <RailItem t={rt} open={rail} icon={LifeBuoy} label="Help & Support" to="/help" active={mod?.id === 'help'} />
                            </RailList>
                        </div>
                    )}

                    <RailPlanCard t={rt} open={rail} plan={plan} />
                    <RailFoot t={rt} open={rail}>
                        {!railSlot && rail && (
                            <RailPinButton t={rt} pinned={railPinned}
                                onToggle={() => { setRailPinned(!railPinned); setHoverRail(false); }} />
                        )}
                        <AccountBtns t={rt} profile={profile} onLogout={onLogout} />
                    </RailFoot>
                </RailIsland>
            )}

            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {/* ── top bar: on every page, a project's included ──────────── */}
                <header ref={barRef} style={{
                    display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 10, flexShrink: 0, zIndex: 40,
                    // On a desktop the bar sits on the canvas above the page card,
                    // as on the hub; a phone keeps a plain strip.
                    ...(isMobile
                        ? { padding: '8px 12px', height: 50, borderBottom: '1px solid ' + t.line, background: t.panel }
                        : { padding: noRail ? '0 12px' : '0 12px 0 4px', height: 52 }),
                }}>
                    {/* The page title on the left; a hub module's page also carries
                        the search on the right, by the theme and notifications. */}
                    {!tabs && (isMobile || noRail) && (
                        <Link to={back.to} aria-label={back.label} title={back.label} className={noRail && !isMobile ? 'edge-icon' : undefined}
                            style={noRail && !isMobile ? { ...iconBtn(t), marginLeft: -6 } : { color: t.dim, display: 'grid', placeItems: 'center', flexShrink: 0, width: 32, height: 32 }}>
                            <ArrowLeft aria-hidden="true" size={15} strokeWidth={1.8} />
                        </Link>
                    )}

                    <div style={{ minWidth: 0, ...((note || subtitle) && !isMobile && !pageHead ? { flex: '0 1 auto', maxWidth: 760 } : {}) }}>
                        <TitleTag style={{
                            margin: 0, fontSize: isMobile ? 15 : 17, fontWeight: 600,
                            letterSpacing: '-0.015em', color: t.text, lineHeight: 1.2,
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        }}>{titleCaseNode(pageHead ? (mod?.label || title) : title)}</TitleTag>
                        {/* Every page says what it is for in one short line: here, or
                            with a tabbed module, under the page's heading in the card. */}
                        {(note || subtitle) && !isMobile && !pageHead && (
                            <div style={{
                                fontSize: 11.5, color: t.faint, marginTop: 1,
                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            }}>{note || subtitle}</div>
                        )}
                    </div>

                    <div style={{ flex: 1 }} />

                    {(tabs || pageHeads) && <GlobalSearch t={t} width={tablet ? 260 : 400} align="right" />}

                    {actions}

                    {actions && <span aria-hidden="true" style={{ width: 1, height: 18, background: t.line, flexShrink: 0 }} />}

                    {/* Logs: what happened in the company, newest first, in a side panel. */}
                    <button type="button" className="edge-icon" title="Logs" aria-label="Logs" aria-haspopup="dialog"
                        onClick={() => setLogsOpen(true)} style={iconBtn(t, logsOpen)}>
                        <History aria-hidden="true" size={15} strokeWidth={1.8} />
                    </button>
                    {logsOpen && (
                        <Suspense fallback={null}>
                            <CompanyLogs t={t} onClose={() => setLogsOpen(false)} />
                        </Suspense>
                    )}

                    <button type="button" className="edge-icon"
                        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                        onClick={onToggleTheme} style={iconBtn(t)}>
                        {isDark ? <Sun aria-hidden="true" size={15} strokeWidth={1.8} /> : <Moon aria-hidden="true" size={15} strokeWidth={1.8} />}
                    </button>

                    <div style={{ position: 'relative', flexShrink: 0 }}>
                        <button type="button" className="edge-icon" title="Notifications" ref={notifBtnRef}
                            aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                            aria-expanded={menu === 'notifs'} aria-haspopup="true" aria-controls="edge-notif-panel"
                            onClick={() => setMenu((m) => (m === 'notifs' ? null : 'notifs'))}
                            style={iconBtn(t, menu === 'notifs')}>
                            <Bell aria-hidden="true" size={15} strokeWidth={1.8} />
                            {unread > 0 && (
                                <span aria-hidden="true" style={{
                                    position: 'absolute', top: 6, right: 6, width: 7, height: 7,
                                    borderRadius: 999, background: t.down, border: '2px solid ' + t.card,
                                }} />
                            )}
                        </button>
                        {menu === 'notifs' && (
                            <Pop t={t} width={318} id="edge-notif-panel" role="region" label="Notifications">{notifPanel}</Pop>
                        )}
                    </div>

                    <div style={{ position: 'relative', flexShrink: 0 }}>
                        <button type="button" className="edge-chip" ref={accountBtnRef}
                            aria-label={accountLabel}
                            aria-expanded={menu === 'account'} aria-haspopup="menu" aria-controls="edge-account-menu"
                            onClick={() => setMenu((m) => (m === 'account' ? null : 'account'))}
                            style={{
                                position: 'relative',
                                display: 'flex', alignItems: 'center', gap: 8,
                                height: 32, padding: '0 8px 0 3px', borderRadius: 999, cursor: 'pointer',
                                border: '1px solid ' + (menu === 'account' ? t.lineStrong : t.line),
                                background: t.card, boxShadow: t.highlight, fontFamily: MONO, transition: 'border-color .15s',
                            }}>
                            {avatar(24, 999)}
                            {!isMobile && (
                                <span title={orgName} style={{ fontSize: 12, color: t.text, fontWeight: 500, textAlign: 'left', maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{orgName}</span>
                            )}
                            <ChevronDown aria-hidden="true" size={12} strokeWidth={2} style={{
                                color: t.faint, flexShrink: 0,
                                transform: menu === 'account' ? 'rotate(180deg)' : 'none', transition: 'transform .18s',
                            }} />
                            {profile.incomplete && (
                                <span aria-hidden="true" style={{
                                    position: 'absolute', top: 0, left: 20,
                                    width: 8, height: 8, borderRadius: 999,
                                    background: t.down, border: '2px solid ' + t.card,
                                }} />
                            )}
                        </button>
                        {menu === 'account' && (
                            <Pop t={t} width={252} id="edge-account-menu" role="menu" label="Account">{accountPanel}</Pop>
                        )}
                    </div>
                </header>

                <div style={{
                    flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    background: t.panel,
                    ...(isMobile ? {} : {
                        margin: '0 ' + (noRail ? '8px 8px' : '8px 8px 0'), borderRadius: 12,
                        border: '1px solid ' + t.line,
                    }),
                }}>
                {pageHead && (
                    <div className="edge-pagehead" style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12, flexShrink: 0,
                        padding: '16px 20px 10px', borderBottom: '1px solid ' + t.line,
                    }}>
                        {/* The page (the lit tab, or the page reached from one) and what it is for. */}
                        <div style={{ minWidth: 0, maxWidth: '100%' }}>
                            <h2 style={{
                                margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em',
                                color: t.text, lineHeight: 1.25, overflowWrap: 'anywhere',
                            }}>{titleCaseNode(heading || (onItem ? onItem.label : title))}</h2>
                            {(note || subtitle) && (
                                <div style={{ fontSize: 12, color: t.faint, marginTop: 3 }}>{note || subtitle}</div>
                            )}
                        </div>
                        {/* A module of one page (Today, AI) has no tabs to show. */}
                        {(items || []).length > 1 && (
                        <nav aria-label={(mod?.label || 'Module') + ' pages'} className="edge-scroll edge-mobnav" style={{
                            display: 'inline-flex', gap: 2, padding: 2, minWidth: 0, maxWidth: '100%', overflowX: 'auto',
                            border: '1px solid ' + t.line, borderRadius: 8, background: t.panelAlt,
                        }}>
                            {items.map((it) => (
                                <NavLink key={it.id} to={it.to || '/' + it.id} end={!!it.end} replace className="edge-tab"
                                    aria-current={it.active === false ? false : undefined}
                                    style={({ isActive: routeActive }) => { const isActive = it.active ?? routeActive; return {
                                        display: 'inline-flex', alignItems: 'center', minHeight: 26, padding: '0 10px',
                                        borderRadius: 6, whiteSpace: 'nowrap', textDecoration: 'none', fontSize: 12.5, fontWeight: 600,
                                        color: isActive ? t.softText : t.dim,
                                        background: isActive ? t.soft : 'transparent',
                                        boxShadow: 'none',
                                        transition: 'color .14s, background .14s',
                                    }; }}>{titleCaseNode(it.label)}</NavLink>
                            ))}
                        </nav>
                        )}
                    </div>
                )}

                {isMobile && (items || []).length > 1 && (
                    <nav aria-label={(mod?.label || 'Module') + ' pages'} className="edge-scroll edge-mobnav" style={{
                        display: 'flex', gap: 4, padding: '6px 10px', overflowX: 'auto', flexShrink: 0,
                        borderBottom: '1px solid ' + t.line,
                    }}>
                        {items.map((it) => (
                            <NavLink key={it.id} to={it.to || '/' + it.id} end={!!it.end} replace className="edge-navitem"
                                aria-current={it.active === false ? false : undefined}
                                style={({ isActive: routeActive }) => { const isActive = it.active ?? routeActive; return {
                                display: 'inline-flex', alignItems: 'center', height: 30, padding: '0 10px',
                                borderRadius: 7, whiteSpace: 'nowrap', textDecoration: 'none', fontSize: 12.5, fontWeight: 600,
                                color: isActive ? t.softText : t.dim,
                                background: isActive ? t.soft : 'transparent',
                                boxShadow: 'none',
                            }; }}>{titleCaseNode(it.label)}</NavLink>
                        ))}
                    </nav>
                )}

                {/* The page's tip (components/guide), under its heading, until dismissed. */}
                {guide && <div style={{ padding: isMobile ? '12px 12px 0' : '16px 20px 0', flexShrink: 0 }}>{guide}</div>}

                {/* ── page body ───────────────────────────────────────────── */}
                <main
                    id="edge-main" ref={mainRef} tabIndex={-1}
                    className={flush ? '' : 'edge-scroll'}
                    style={{
                        flex: 1, minHeight: 0, outline: 'none',
                        overflow: flush ? 'hidden' : 'auto',
                        padding: flush ? 0 : (isMobile ? 12 : 20),
                    }}
                >
                    {children}
                </main>
                </div>

                {isMobile && <MobileNav t={t} active={mod?.id} />}
            </div>

            {/* ── EdgeAI, docked as on the hub ─────────────────────────── */}
            {showDock && (
                <Copilot
                    variant="dock" theme={theme}
                    onExpand={() => assistant.setOpen(true)}
                    onHide={() => setAi(true)}
                />
            )}

            <ShellStyle t={t} />
        </div>
        </RailSlotContext.Provider>
        </EdgeThemeContext.Provider>
    );
}

/** Where a notification leads. */
function notifTarget(n) {
    if (n.type === 'quotation_accepted' && n.financial_doc_id) {
        return `/projects/new?fromQuotation=${n.financial_doc_id}`;
    }
    if (n.project_id) return `/projects/${projectRef(n.project_id)}`;
    switch (n.type) {
        case 'deadline_watch':
            return '/ai?agent=deadline_watch';
        case 'operations_monitor':
        case 'deal_intelligence':
        case 'business_intelligence':
            return `/ai?agent=${n.type}`;
        case 'offer_signed':
        case 'role_change_acknowledged':
        case 'termination_acknowledged':
            return '/company/recruitment-tracker';
        case 'document_declined':
            return n.document_id?.startsWith('OL') ? '/company/recruitment-tracker' : null;
        case 'quotation_accepted':
        case 'quotation_sent':
        case 'revision_requested':
            return '/clients/billing/quotations';
        case 'payment_submitted':
            return '/clients/billing/invoices';
        case 'order_confirmed':
        case 'advance_submitted':
            return '/clients/billing/proforma';
        default:
            return null;
    }
}

/* The line between Dashboard · Today · Workspace · AI and the module's own
   pages (and above the pinned projects): 2px in the rail's muted text colour,
   so it reads clearly on the navy rail, where the hairline colours did not. */
function RailSplit({ t, above = 10, below = 10 }) {
    return (
        // A 2px border, not a 2px-tall fill: on a scaled screen (125%, 150%) a fill
        // lands on part pixels and each line came out a different thickness;
        // a border is always snapped to the same whole number of pixels.
        <div role="separator" aria-hidden="true" style={{
            height: 0, flexShrink: 0, margin: `${above}px 9px ${below}px`,
            borderTop: `2px solid ${t.faint || t.lineStrong || t.line}`, opacity: 0.55,
        }} />
    );
}

function iconBtn(t, active) {
    return {
        width: 32, height: 32, display: 'grid', placeItems: 'center', position: 'relative',
        border: '1px solid ' + (active ? t.lineStrong : t.line),
        background: active ? t.panelAlt : t.card,
        color: active ? t.text : t.dim,
        borderRadius: 8, cursor: 'pointer', padding: 0, flexShrink: 0,
        transition: 'color .15s, border-color .15s, background .15s',
    };
}

const SR_ONLY = {
    position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
    overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
};

/* A popover under the top bar. Focus lands on its first control when it opens;
   in a menu the arrow keys, Home and End move between the items. */
function Pop({ t, children, width = 260, id, role, label, at }) {
    const ref = useRef(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const first = el.querySelector('[role="menuitem"], button, a[href], [tabindex]');
        first?.focus({ preventScroll: true });
    }, []);
    const onKeyDown = role === 'menu' ? (e) => {
        const items = Array.from(ref.current?.querySelectorAll('[role="menuitem"]') || []);
        if (items.length === 0) return;
        const i = items.indexOf(document.activeElement);
        let n = null;
        if (e.key === 'ArrowDown') n = (i + 1) % items.length;
        else if (e.key === 'ArrowUp') n = (i - 1 + items.length) % items.length;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = items.length - 1;
        if (n === null) return;
        e.preventDefault();
        items[n].focus();
    } : undefined;
    return (
        <div ref={ref} id={id} role={role} aria-label={label} onKeyDown={onKeyDown} style={{
            // `at`: fixed beside the rail, which clips its own overflow.
            ...(at ? { position: 'fixed', ...at } : { position: 'absolute', top: 'calc(100% + 9px)', right: 0 }),
            width, maxWidth: 'calc(100vw - 24px)', zIndex: 90,
            background: t.panel, border: '1px solid ' + t.lineStrong,
            borderRadius: 10, boxShadow: t.shadow, overflow: 'hidden',
            animation: 'edgePop .14s cubic-bezier(.16,1,.3,1)',
        }}>{children}</div>
    );
}

/* The scoped stylesheet. Everything here is namespaced under .edge-shell.

   The --edge-* variables are the palette as CSS, for edgeBridge.css; the legacy
   variables below are the ones index.css paints the older pages with, pointed
   at the same palette so those pages follow the shell's theme and toggle. */
function ShellStyle({ t }) {
    return (
        <style>{`
            .edge-shell {
                --edge-shell: ${t.shell}; --edge-panel: ${t.panel}; --edge-panel-alt: ${t.panelAlt};
                --edge-raised: ${t.raised}; --edge-line: ${t.line}; --edge-line-soft: ${t.lineSoft};
                --edge-line-strong: ${t.lineStrong}; --edge-text: ${t.text}; --edge-dim: ${t.dim};
                --edge-faint: ${t.faint}; --edge-ghost: ${t.ghost}; --edge-up: ${t.up}; --edge-down: ${t.down};
                --edge-sel-bg: ${t.selBg}; --edge-sel-text: ${t.selText}; --edge-shadow: ${t.shadow};
                --edge-card: ${t.card}; --edge-accent: ${t.accent}; --edge-accent-btn: ${t.accentBtn};
                --edge-accent-soft: ${t.accentSoft}; --edge-on-accent: ${t.onAccent}; --edge-hi: ${t.highlight};
                --edge-navy: ${t.navy}; --edge-teal: ${t.teal}; --edge-on-teal: ${t.onTeal}; --edge-teal-soft: ${t.tealSoft};
                --edge-soft: ${t.soft}; --edge-soft-hover: ${t.softHover}; --edge-soft-text: ${t.softText};
                --edge-overlay: ${t.isDark ? 'rgba(0,0,0,.62)' : 'rgba(20,41,62,.34)'};
                --edge-mono: ${MONO};

                --font-main: ${MONO}; --font-display: ${MONO};
                --background: ${t.panel}; --surface: ${t.card}; --surface-hover: ${t.panelAlt};
                --accent: ${t.accent}; --accent-muted: ${t.dim}; --accent-glow: transparent;
                --border: ${t.line};
                --bg-base: ${t.panel}; --bg-elevated: ${t.card}; --bg-raised: ${t.panelAlt};
                --bg-overlay: ${t.raised}; --bg-sunken: ${t.panelAlt};
                --border-subtle: ${t.lineSoft}; --border-default: ${t.line}; --border-strong: ${t.lineStrong};
                --text-primary: ${t.text}; --text-secondary: ${t.dim}; --text-tertiary: ${t.faint}; --text-muted: ${t.faint};
                --shadow-xs: none; --shadow-sm: none; --shadow-md: ${t.shadow}; --shadow-lg: ${t.shadow}; --shadow-xl: ${t.shadow};
                --card-shadow: none; --card-shadow-hover: none;
                --focus-ring: 0 0 0 2px ${t.accent};
                --chart-tooltip-bg: ${t.card}; --chart-tooltip-border: ${t.lineStrong}; --chart-tooltip-text: ${t.text};
                --chart-axis-text: ${t.faint}; --chart-grid: ${t.lineSoft};
                --btn-accent-bg: ${t.accentBtn}; --btn-accent-text: ${t.onAccent}; --btn-accent-shadow: none;
                --overlay-bg: ${t.isDark ? 'rgba(0,0,0,.62)' : 'rgba(20,41,62,.34)'};
                --num-badge-bg: ${t.panelAlt}; --toggle-active-dot: ${t.panel};
                --blue: ${t.accent}; --blue-hover: ${t.accent}; --blue-fill: ${t.accentBtn}; --on-blue: ${t.onAccent}; --blue-muted: ${t.accentSoft}; --blue-border: ${t.accent};
                --gold: ${t.text}; --gold-muted: ${t.panelAlt};
                --success: ${t.up}; --success-muted: ${t.isDark ? 'rgba(74,222,128,.10)' : 'rgba(21,128,61,.08)'};
                --error: ${t.down}; --error-muted: ${t.isDark ? 'rgba(248,113,113,.10)' : 'rgba(185,28,28,.07)'};
                --scrollbar-thumb: ${t.lineStrong}; --scrollbar-thumb-hover: ${t.ghost};
            }
            .edge-shell .edge-scroll::-webkit-scrollbar-thumb {
                background: ${t.lineStrong}; background-clip: content-box;
            }
            .edge-shell .edge-icon:hover { color: ${t.text} !important; border-color: ${t.lineStrong} !important; background: ${t.panelAlt} !important; }
            .edge-shell .edge-chip:hover { border-color: ${t.lineStrong} !important; }
            .edge-shell .edge-row:hover { background: ${t.panelAlt}; }
            .edge-shell .edge-navitem { transition: background .15s, box-shadow .15s, color .15s; }
            .edge-shell .edge-navitem:hover {
                color: ${t.text} !important;
                background: ${t.panelAlt} !important;
                box-shadow: ${t.isDark ? '0 1px 3px rgba(0,0,0,.35)' : '0 1px 3px rgba(0,0,0,.08)'} !important;
            }
            .edge-shell .edge-navitem:active { box-shadow: none !important; }
            .edge-shell .edge-tab:hover { color: ${t.text} !important; }
            .edge-shell ::selection { background: ${t.accentBtn}; color: ${t.onAccent}; }
            .edge-shell :focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
            .edge-shell .edge-skip {
                position: absolute; left: 12px; top: -60px; z-index: 1000;
                padding: 8px 12px; border-radius: 7px; font-size: 11.5px;
                background: ${t.accentBtn}; color: ${t.onAccent}; text-decoration: none;
            }
            .edge-shell .edge-skip:focus { top: 10px; }
            .edge-shell [data-focus], .edge-shell [data-focus] > td { transition: background-color .8s ease; }
            .edge-shell .focus-flash, .edge-shell .focus-flash > td { background-color: ${t.accentSoft} !important; transition: none; }
            .edge-shell .edge-mobnav { scrollbar-width: none; }
            .edge-shell .edge-mobnav::-webkit-scrollbar { display: none; }
            @media (prefers-reduced-motion: reduce) {
                .edge-shell *, .edge-shell *::before, .edge-shell *::after {
                    animation-duration: .01ms !important; transition-duration: .01ms !important;
                    scroll-behavior: auto !important;
                }
            }
            @keyframes edgePop {
                from { opacity: 0; transform: translateY(-4px); }
                to   { opacity: 1; transform: none; }
            }
        `}</style>
    );
}
