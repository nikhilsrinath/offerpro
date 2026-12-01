// The home page's Industry layer: the four industry modules, one tab at a
// time. The full write-up of each is on the Industries page (/industries).
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { INDUSTRIES, INDUSTRY_NOTE } from '../site/industryData';
import '../site/industries.css';

export function IndustryGroups({ industry }) {
    return (
        <div className="op-ind-groups">
            {industry.groups.map((g) => (
                <div key={g.title} className="op-ind-group">
                    <h4>{g.title}</h4>
                    <ul>{g.items.map((it) => <li key={it}>{it}</li>)}</ul>
                </div>
            ))}
        </div>
    );
}

export default function IndustriesSection() {
    const [active, setActive] = useState(0);
    const ind = INDUSTRIES[active];
    const Icon = ind.icon;

    // Arrow keys move between tabs, as a tab list should.
    const onKey = (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = (active + step + INDUSTRIES.length) % INDUSTRIES.length;
        setActive(next);
        document.getElementById(`op-ind-tab-${INDUSTRIES[next].slug}`)?.focus();
    };

    return (
        <section className="op-section op-section-tint" id="industries">
            <div className="op-wrap">
                <div className="op-section-head">
                    <h2>Built With Four Industries</h2>
                    <p>The workspace fits any business. For four industries we go further, with complete operating layers mapped around their real work.</p>
                </div>

                <div className="op-ind-tabs" role="tablist" aria-label="Industries" onKeyDown={onKey}>
                    {INDUSTRIES.map(({ slug, name, icon: TabIcon }, i) => (
                        <button
                            key={slug} id={`op-ind-tab-${slug}`} type="button" role="tab"
                            aria-selected={i === active} aria-controls="op-ind-panel" tabIndex={i === active ? 0 : -1}
                            className={`op-ind-tab ${i === active ? 'is-active' : ''}`}
                            onClick={() => setActive(i)}
                        >
                            <TabIcon size={16} /> {name}
                        </button>
                    ))}
                </div>

                <div className="op-ind-panel op-reveal" id="op-ind-panel" role="tabpanel" aria-labelledby={`op-ind-tab-${ind.slug}`}>
                    <div key={ind.slug} className="op-ind-panel-in">
                        <div className="op-ind-lead">
                            <span className="op-ind-icon"><Icon size={20} /></span>
                            <span className="op-ind-tagline">{ind.tagline}</span>
                            <h3>{ind.name}</h3>
                            <p>{ind.summary}</p>
                            {ind.note && <p className="op-ind-note">{ind.note}</p>}
                            <Link to={`/industries#${ind.slug}`} className="op-more">See the {ind.name} module <ArrowRight size={14} /></Link>
                        </div>
                        <IndustryGroups industry={ind} />
                    </div>
                </div>

                <p className="op-ind-foot">
                    {INDUSTRY_NOTE} <Link to="/industries">How we build them <ArrowRight size={13} /></Link>
                </p>
            </div>
        </section>
    );
}
