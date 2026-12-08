import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Pencil, History as HistoryIcon, CalendarDays, Paperclip, Link2, CalendarClock, ExternalLink, CalendarCheck, Lightbulb } from 'lucide-react';
import {
    Panel, Row, Btn, Seg, Select, Table, Td, Empty, Muted, Modal, Input, Textarea, Status, ConfirmBtn, Toolbar, TableTitle,
} from '../../ui/edge';
import { useT } from '../../ui/edgeUtils';
import { titleCase } from '../../../utils/titleCase';
import { fmtDate } from '../../financial/financeHooks';
import { useToast } from '../../shared/Toast';
import { orgStore } from '../../../services/orgStore';
import {
    PLATFORMS, POST_STATUSES, postStatusesFor, postStatusOf, platformOf, monthGrid, dayKey, dayOf, timeOf, toLocalInput, fromLocalInput, socialError,
    webLink, monthLabel, captionFit,
} from './socialModel';
import { useProjectRows, useSocialAccess } from './socialHooks';
import { PlatformChips, PlatformTag, PlatformBadge, Gap, FormError } from './socialUi';
import PostCard from './PostCard';

/* ══════════════════════════════════════════════════════════════════════════
   Social › Content Calendar: every post of the project on one calendar, all
   platforms together, with the platforms as a filter. A post goes through
   idea → draft → internal review → client approval → scheduled → published.
   Ideas without a date wait in the list under the calendar. Board lays
   every post out as a card in a column per status; dragging a card to
   another column moves it along. All three keep to the month picked (the
   board adds the posts with no date yet). History, a page of its own
   behind its button, lists what went out in the last 3, 6 or 12 months,
   month by month, and on which platforms. A post opens as a summary; Edit
   opens its form.
   ══════════════════════════════════════════════════════════════════════════ */

const MAX_IN_DAY = 3;
const VIEW_KEY = 'opstead.social.calendarView';
const VIEWS = ['month', 'board', 'list'];
const savedView = () => { try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.includes(v) ? v : null; } catch { return null; } };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function useNarrow(limit = 760) {
    const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < limit);
    useEffect(() => {
        const fn = () => setNarrow(window.innerWidth < limit);
        window.addEventListener('resize', fn);
        return () => window.removeEventListener('resize', fn);
    }, [limit]);
    return narrow;
}

export default function ContentCalendar({ project }) {
    const t = useT();
    const narrow = useNarrow();
    const posts = useProjectRows('social_posts', project.id);
    const campaigns = useProjectRows('social_campaigns', project.id);
    const access = useSocialAccess(project);

    const now = new Date();
    const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
    const [view, setViewState] = useState(() => savedView() || (narrow ? 'list' : 'month'));
    const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private window */ } };
    const board = view === 'board';
    // History is its own page, over the calendar's views; its period is 3, 6 or 12 months.
    const [history, setHistory] = useState(false);
    const [range, setRange] = useState('3');
    const [platforms, setPlatforms] = useState([]);
    const [status, setStatus] = useState('');
    const [editing, setEditing] = useState(null);

    const shown = useMemo(() => posts.filter((p) => (!platforms.length || p.platforms.some((x) => platforms.includes(x)))
        && (!status || p.status === status)), [posts, platforms, status]);
    const dated = shown.filter((p) => p.scheduled_at);
    const undated = shown.filter((p) => !p.scheduled_at);
    const byDay = useMemo(() => {
        const map = {};
        dated.forEach((p) => { (map[dayOf(p.scheduled_at)] ||= []).push(p); });
        Object.values(map).forEach((list) => list.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)));
        return map;
    }, [dated]);

    const monthStart = new Date(cursor.y, cursor.m, 1);
    const monthName = monthStart.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const inMonth = dated.filter((p) => {
        const d = new Date(p.scheduled_at);
        return d.getFullYear() === cursor.y && d.getMonth() === cursor.m;
    }).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    const step = (n) => setCursor(({ y, m }) => {
        const d = new Date(y, m + n, 1);
        return { y: d.getFullYear(), m: d.getMonth() };
    });
    const today = dayKey(now);

    const newPost = (day) => setEditing({
        project_id: project.id, status: day ? 'draft' : 'idea', platforms: platforms.length ? platforms : [],
        scheduled_at: day ? fromLocalInput(`${day}T10:00`) : null,
    });
    const campaignById = useMemo(() => Object.fromEntries(campaigns.map((c) => [c.id, c])), [campaigns]);
    const statuses = postStatusesFor(project, posts.map((p) => p.status));

    return (
        <div className="soc-page" style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <Toolbar right={(
                <Row gap={8}>
                    {history
                        ? <Btn onClick={() => setHistory(false)}><CalendarDays size={14} aria-hidden="true" /> Calendar</Btn>
                        : <Btn onClick={() => setHistory(true)}><HistoryIcon size={14} aria-hidden="true" /> History</Btn>}
                    {access.edit && <Btn primary onClick={() => newPost(null)}>New post</Btn>}
                </Row>
            )}>
                {history ? (
                    <>
                        <span style={{ fontSize: 13, fontWeight: 600, color: t.text }}>History</span>
                        <Seg label="Period" value={range} onChange={setRange} options={RANGES} />
                    </>
                ) : <>
                    <Row gap={4}>
                        <Btn size="sm" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={15} /></Btn>
                        <span style={{ minWidth: 128, textAlign: 'center', fontSize: 13, fontWeight: 600, color: t.text }}>{monthName}</span>
                        <Btn size="sm" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={15} /></Btn>
                    </Row>
                    <Btn size="sm" onClick={() => setCursor({ y: now.getFullYear(), m: now.getMonth() })}>Today</Btn>
                    <Seg label="View" value={view} onChange={setView} options={[{ id: 'month', label: 'Month' }, { id: 'board', label: 'Board' }, { id: 'list', label: 'List' }]} />
                    <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 168 }}>
                        <option value="">Every status</option>
                        {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                </>}
            </Toolbar>
            <PlatformChips label="Show platforms" allLabel="All platforms" value={platforms} onChange={setPlatforms} />

            {history ? (
                <History posts={posts.filter((p) => !platforms.length || p.platforms.some((x) => platforms.includes(x)))}
                    platforms={platforms} range={range} onOpen={setEditing} />
            ) : board ? (
                <Board posts={[...inMonth, ...undated]} only={status} statuses={statuses}
                    campaignById={campaignById} access={access} onOpen={setEditing}
                    onNew={(st) => setEditing({ project_id: project.id, status: st, platforms: platforms.length ? platforms : [], scheduled_at: null })} />
            ) : view === 'month' ? (
                <Panel>
                    <div className="edge-scroll" style={{ overflowX: 'auto' }}>
                        <div style={{ minWidth: 700 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderBottom: '1px solid ' + t.line }}>
                                {WEEKDAYS.map((d) => (
                                    <div key={d} style={{ padding: '8px 10px', fontSize: 11.5, fontWeight: 600, color: t.faint }}>{d}</div>
                                ))}
                            </div>
                            {monthGrid(cursor.y, cursor.m).map((week) => (
                                <div key={dayKey(week[0])} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
                                    {week.map((d, i) => {
                                        const key = dayKey(d);
                                        const list = byDay[key] || [];
                                        const other = d.getMonth() !== cursor.m;
                                        return (
                                            <div key={key}
                                                onClick={access.edit ? () => newPost(key) : undefined}
                                                title={access.edit ? 'Add a post on this day' : undefined}
                                                style={{
                                                    minHeight: 108, padding: 6, minWidth: 0,
                                                    borderRight: i < 6 ? '1px solid ' + t.line : 'none', borderBottom: '1px solid ' + t.line,
                                                    background: other ? t.panelAlt : 'transparent', cursor: access.edit ? 'pointer' : 'default',
                                                }}>
                                                <div style={{
                                                    display: 'inline-grid', placeItems: 'center', minWidth: 22, height: 22, borderRadius: 99, padding: '0 4px',
                                                    fontSize: 12, fontWeight: key === today ? 700 : 500, marginBottom: 4,
                                                    color: key === today ? t.softText : other ? t.ghost : t.dim,
                                                    background: key === today ? t.soft : 'transparent',
                                                }}>{d.getDate()}</div>
                                                <div style={{ display: 'grid', gap: 3 }}>
                                                    {list.slice(0, MAX_IN_DAY).map((p) => (
                                                        <PostChip key={p.id} post={p} onOpen={(e) => { e.stopPropagation(); setEditing(p); }} />
                                                    ))}
                                                    {list.length > MAX_IN_DAY && (
                                                        <button type="button" onClick={(e) => { e.stopPropagation(); setView('list'); }}
                                                            style={{ all: 'unset', cursor: 'pointer', fontSize: 11, color: t.faint, padding: '0 4px' }}>
                                                            +{list.length - MAX_IN_DAY} more
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                </Panel>
            ) : (
                inMonth.length === 0 ? (
                    <Panel>
                        <Empty icon={CalendarDays} action={access.edit && <Btn primary onClick={() => newPost(dayKey(monthStart > now ? monthStart : now))}>Plan a post</Btn>}>
                            Nothing planned for {monthName}{platforms.length || status ? ' with these filters' : ''}.
                        </Empty>
                    </Panel>
                ) : (
                    <PostTable posts={inMonth} statuses={statuses} campaignById={campaignById} access={access} onOpen={setEditing} dated
                        lead={<TableTitle note={`${inMonth.length}`}>{`Posts in ${monthName}`}</TableTitle>} />
                )
            )}

            {history || board ? null : undated.length === 0 ? (
                <Panel title="Ideas and unscheduled posts" actions={access.edit && <Btn size="sm" onClick={() => newPost(null)}>Add idea</Btn>}>
                    <Empty icon={Lightbulb}>No ideas waiting. Jot one down here and give it a date when it is ready.</Empty>
                </Panel>
            ) : (
                <PostTable posts={undated} statuses={statuses} campaignById={campaignById} access={access} onOpen={setEditing}
                    lead={<TableTitle note={`${undated.length}`}>Ideas and unscheduled posts</TableTitle>}
                    actions={access.edit && <Btn onClick={() => newPost(null)}>Add idea</Btn>} />
            )}

            {editing && <PostSheet project={project} post={editing} campaigns={campaigns} access={access} onClose={() => setEditing(null)} />}
        </div>
    );
}

/** One post on the calendar: time, title, platform dots, with the status as its edge colour. */
function PostChip({ post, onOpen }) {
    const t = useT();
    const st = postStatusOf(post.status);
    const edge = st.tone === 'up' ? t.up : st.tone === 'accent' ? t.accent : st.tone === 'warn' ? (t.isDark ? '#e0a020' : '#c27c00') : t.ghost;
    return (
        <button type="button" onClick={onOpen}
            title={[`${post.title} · ${st.label}`, post.platforms.map((x) => platformOf(x).label).join(', '), post.caption && post.caption.slice(0, 140)].filter(Boolean).join('\n')} style={{
            all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, minWidth: 0,
            padding: '3px 6px', borderRadius: 6, fontSize: 11.5, color: t.text,
            background: t.card, border: '1px solid ' + t.line, borderLeft: `3px solid ${edge}`,
        }}>
            <span style={{ color: t.faint, flexShrink: 0 }}>{timeOf(post.scheduled_at)}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.title}</span>
            <span style={{ display: 'inline-flex', gap: 2, flexShrink: 0 }}>
                {post.platforms.slice(0, 3).map((x) => <PlatformBadge key={x} id={x} size={16} />)}
                {post.platforms.length > 3 && <span style={{ fontSize: 10.5, color: t.faint, alignSelf: 'center' }}>+{post.platforms.length - 3}</span>}
            </span>
        </button>
    );
}

/**
 * The board: a column per status, soonest first (published: newest first).
 * Dragging a card to another column moves the post; one that needs a date
 * or a platform there opens for them instead.
 */
function Board({ posts, only, statuses, campaignById, access, onOpen, onNew }) {
    const t = useT();
    const toast = useToast();
    const [drag, setDrag] = useState(null);      // the post being dragged
    const [over, setOver] = useState(null);      // the column under it
    const [allPublished, setAllPublished] = useState(false);
    const columns = useMemo(() => statuses.filter((s) => !only || s.id === only).map((s) => {
        const list = posts.filter((p) => p.status === s.id).sort((a, b) => (s.id === 'published'
            ? String(b.scheduled_at || b.published_at || '').localeCompare(String(a.scheduled_at || a.published_at || ''))
            : String(a.scheduled_at || '9').localeCompare(String(b.scheduled_at || '9'))));
        return { ...s, list };
    }), [posts, only, statuses]);

    const move = async (post, status) => {
        if (!post || post.status === status) return;
        const needsDate = ['scheduled', 'published'].includes(status) && !post.scheduled_at;
        const needsPlatform = status !== 'idea' && !post.platforms.length;
        if (needsDate || needsPlatform) {
            toast(needsDate ? 'Give it a date and time first.' : 'Pick its platforms first.', 'error');
            onOpen({ ...post, status, _edit: true });
            return;
        }
        try {
            await orgStore.updateItem('social_posts', post.id, { status });
            toast(`Moved to ${postStatusOf(status).label}`, 'success');
        } catch (e) { toast(socialError(e), 'error'); }
    };
    const tone = (s) => (s.tone === 'up' ? t.up : s.tone === 'accent' ? t.accent : s.tone === 'warn' ? (t.isDark ? '#e0a020' : '#c27c00') : t.ghost);

    return (
        // minWidth 0: in the page's grid the box may shrink, so the columns scroll inside it, not the page.
        <div className="edge-scroll" style={{ position: 'relative', overflowX: 'auto', paddingBottom: 4, minWidth: 0, maxWidth: '100%' }}>
            <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(260px, 1fr)', gap: 12, alignItems: 'start' }}>
                {columns.map((c) => {
                    const cut = c.id === 'published' && !allPublished ? 12 : Infinity;
                    const hot = over === c.id && drag && drag.status !== c.id;
                    return (
                        <section key={c.id} aria-label={`${c.label}, ${c.list.length}`}
                            onDragOver={access.edit ? (e) => { e.preventDefault(); if (over !== c.id) setOver(c.id); } : undefined}
                            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
                            onDrop={access.edit ? (e) => { e.preventDefault(); setOver(null); move(drag, c.id); setDrag(null); } : undefined}
                            style={{
                                minWidth: 0, borderRadius: 12, padding: 10, display: 'grid', gap: 8,
                                background: hot ? t.soft : t.panelAlt, border: '1px solid ' + (hot ? t.accent : t.line),
                                transition: 'background .12s ease, border-color .12s ease',
                            }}>
                            <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 4px', minHeight: 28 }}>
                                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: tone(c) }} />
                                <span style={{ fontSize: 12.5, fontWeight: 650, color: t.text }}>{titleCase(c.label)}</span>
                                <span style={{ fontSize: 11.5, fontWeight: 600, color: t.faint, background: t.card, border: '1px solid ' + t.line, borderRadius: 99, padding: '0 7px' }}>{c.list.length}</span>
                                <span style={{ flex: 1 }} />
                                {access.edit && c.id !== 'published' && (
                                    <Btn size="sm" onClick={() => onNew(c.id)} aria-label={`New post in ${c.label}`} title="New post"><Plus size={13} /></Btn>
                                )}
                            </header>
                            {c.list.length === 0 ? (
                                <div style={{ fontSize: 11.5, color: t.faint, textAlign: 'center', padding: '18px 8px', border: '1px dashed ' + t.line, borderRadius: 10 }}>
                                    {access.edit ? 'Drop a post here' : 'Nothing here'}
                                </div>
                            ) : c.list.slice(0, cut).map((p) => (
                                <PostCard key={p.id} post={p} owner={access.empById.get(p.owner_id)?.name}
                                    campaign={campaignById[p.campaign_id]?.name} onOpen={() => onOpen(p)}
                                    draggable={access.edit} dragging={drag?.id === p.id}
                                    onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); setDrag(p); }}
                                    onDragEnd={() => { setDrag(null); setOver(null); }} />
                            ))}
                            {c.list.length > cut && (
                                <Btn size="sm" onClick={() => setAllPublished(true)}>Show {c.list.length - cut} older</Btn>
                            )}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}

const RANGES = [{ id: '3', label: '3 Months' }, { id: '6', label: '6 Months' }, { id: '12', label: '12 Months' }];
const rangeLabel = (id) => RANGES.find((r) => r.id === id).label.toLowerCase();

/**
 * What went out: posts published, or scheduled for a time now past, in the
 * last few months, newest first, a section a month, with how many went to
 * each platform. A past scheduled post not marked published is said so.
 */
function History({ posts, platforms, range, onOpen }) {
    const t = useT();
    const [now] = useState(() => new Date());
    const since = new Date(now.getFullYear(), now.getMonth() - (Number(range) - 1), 1);
    const when = (p) => p.scheduled_at || p.published_at;
    const went = posts.filter((p) => {
        const at = when(p);
        if (!at) return false;
        const d = new Date(at);
        if (d < since || d > now) return false;
        return p.status === 'published' || p.status === 'scheduled';
    }).sort((a, b) => String(when(b)).localeCompare(String(when(a))));

    const months = [];
    went.forEach((p) => {
        const d = new Date(when(p));
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
        let m = months[months.length - 1];
        if (!m || m.key !== key) { m = { key, posts: [] }; months.push(m); }
        m.posts.push(p);
    });
    const perPlatform = (list) => {
        const c = {};
        list.forEach((p) => p.platforms.forEach((x) => { if (!platforms.length || platforms.includes(x)) c[x] = (c[x] || 0) + 1; }));
        return PLATFORMS.map((x) => [x.id, c[x.id] || 0]).filter(([, n]) => n);
    };
    const totals = perPlatform(went);
    const tag = (id, n, size = 20) => (
        <span key={id} title={`${platformOf(id).label}: ${n}`} style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 3px', borderRadius: 99,
            background: t.card, border: '1px solid ' + t.line, fontSize: 12, color: t.dim, whiteSpace: 'nowrap',
        }}>
            <PlatformBadge id={id} size={size} />{platformOf(id).label}<b style={{ color: t.text, fontWeight: 700 }}>{n}</b>
        </span>
    );

    return (
        <div className="soc-page" style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <Panel>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: 14 }}>
                    <div style={{ minWidth: 150 }}>
                        <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', color: t.text, lineHeight: 1.1 }}>{went.length}</div>
                        <div style={{ fontSize: 12, color: t.faint }}>post{went.length === 1 ? '' : 's'} went out in the last {rangeLabel(range)}</div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, flex: 1, minWidth: 0 }}>{totals.map(([id, n]) => tag(id, n))}</div>
                </div>
            </Panel>
            {months.length === 0 ? (
                <Panel><Empty icon={CalendarCheck}>Nothing went out in the last {rangeLabel(range)}{platforms.length ? ' on these platforms' : ''}. Posts marked Published, or Scheduled for a time now past, show here.</Empty></Panel>
            ) : months.map((m) => (
                <Panel key={m.key} title={monthLabel(m.key)} note={`${m.posts.length} post${m.posts.length === 1 ? '' : 's'}`}
                    actions={<div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end' }}>{perPlatform(m.posts).map(([id, n]) => tag(id, n, 16))}</div>}>
                    {m.posts.map((p, i) => {
                        const d = new Date(when(p));
                        const live = webLink(p.post_url);
                        return (
                            <div key={p.id} role="button" tabIndex={0} onClick={() => onOpen(p)}
                                onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(p); } }}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', minWidth: 0, cursor: 'pointer',
                                    borderTop: i ? '1px solid ' + t.line : 'none', flexWrap: 'wrap',
                                }}>
                                <div style={{ width: 52, flexShrink: 0, textAlign: 'center', borderRadius: 10, padding: '4px 0', background: t.panelAlt, border: '1px solid ' + t.line }}>
                                    <div style={{ fontSize: 17, fontWeight: 700, color: t.text, lineHeight: 1.1 }}>{d.getDate()}</div>
                                    <div style={{ fontSize: 10.5, color: t.faint, textTransform: 'uppercase', letterSpacing: '.04em' }}>{d.toLocaleDateString('en-IN', { weekday: 'short' })}</div>
                                </div>
                                <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                                    <div style={{ fontSize: 13, fontWeight: 600, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</div>
                                    <div style={{ fontSize: 11.5, color: t.faint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {timeOf(when(p))}{p.status === 'scheduled' ? ' · not marked published' : ''}{p.caption ? ` · ${p.caption}` : ''}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    {p.platforms.map((x) => <span key={x} title={platformOf(x).label}><PlatformBadge id={x} size={22} /></span>)}
                                </div>
                                {live ? (
                                    <a href={live} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={linkStyle(t)}>
                                        <Link2 size={12} aria-hidden="true" /> View post<span className="sr-only"> (opens in a new tab)</span>
                                    </a>
                                ) : <span style={{ width: 86 }} />}
                            </div>
                        );
                    })}
                </Panel>
            ))}
        </div>
    );
}

const linkStyle = (t) => ({
    display: 'inline-flex', alignItems: 'center', gap: 5, height: 26, padding: '0 9px', borderRadius: 7,
    background: t.soft, color: t.softText, fontSize: 12, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
});

function PostTable({ posts, statuses = POST_STATUSES, campaignById, access, onOpen, dated, lead, actions }) {
    const toast = useToast();
    const setStatus = async (p, status) => {
        try { await orgStore.updateItem('social_posts', p.id, { status }); toast('Status changed', 'success'); } catch (e) { toast(socialError(e), 'error'); }
    };
    return (
        <Table id={dated ? 'social-posts' : 'social-ideas'} lead={lead} actions={actions} cols={[
            ...(dated ? [{ key: 'd', label: 'When', always: true }] : []),
            { key: 't', label: 'Post', always: true }, { key: 'p', label: 'Platforms' }, { key: 's', label: 'Status' },
            { key: 'o', label: 'Owner' }, { key: 'c', label: 'Campaign', def: false }, { key: 'pl', label: 'Pillar', def: false },
            { key: 'x', label: '', align: 'right', always: true },
        ]}>
            {(show) => posts.map((p) => {
                const owner = access.empById.get(p.owner_id);
                return (
                    <tr key={p.id} className="edge-tr">
                        {show('d') && <Td nowrap>{fmtDate(p.scheduled_at)} <Muted>{timeOf(p.scheduled_at)}</Muted></Td>}
                        {show('t') && <Td><span style={{ display: 'block' }}>{p.title}</span>{p.caption && <Muted size={11}>{p.caption.slice(0, 90)}{p.caption.length > 90 ? '…' : ''}</Muted>}</Td>}
                        {show('p') && <Td><Row gap={8} wrap>{p.platforms.length ? p.platforms.map((x) => <PlatformTag key={x} id={x} />) : <Muted>-</Muted>}</Row></Td>}
                        {show('s') && (
                            <Td nowrap>
                                {access.edit ? (
                                    <Select aria-label={`Status of ${p.title}`} value={p.status} style={{ width: 150, height: 27 }}
                                        onChange={(e) => setStatus(p, e.target.value)}>
                                        {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                                    </Select>
                                ) : <Status tone={postStatusOf(p.status).tone}>{postStatusOf(p.status).label}</Status>}
                            </Td>
                        )}
                        {show('o') && <Td muted nowrap>{owner ? owner.name : '-'}</Td>}
                        {show('c') && <Td muted>{campaignById[p.campaign_id]?.name || '-'}</Td>}
                        {show('pl') && <Td muted>{p.pillar || '-'}</Td>}
                        {show('x') && <Td align="right"><Btn size="sm" onClick={() => onOpen(p)}>{access.edit ? 'Edit' : 'Open'}</Btn></Td>}
                    </tr>
                );
            })}
        </Table>
    );
}

export function PostSheet({ project, post, campaigns, access, onClose }) {
    const toast = useToast();
    const isEdit = !!post.id;
    const ro = !access.edit;
    // A saved post opens as its summary; Edit (or a new post) shows the form.
    const [editMode, setEditMode] = useState(!post.id || !!post._edit);
    const [form, setForm] = useState({
        title: post.title || '', caption: post.caption || '', platforms: post.platforms || [],
        when: toLocalInput(post.scheduled_at), status: post.status || 'idea', owner_id: post.owner_id || '',
        campaign_id: post.campaign_id || '', pillar: post.pillar || '',
        assets: (post.asset_links || []).length ? [...post.asset_links] : [''], post_url: post.post_url || '', notes: post.notes || '',
    });
    const setAsset = (i) => (e) => setForm((f) => ({ ...f, assets: f.assets.map((a, j) => (j === i ? e.target.value : a)) }));
    const fit = captionFit(form.caption, form.platforms);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

    const save = async () => {
        if (!form.title.trim()) { setError('Give the post a title.'); return; }
        if (['scheduled', 'published'].includes(form.status) && !form.when) { setError('A scheduled or published post needs a date.'); return; }
        if (form.status !== 'idea' && !form.platforms.length) { setError('Pick at least one platform.'); return; }
        if (fit.over) { setError(`The caption is too long for ${platformOf(fit.platform).label} (${fit.limit.toLocaleString('en-IN')} characters at most).`); return; }
        const data = {
            ...post, title: form.title.trim(), caption: form.caption, platforms: form.platforms,
            scheduled_at: fromLocalInput(form.when), status: form.status, owner_id: form.owner_id || null,
            campaign_id: form.campaign_id || null, pillar: form.pillar,
            asset_links: form.assets.map((s) => s.trim()).filter(Boolean).slice(0, 20),
            post_url: form.post_url, notes: form.notes,
        };
        setSaving(true); setError('');
        try {
            if (isEdit) await orgStore.updateItem('social_posts', post.id, data);
            else await orgStore.addItem('social_posts', data);
            toast(isEdit ? 'Post saved' : 'Post added', 'success');
            onClose();
        } catch (e) { setError(socialError(e)); } finally { setSaving(false); }
    };
    const remove = async () => {
        try { await orgStore.removeItem('social_posts', post.id); toast('Post deleted', 'success'); onClose(); } catch (e) { setError(socialError(e)); }
    };

    if (isEdit && !editMode) {
        return (
            <PostSummary post={post} campaigns={campaigns} access={access} onClose={onClose}
                onEdit={() => setEditMode(true)} onRemove={remove} error={error} />
        );
    }

    return (
        <Modal open onClose={onClose} title={isEdit ? (ro ? post.title : 'Edit post') : 'New post'} width={560}
            footer={<>
                {isEdit && access.remove && <ConfirmBtn label="Delete" title="Delete post" message={`Delete “${post.title}”? This cannot be undone.`} onConfirm={remove} />}
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>{ro ? 'Close' : 'Cancel'}</Btn>
                {!ro && <Btn primary disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Btn>}
            </>}>
            {/* Its own sides: the drawer pads its rows, and these groups are not rows. */}
            <fieldset disabled={ro} style={{ border: 0, padding: '4px var(--dr-pad, 20px) 0', margin: 0, minWidth: 0 }}>
                {isEdit && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 4 }}>
                        <Status tone={postStatusOf(post.status).tone}>{postStatusOf(post.status).label}</Status>
                        {post.scheduled_at && <Muted>{fmtDate(post.scheduled_at)} · {timeOf(post.scheduled_at)}</Muted>}
                    </div>
                )}
                <FormSection title="The post">
                    <TopField label="Title" required>
                        <Input value={form.title} onChange={set('title')} autoFocus={!isEdit} placeholder="What the post is about" />
                    </TopField>
                    <TopField label="Caption">
                        <Textarea rows={5} value={form.caption} onChange={set('caption')} placeholder="The words that go out with it, hashtags included" />
                        <CaptionCount fit={fit} />
                    </TopField>
                </FormSection>
                <FormSection title="Where and when">
                    <PlatformChips label="Platforms" value={form.platforms} onChange={set('platforms')} options={PLATFORMS.map((p) => p.id)} />
                    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))' }}>
                        <TopField label="Date and time" hint="Empty keeps it as an idea">
                            <Input type="datetime-local" value={form.when} onChange={set('when')} />
                        </TopField>
                        <TopField label="Status">
                            <Select value={form.status} onChange={set('status')}>
                                {postStatusesFor(project, [post.status]).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                            </Select>
                        </TopField>
                    </div>
                </FormSection>
                <FormSection title="Ownership">
                    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))' }}>
                        <TopField label="Owner">
                            <Select value={form.owner_id} onChange={set('owner_id')}>
                                <option value="">Nobody yet</option>
                                {access.people.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                            </Select>
                        </TopField>
                        <TopField label="Campaign">
                            <Select value={form.campaign_id} onChange={set('campaign_id')}>
                                <option value="">None</option>
                                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </Select>
                        </TopField>
                        <TopField label="Content pillar">
                            <Input value={form.pillar} onChange={set('pillar')} maxLength={80} placeholder="Tips, Offers…" />
                        </TopField>
                    </div>
                </FormSection>
                <FormSection title="Links">
                    <div role="group" aria-label="Creatives" style={{ display: 'grid', gap: 8 }}>
                        {form.assets.map((a, i) => (
                            <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <Paperclip size={14} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.6 }} />
                                <Input value={a} onChange={setAsset(i)} aria-label={`Creative ${i + 1}`}
                                    placeholder="Link to the image or video (Canva, Drive…)" style={{ flex: 1 }} />
                                {form.assets.length > 1 && (
                                    <Btn size="sm" aria-label={`Remove creative ${i + 1}`} title="Remove"
                                        onClick={() => setForm((f) => ({ ...f, assets: f.assets.filter((_, j) => j !== i) }))}>×</Btn>
                                )}
                            </div>
                        ))}
                        {form.assets.length < 20 && (
                            <div>
                                <Btn size="sm" onClick={() => setForm((f) => ({ ...f, assets: [...f.assets, ''] }))}>
                                    <Plus size={13} aria-hidden="true" /> Add a creative link
                                </Btn>
                            </div>
                        )}
                    </div>
                    {['scheduled', 'published'].includes(form.status) && (
                        <TopField label="Link to the post" hint={form.status === 'scheduled' ? 'If your scheduler gives one' : undefined}>
                            <Input type="url" value={form.post_url} onChange={set('post_url')} placeholder="Paste it once the post is live" />
                        </TopField>
                    )}
                </FormSection>
                <FormSection title="Notes" last>
                    <Textarea rows={2} aria-label="Notes" value={form.notes} onChange={set('notes')} placeholder="Feedback from the review, the client's comments…" />
                </FormSection>
            </fieldset>
            {post.published_at && <><Gap /><Muted>Published {fmtDate(post.published_at)}</Muted></>}
            <FormError>{error}</FormError>
        </Modal>
    );
}

/** One group of the post form, under a small heading. */
function FormSection({ title, children, last = false }) {
    const t = useT();
    return (
        <section style={{ padding: '16px 0', borderBottom: last ? 'none' : '1px solid ' + t.lineSoft, display: 'grid', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 11.5, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: t.faint }}>{title}</h3>
            {children}
        </section>
    );
}

/** A field with its label on top (the drawer's own rows put it on the left). */
function TopField({ label, hint, required, children }) {
    const t = useT();
    return (
        <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
            <span style={{ fontSize: 12.5, fontWeight: 500, color: t.text }}>
                {titleCase(label)}{required && <span aria-hidden="true" style={{ color: t.down }}> *</span>}
            </span>
            {children}
            {hint && <span style={{ fontSize: 11.5, color: t.faint }}>{hint}</span>}
        </label>
    );
}

/** How long the caption is, against the tightest platform it goes to. */
function CaptionCount({ fit }) {
    const t = useT();
    const n = (v) => v.toLocaleString('en-IN');
    return (
        <span aria-live="polite" style={{ fontSize: 11.5, color: fit.over ? t.down : t.faint, textAlign: 'right' }}>
            {fit.limit
                ? `${n(fit.length)} / ${n(fit.limit)} characters · ${fit.over ? 'too long for' : 'fits'} ${platformOf(fit.platform).label}`
                : `${n(fit.length)} characters`}
        </span>
    );
}

/** A saved post as it stands: everything filled in, the links live; Edit at the bottom opens the form. */
function PostSummary({ post, campaigns, access, onClose, onEdit, onRemove, error }) {
    const t = useT();
    const st = postStatusOf(post.status);
    const owner = access.empById.get(post.owner_id)?.name;
    const campaign = campaigns.find((c) => c.id === post.campaign_id)?.name;
    const late = post.scheduled_at && post.status !== 'published' && new Date(post.scheduled_at) < new Date();
    const live = webLink(post.post_url);
    const label = { fontSize: 11.5, fontWeight: 600, color: t.faint, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.04em' };
    const section = (title, body) => (
        <div style={{ padding: '14px 0', borderTop: '1px solid ' + t.lineSoft }}>
            <div style={label}>{title}</div>
            {body}
        </div>
    );
    const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

    return (
        <Modal open onClose={onClose} title={post.title} width={560}
            footer={<>
                {access.remove && <ConfirmBtn label="Delete" title="Delete post" message={`Delete “${post.title}”? This cannot be undone.`} onConfirm={onRemove} />}
                <div style={{ flex: 1 }} />
                <Btn onClick={onClose}>Close</Btn>
                {access.edit && <Btn primary onClick={onEdit}><Pencil size={13} aria-hidden="true" /> Edit</Btn>}
            </>}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingBottom: 14 }}>
                <Status tone={st.tone}>{st.label}</Status>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: late ? t.down : t.dim }}>
                    <CalendarClock size={14} aria-hidden="true" />
                    {post.scheduled_at ? `${fmtDate(post.scheduled_at)} at ${timeOf(post.scheduled_at)}${late ? ' · overdue' : ''}` : 'No date yet'}
                </span>
                {post.published_at && <Muted>Published {fmtDate(post.published_at)}</Muted>}
            </div>

            {section('Platforms', post.platforms.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {post.platforms.map((id) => (
                        <span key={id} style={{
                            display: 'inline-flex', alignItems: 'center', gap: 7, padding: '3px 12px 3px 3px', borderRadius: 99,
                            border: '1px solid ' + t.line, fontSize: 12.5, color: t.text,
                        }}><PlatformBadge id={id} size={24} />{platformOf(id).label}</span>
                    ))}
                </div>
            ) : <Muted>None picked yet</Muted>)}

            {section('Caption', post.caption ? (
                <div style={{ fontSize: 13, lineHeight: 1.55, color: t.text, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: t.panelAlt, border: '1px solid ' + t.line, borderRadius: 10, padding: 12 }}>
                    {post.caption}
                </div>
            ) : <Muted>No caption yet</Muted>)}

            {section('Creatives', (post.asset_links || []).length ? (
                <div style={{ display: 'grid', gap: 6 }}>
                    {post.asset_links.map((raw, i) => {
                        const url = webLink(raw);
                        const row = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: '1px solid ' + t.line, fontSize: 12.5, minWidth: 0 };
                        return url ? (
                            <a key={i} href={url} target="_blank" rel="noopener noreferrer" style={{ ...row, color: t.text, textDecoration: 'none' }} title={url}>
                                <Paperclip size={14} aria-hidden="true" style={{ color: t.accent, flexShrink: 0 }} />
                                <span style={{ fontWeight: 600, flexShrink: 0 }}>{host(url)}</span>
                                <span style={{ color: t.faint, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</span>
                                <ExternalLink size={13} aria-hidden="true" style={{ color: t.faint, flexShrink: 0 }} />
                                <span className="sr-only">(opens in a new tab)</span>
                            </a>
                        ) : <div key={i} style={{ ...row, color: t.dim }}><Paperclip size={14} aria-hidden="true" />{raw}</div>;
                    })}
                </div>
            ) : <Muted>No creatives linked</Muted>)}

            {live && section('Post', (
                <a href={live} target="_blank" rel="noopener noreferrer" style={linkStyle(t)}>
                    <Link2 size={12} aria-hidden="true" /> View the post<span className="sr-only"> (opens in a new tab)</span>
                </a>
            ))}

            {section('Details', (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                    {[['Owner', owner || 'Nobody yet'], ['Campaign', campaign || 'None'], ['Content pillar', post.pillar || '-']].map(([k, v]) => (
                        <div key={k} style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11.5, color: t.faint }}>{k}</div>
                            <div style={{ fontSize: 13, color: t.text, overflowWrap: 'anywhere' }}>{v}</div>
                        </div>
                    ))}
                </div>
            ))}

            {post.notes && section('Notes', <div style={{ fontSize: 13, color: t.dim, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{post.notes}</div>)}
            <FormError>{error}</FormError>
        </Modal>
    );
}
