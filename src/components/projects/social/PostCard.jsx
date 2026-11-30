import React from 'react';
import { CalendarClock, Paperclip, Link2, UserRound, Megaphone } from 'lucide-react';
import { Status } from '../../ui/edge';
import { useT } from '../../ui/edgeUtils';
import { fmtDate } from '../../financial/financeHooks';
import { platformOf, postStatusOf, timeOf, webLink } from './socialModel';
import { PlatformBadge } from './socialUi';

/* ══════════════════════════════════════════════════════════════════════════
   One post as a card: when it goes out, what it is, the words, where it
   goes, who has it, and its links (the creatives, the live post). The
   Content Calendar's board and Overview › Coming Up both show posts so.
   ══════════════════════════════════════════════════════════════════════════ */

const clamp = (lines) => ({
    display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere',
});

/**
 * `onOpen` opens the post; `draggable`/`onDragStart` make it a board card;
 * `showStatus` adds its status (a board's column already says it).
 */
export default function PostCard({ post, owner, campaign, onOpen, showStatus = false, draggable = false, onDragStart, onDragEnd, dragging = false }) {
    const t = useT();
    const st = postStatusOf(post.status);
    const assets = (post.asset_links || []).map(webLink).filter(Boolean);
    const live = webLink(post.post_url);
    const late = post.scheduled_at && post.status !== 'published' && new Date(post.scheduled_at) < new Date();
    const stop = (e) => e.stopPropagation();
    const link = (href, icon, label, title) => (
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={stop} title={title} style={{
            display: 'inline-flex', alignItems: 'center', gap: 4, height: 22, padding: '0 7px', borderRadius: 6,
            background: t.soft, color: t.softText, fontSize: 11.5, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
        }}>{icon}{label}<span className="sr-only"> (opens in a new tab)</span></a>
    );

    return (
        <div role="button" tabIndex={0} aria-label={`${post.title}, ${st.label}`}
            onClick={onOpen}
            onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen?.(); } }}
            draggable={draggable} onDragStart={onDragStart} onDragEnd={onDragEnd}
            style={{
                // relative: the links' hidden "(opens in a new tab)" stays inside the card,
                // not out past a scrolling board's edge, widening the page.
                position: 'relative',
                display: 'grid', gap: 8, minWidth: 0, padding: 12, borderRadius: 10, cursor: draggable ? 'grab' : 'pointer',
                background: t.card, border: '1px solid ' + t.line, boxShadow: '0 1px 2px rgba(20,41,62,.05)',
                opacity: dragging ? 0.45 : 1, outlineOffset: 2,
            }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: late ? t.down : t.faint, flex: 1, minWidth: 0, whiteSpace: 'nowrap' }}>
                    <CalendarClock size={13} aria-hidden="true" />
                    {post.scheduled_at ? `${fmtDate(post.scheduled_at)} · ${timeOf(post.scheduled_at)}${late ? ' · overdue' : ''}` : 'No date yet'}
                </span>
                {showStatus && <Status tone={st.tone}>{st.label}</Status>}
            </div>

            <div style={{ fontSize: 13.5, fontWeight: 650, color: t.text, lineHeight: 1.35, ...clamp(2) }}>{post.title}</div>
            {post.caption && <div style={{ fontSize: 12, color: t.dim, lineHeight: 1.45, whiteSpace: 'pre-line', ...clamp(3) }}>{post.caption}</div>}

            {post.platforms.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {post.platforms.map((id) => (
                        <span key={id} style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 8px 2px 2px', borderRadius: 99,
                            border: '1px solid ' + t.line, fontSize: 11.5, color: t.dim, whiteSpace: 'nowrap',
                        }}>
                            <PlatformBadge id={id} size={18} />{platformOf(id).label}
                        </span>
                    ))}
                </div>
            )}

            {(owner || campaign || post.pillar || assets.length > 0 || live) && (
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 8, borderTop: '1px solid ' + t.lineSoft }}>
                    {owner && <Meta t={t} icon={<UserRound size={12} aria-hidden="true" />}>{owner}</Meta>}
                    {campaign && <Meta t={t} icon={<Megaphone size={12} aria-hidden="true" />}>{campaign}</Meta>}
                    {post.pillar && <Meta t={t}>#{post.pillar}</Meta>}
                    <span style={{ flex: 1 }} />
                    {assets.length > 0 && link(assets[0], <Paperclip size={12} aria-hidden="true" />,
                        assets.length > 1 ? `${assets.length} creatives` : 'Creative', assets.join('\n'))}
                    {live && link(live, <Link2 size={12} aria-hidden="true" />, 'View post', live)}
                </div>
            )}
        </div>
    );
}

function Meta({ t, icon, children }) {
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: t.faint, minWidth: 0, maxWidth: '100%' }}>
            {icon}<span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>
        </span>
    );
}
