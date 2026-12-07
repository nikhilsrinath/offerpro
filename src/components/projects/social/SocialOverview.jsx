import React, { useMemo, useState } from 'react';
import { CalendarDays, CircleCheck, Megaphone, Rocket, Sparkles } from 'lucide-react';
import { Panel, Row, Btn, Empty, Muted, Status, StatBand, Bar } from '../../ui/edge';
import { useT } from '../../ui/edgeUtils';
import { money, fmtDate } from '../../financial/financeHooks';
import { canSeeFinancials } from '../../../services/projectService';
import {
    awaitingApproval, campaignKindOf, launchStatusOf, readiness, count, change, latestFigures, sumOf, monthLabel,
} from './socialModel';
import { useProjectRows, useSocialAccess } from './socialHooks';
import { PlatformDots } from './socialUi';
import SocialAccounts from './SocialAccounts';
import PostCard from './PostCard';
import { PostSheet } from './ContentCalendar';
import { countOf } from '../../../utils/plural';

/* ══════════════════════════════════════════════════════════════════════════
   Social › Overview: the project's social work at a glance. What goes out
   in the next two weeks, what is waiting for a yes, which campaigns are
   live and what they cost, the next launch, and the latest audience. On
   top, the brand's own accounts (SocialAccounts).
   ══════════════════════════════════════════════════════════════════════════ */

const DAY = 86400000;

export default function SocialOverview({ project, onOpen }) {
    const posts = useProjectRows('social_posts', project.id);
    const campaigns = useProjectRows('social_campaigns', project.id);
    const launches = useProjectRows('social_launches', project.id);
    const metrics = useProjectRows('social_metrics', project.id);
    const fin = canSeeFinancials();
    const access = useSocialAccess(project);
    // The post opened from Coming Up or Waiting for Approval.
    const [open, setOpen] = useState(null);
    const campaignById = useMemo(() => Object.fromEntries(campaigns.map((c) => [c.id, c])), [campaigns]);

    // When the page opened: the windows below are counted from it.
    const [now] = useState(() => Date.now());
    const upcoming = useMemo(() => posts
        .filter((p) => p.scheduled_at && p.status !== 'published')
        .filter((p) => { const at = new Date(p.scheduled_at).getTime(); return at >= now - DAY / 2 && at <= now + 14 * DAY; })
        .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)), [posts, now]);
    const thisWeek = upcoming.filter((p) => new Date(p.scheduled_at).getTime() <= now + 7 * DAY).length;
    const waiting = posts.filter(awaitingApproval).sort((a, b) => String(a.scheduled_at || '9').localeCompare(String(b.scheduled_at || '9')));
    const live = campaigns.filter((c) => c.status === 'live');
    const today = new Date().toISOString().slice(0, 10);
    const ahead = launches.filter((l) => l.status === 'planning' || l.status === 'ready')
        .sort((a, b) => String(a.launch_date || '9999').localeCompare(String(b.launch_date || '9999')));
    const next = ahead[0];
    const { month, rows } = latestFigures(metrics);
    const followers = sumOf(rows.map((r) => r.now), 'followers');
    const before = rows.every((r) => r.before) ? sumOf(rows.map((r) => r.before), 'followers') : null;
    const empty = !posts.length && !campaigns.length && !launches.length && !metrics.length;

    const stats = [
        { label: 'Posts in the next 7 days', value: thisWeek, note: `${upcoming.length} in the next 14 days` },
        {
            label: 'Waiting for approval', value: waiting.length,
            note: !waiting.length ? 'All caught up'
                : project.client_id ? `${waiting.filter((p) => p.status === 'client_review').length} with the client` : 'With the team',
        },
        {
            label: 'Live campaigns', value: live.length,
            note: fin && live.length ? `${money(live.reduce((s, c) => s + (Number(c.spent) || 0), 0))} spent`
                : campaigns.length ? `${countOf(campaigns.length, 'campaign', 'campaigns')} in all` : 'No campaigns yet',
        },
        {
            label: 'Followers', value: followers == null ? null : count(followers), empty: 'Not tracked yet',
            note: followers == null ? <LinkBtn onClick={() => onOpen('social-analytics')}>Add monthly figures →</LinkBtn>
                : change(followers, before) ? `${change(followers, before)} on the month before` : 'Across all platforms',
        },
    ];

    if (empty) {
        return (
            <div className="soc-page" style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <SocialAccounts project={project} />
            <Panel>
                <Empty icon={Sparkles} title="Start this project's social plan" action={<Row gap={8} wrap style={{ justifyContent: 'center' }}>
                    <Btn primary onClick={() => onOpen('social-calendar')}>Plan the first post</Btn>
                    <Btn onClick={() => onOpen('social-campaigns')}>Plan a campaign</Btn>
                </Row>}>
                    Nothing here yet. Social keeps this project's content calendar, campaigns, launches and audience numbers in one place.
                </Empty>
            </Panel>
            </div>
        );
    }

    return (
        <div className="soc-page" style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <SocialAccounts project={project} />
            <StatBand items={stats} />
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
                <Panel title="Coming up" note="Next 14 days" actions={<Btn size="sm" onClick={() => onOpen('social-calendar')}>Calendar</Btn>}>
                    {upcoming.length === 0 ? (
                        <Empty icon={CalendarDays} title="Nothing scheduled"
                            action={access.edit && <Btn size="sm" primary onClick={() => onOpen('social-calendar')}>Plan a post</Btn>}>
                            Nothing goes out in the next two weeks.
                        </Empty>
                    ) : (
                        <div style={{ display: 'grid', gap: 10, padding: 12 }}>
                            {upcoming.slice(0, 6).map((p) => (
                                <PostCard key={p.id} post={p} showStatus owner={access.empById.get(p.owner_id)?.name}
                                    campaign={campaignById[p.campaign_id]?.name} onOpen={() => setOpen(p)} />
                            ))}
                            {upcoming.length > 6 && (
                                <Btn size="sm" onClick={() => onOpen('social-calendar')}>{upcoming.length - 6} more in the calendar</Btn>
                            )}
                        </div>
                    )}
                </Panel>
                <Panel title="Waiting for approval" actions={<Btn size="sm" onClick={() => onOpen('social-calendar')}>Review</Btn>}>
                    {waiting.length === 0 ? (
                        <Empty icon={CircleCheck} done title="All caught up">Posts sent for review will wait here for a yes.</Empty>
                    ) : (
                        <List items={waiting.slice(0, 8)} onPick={setOpen} render={(p) => (
                            <>
                                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</span>
                                <PlatformDots ids={p.platforms} />
                                <Muted>{p.scheduled_at ? fmtDate(p.scheduled_at) : 'No date'}</Muted>
                                <Status tone="warn">{p.status === 'client_review' ? 'Client' : 'Team'}</Status>
                            </>
                        )} />
                    )}
                </Panel>
                <Panel title="Live campaigns" actions={<Btn size="sm" onClick={() => onOpen('social-campaigns')}>Campaigns</Btn>}>
                    {live.length === 0 ? (
                        <Empty icon={Megaphone} title="No campaign is live"
                            action={access.edit && <Btn size="sm" primary onClick={() => onOpen('social-campaigns')}>Plan a campaign</Btn>}>
                            Plan one to track its budget, reach and leads here.
                        </Empty>
                    ) : (
                        <List items={live} render={(c) => (
                            <>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                    <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                                    <Muted size={11}>{campaignKindOf(c.kind).label}{c.end_date ? ` · ends ${fmtDate(c.end_date)}` : ''}</Muted>
                                </span>
                                {fin && c.budget ? (
                                    <span style={{ width: 120, flexShrink: 0 }}>
                                        <Muted size={11}>{money(c.spent || 0)} of {money(c.budget)}</Muted>
                                        <Bar value={Number(c.spent) || 0} max={Number(c.budget)} height={4} />
                                    </span>
                                ) : <Muted>{count(c.leads)} leads</Muted>}
                            </>
                        )} />
                    )}
                </Panel>
                <Panel title="Launches ahead" actions={<Btn size="sm" onClick={() => onOpen('social-launches')}>Launches</Btn>}>
                    {!next ? (
                        <Empty icon={Rocket} title="No launch planned"
                            action={access.edit && <Btn size="sm" onClick={() => onOpen('social-launches')}>Plan a launch</Btn>}>
                            A product or service launch, with its checklist, shows here.
                        </Empty>
                    ) : (
                        <List items={ahead.slice(0, 5)} render={(l) => {
                            const r = readiness(l);
                            const late = l.launch_date && l.launch_date < today;
                            return (
                                <>
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
                                        <Muted size={11}>{l.launch_date ? `${late ? 'Was due ' : ''}${fmtDate(l.launch_date)}` : 'No date'} · {launchStatusOf(l.status).label}</Muted>
                                    </span>
                                    {r != null && (
                                        <span style={{ width: 120, flexShrink: 0 }}>
                                            <Muted size={11}>{Math.round(r * 100)}% ready</Muted>
                                            <Bar value={r} max={1} height={4} />
                                        </span>
                                    )}
                                </>
                            );
                        }} />
                    )}
                </Panel>
            </div>
            {month && <Muted>Followers are from the {monthLabel(month)} figures.</Muted>}
            {open && <PostSheet project={project} post={open} campaigns={campaigns} access={access} onClose={() => setOpen(null)} />}
        </div>
    );
}

/** A link in a tile's note: goes somewhere, in the link colour. */
function LinkBtn({ onClick, children }) {
    const t = useT();
    return (
        <button type="button" onClick={onClick} style={{
            all: 'unset', cursor: 'pointer', fontSize: 11.5, fontWeight: 600, color: t.accent,
        }}>{children}</button>
    );
}

/** Rows inside a panel, hairline between them; with `onPick`, a row opens its item. */
function List({ items, render, onPick }) {
    const t = useT();
    return (
        <div>
            {items.map((x, i) => (
                <div key={x.id}
                    {...(onPick ? {
                        role: 'button', tabIndex: 0, onClick: () => onPick(x),
                        onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(x); } },
                    } : {})}
                    style={{
                        display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', fontSize: 12.5, minWidth: 0,
                        borderTop: i ? '1px solid ' + t.line : 'none', cursor: onPick ? 'pointer' : undefined,
                    }}>{render(x)}</div>
            ))}
        </div>
    );
}
