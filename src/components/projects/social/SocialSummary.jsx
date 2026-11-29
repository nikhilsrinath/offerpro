import React, { useState } from 'react';
import { useT } from '../../ui/edgeUtils';
import { awaitingApproval } from './socialModel';
import { useProjectRows } from './socialHooks';
import { countOf } from '../../../utils/plural';

/* ══════════════════════════════════════════════════════════════════════════
   Under Social › Overview's title, one line of where things stand: what
   goes out this week, what waits for approval, what is live.
   ══════════════════════════════════════════════════════════════════════════ */

const WEEK = 7 * 86400000;

export default function SocialSummary({ project }) {
    const t = useT();
    const posts = useProjectRows('social_posts', project.id);
    const campaigns = useProjectRows('social_campaigns', project.id);
    const [now] = useState(() => Date.now());
    const week = posts.filter((p) => {
        if (!p.scheduled_at || p.status === 'published') return false;
        const at = new Date(p.scheduled_at).getTime();
        return at >= now - WEEK / 14 && at <= now + WEEK;
    }).length;
    const waiting = posts.filter(awaitingApproval).length;
    const live = campaigns.filter((c) => c.status === 'live').length;
    const bold = (text) => <b style={{ color: t.text, fontWeight: 600 }}>{text}</b>;
    const parts = [
        week ? <>{bold(countOf(week, 'post', 'posts'))} {week === 1 ? 'goes' : 'go'} out this week</> : 'Nothing goes out this week',
        waiting ? <>{bold(waiting)} waiting for approval</> : 'Nothing waiting for approval',
        live ? <>{bold(countOf(live, 'live campaign', 'live campaigns'))}</> : 'No live campaigns',
    ];
    return (
        <p style={{ margin: '6px 0 0', fontSize: 13, color: t.dim, display: 'flex', flexWrap: 'wrap', columnGap: 8, rowGap: 2 }}>
            {parts.map((p, i) => (
                <React.Fragment key={i}>
                    {i > 0 && <span aria-hidden="true" style={{ color: t.ghost }}>·</span>}
                    <span>{p}</span>
                </React.Fragment>
            ))}
        </p>
    );
}
