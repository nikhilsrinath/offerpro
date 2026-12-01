// One product page (Projects, Clients & Billing, ...), laid out like the home
// page: sky hero with a product screen, what it does, a closer look, how it
// connects to the rest of Opstead, and the closing call to action. A page can
// add one more section of its own (Extra) before "Connected To The Rest".
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarClock } from 'lucide-react';
import { Scaled } from '../home/ProductScreens';
import { PRODUCT_LINKS, demoLink } from './siteLinks';

export default function ModulePage({ page }) {
    const navigate = useNavigate();
    const { icon: Icon, name, title, lead, Screen, points, pointsTitle, pointsLead, showcase, Extra, path } = page;
    const getStarted = () => navigate('/signup');
    const others = PRODUCT_LINKS.filter((l) => l.href !== path && l.href !== '/pricing');

    return (
        <>
            <section className="op-hero op-subhero">
                <div className="op-sky" aria-hidden="true"><i className="c1" /><i className="c2" /><i className="c3" /><i className="c4" /></div>
                <div className="op-wrap op-hero-copy">
                    <span className="op-eyebrow"><Icon size={14} /> {name}</span>
                    <h1>{title}</h1>
                    <p>{lead}</p>
                    <div className="op-hero-ctas">
                        <button type="button" className="op-btn op-btn-red op-btn-lg" onClick={getStarted}>Start Free</button>
                        <Link to="/pricing" className="op-btn op-btn-outline op-btn-lg">See Pricing</Link>
                    </div>
                </div>
                <div className="op-wrap op-wrap-wide">
                    <div className="op-sub-screen">
                        <Scaled width={1120} className="op-tour-window"><Screen /></Scaled>
                    </div>
                </div>
            </section>

            <section className="op-section">
                <div className="op-wrap">
                    <div className="op-section-head">
                        <h2>{pointsTitle}</h2>
                        <p>{pointsLead}</p>
                    </div>
                    <div className="op-points">
                        {points.map(({ icon: PIcon, title: t, body }) => (
                            <article key={t} className="op-point">
                                <span className="op-point-icon"><PIcon size={17} /></span>
                                <h3>{t}</h3>
                                <p>{body}</p>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            {showcase && (
                <section className="op-section op-section-tint">
                    <div className="op-wrap">
                        <article className="op-feature span-2 op-showcase">
                            <div className="op-feature-copy">
                                <h3>{showcase.title}</h3>
                                <p>{showcase.body}</p>
                                {showcase.list && (
                                    <ul className="op-ticks">{showcase.list.map((li) => <li key={li}>{li}</li>)}</ul>
                                )}
                            </div>
                            <div className="op-feature-ui" aria-hidden="true"><showcase.Mini /></div>
                        </article>
                    </div>
                </section>
            )}

            {Extra && <Extra />}

            <section className="op-section op-connects">
                <div className="op-wrap">
                    <div className="op-section-head">
                        <h2>Connected To The Rest Of Opstead</h2>
                        <p>Record something once and every part of the company that depends on it sees it.</p>
                    </div>
                    <div className="op-module-links">
                        {others.map((l) => (
                            <Link key={l.href} to={l.href} className="op-module-link">{l.label} <ArrowRight size={14} /></Link>
                        ))}
                    </div>
                </div>
            </section>

            <section className="op-cta">
                <div className="op-wrap op-cta-inner">
                    <div>
                        <h2>Bring Your Whole Company <br />Into One Place</h2>
                        <p>Create a workspace, invite your team, and send your first invoice today.</p>
                    </div>
                    <div className="op-cta-actions">
                        <button type="button" className="op-btn op-btn-red op-btn-lg" onClick={getStarted}>Create Your Workspace <ArrowRight size={16} /></button>
                        <a {...demoLink} className="op-btn op-btn-ghost-light op-btn-lg"><CalendarClock size={16} /> Book a Demo</a>
                    </div>
                </div>
            </section>
        </>
    );
}
