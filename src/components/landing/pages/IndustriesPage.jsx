// /industries: the Industry layer in full. The three layers, each industry
// module, how we work with a client, how that differs from buying a tool,
// and the free automation audit. Copy comes from site/industryData.js.
import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, Factory, Check, X } from 'lucide-react';
import {
    INDUSTRIES, INDUSTRY_NOTE, LAYERS, HOW_WE_WORK, COMPARISON, AUDIT_STEPS,
} from '../site/industryData';
import { auditLink } from '../site/siteLinks';
import { IndustryGroups } from '../home/IndustriesSection';
import '../site/industries.css';

export default function IndustriesPage() {
    const navigate = useNavigate();
    const { hash } = useLocation();

    // /industries#healthcare lands on that module, also when already on the page.
    useEffect(() => {
        const el = hash ? document.getElementById(hash.slice(1)) : null;
        if (el) el.scrollIntoView();
    }, [hash]);

    return (
        <>
            <section className="op-hero op-subhero op-ind-hero">
                <div className="op-sky" aria-hidden="true"><i className="c1" /><i className="c2" /><i className="c3" /><i className="c4" /></div>
                <div className="op-wrap op-hero-copy">
                    <span className="op-eyebrow"><Factory size={14} /> Industries</span>
                    <h1>Built Around How <br />Your Industry Works</h1>
                    <p>Four industries, four complete operating layers, mapped and built with founding clients around their real work.</p>
                    <div className="op-hero-ctas">
                        <a {...auditLink} className="op-btn op-btn-red op-btn-lg">Book A Free Automation Audit</a>
                        <Link to="/pricing" className="op-btn op-btn-outline op-btn-lg">See Enterprise</Link>
                    </div>
                    <nav className="op-ind-jump" aria-label="Industries on this page">
                        {INDUSTRIES.map(({ slug, name, icon: Icon }) => (
                            <a key={slug} href={`#${slug}`}><Icon size={15} /> {name}</a>
                        ))}
                    </nav>
                </div>
            </section>

            <section className="op-section op-ind-layers-sec">
                <div className="op-wrap">
                    <div className="op-section-head">
                        <h2>Three Layers. One System.</h2>
                        <p>Workspace works for any business. Intelligence does the work. Industry makes it fit yours.</p>
                    </div>
                    <ol className="op-ind-layers">
                        {LAYERS.map(({ icon: Icon, name, role, body }, i) => (
                            <li key={name} className={`op-reveal ${name === 'Industry' ? 'is-top' : ''}`}>
                                <span className="op-ind-layer-no">Layer {i + 1}</span>
                                <h3><Icon size={17} /> {name}</h3>
                                <b>{role}</b>
                                <p>{body}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            {INDUSTRIES.map((ind, i) => {
                const Icon = ind.icon;
                return (
                    <section key={ind.slug} id={ind.slug} className={`op-section op-ind-module ${i % 2 === 0 ? 'op-section-tint' : ''}`}>
                        <div className="op-wrap op-ind-module-grid">
                            <div className="op-ind-lead">
                                <span className="op-ind-count">Module {String(i + 1).padStart(2, '0')} / {String(INDUSTRIES.length).padStart(2, '0')}</span>
                                <span className="op-ind-icon"><Icon size={20} /></span>
                                <h2>{ind.name}</h2>
                                <span className="op-ind-tagline">{ind.tagline}</span>
                                <p>{ind.summary}</p>
                                {ind.note && <p className="op-ind-note">{ind.note}</p>}
                            </div>
                            <IndustryGroups industry={ind} />
                        </div>
                    </section>
                );
            })}

            <section className="op-section">
                <div className="op-wrap">
                    <div className="op-section-head">
                        <h2>Understand. Build. Optimise.</h2>
                        <p>We don't start with tools. We start with your business.</p>
                    </div>
                    <ol className="op-flow op-ind-how">
                        {HOW_WE_WORK.map(({ icon: Icon, title, body }, k) => (
                            <li key={title} className="op-reveal">
                                <span className="op-flow-no">{String(k + 1).padStart(2, '0')}</span>
                                <h4><Icon size={15} /> {title}</h4>
                                <p>{body}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            <section className="op-section op-section-tint">
                <div className="op-wrap">
                    <div className="op-section-head">
                        <h2>Why Opstead</h2>
                        <p>Other software gives you tools to work in. Opstead does the work.</p>
                    </div>
                    <div className="op-ind-compare" role="table" aria-label="Other tools and agencies compared with Opstead">
                        <div className="op-ind-compare-row op-ind-compare-head" role="row">
                            <span role="columnheader">Other tools and agencies</span>
                            <span role="columnheader">Opstead</span>
                        </div>
                        {COMPARISON.map(([them, us]) => (
                            <div key={us} className="op-ind-compare-row" role="row">
                                <span role="cell"><X size={15} className="op-ind-x" aria-hidden="true" /> {them}</span>
                                <span role="cell"><Check size={15} className="op-ind-check" aria-hidden="true" /> {us}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="op-section">
                <div className="op-wrap">
                    <div className="op-ind-audit">
                        <div className="op-ind-audit-copy">
                            <span className="op-ind-audit-tag"><ClipboardCheck size={14} /> Free, 30 minutes</span>
                            <h2>Ready To Build Your <br />Invisible Layer?</h2>
                            <p>Book a free automation audit. {INDUSTRY_NOTE}</p>
                            <div className="op-cta-actions">
                                <a {...auditLink} className="op-btn op-btn-red op-btn-lg">Book Your Free Audit <ArrowRight size={16} /></a>
                                <button type="button" className="op-btn op-btn-ghost-light op-btn-lg" onClick={() => navigate('/signup')}>Start Free</button>
                            </div>
                        </div>
                        <ol className="op-ind-audit-steps">
                            {AUDIT_STEPS.map(({ title, body }, k) => (
                                <li key={title}>
                                    <span>{k + 1}</span>
                                    <div><b>{title}</b><p>{body}</p></div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            </section>
        </>
    );
}
