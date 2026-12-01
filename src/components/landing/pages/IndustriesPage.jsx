// /industries: the Industry layer in full. The three layers, each industry
// module, how we work with a client, how that differs from buying a tool,
// the product catalogue and the free automation audit. Copy comes from
// site/industryData.js; photos are from the Product Catalogue.
import React, { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, ClipboardCheck, Factory, Check, X } from 'lucide-react';
import {
    INDUSTRIES, INDUSTRY_NOTE, HOW_WE_WORK, COMPARISON, AUDIT_STEPS,
} from '../site/industryData';
import { auditLink } from '../site/siteLinks';
import { IndustryGroups } from '../home/IndustriesSection';
import LayersDiagram from '../site/LayersDiagram';
import { CatalogueSection } from '../site/Catalogue';
import '../site/industries.css';

// One industry module. Its photo drifts against the scroll.
function Module({ ind, i }) {
    const ref = useRef(null);
    const still = useReducedMotion();
    const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
    const y = useTransform(scrollYProgress, [0, 1], ['-8%', '8%']);
    const Icon = ind.icon;
    const no = String(i + 1).padStart(2, '0');
    return (
        <section ref={ref} id={ind.slug} className={`op-section op-ind-module ${i % 2 === 0 ? 'op-section-tint' : 'is-flip'}`}>
            <div className="op-wrap op-ind-module-grid">
                <div className="op-ind-lead">
                    <div className="op-ind-module-photo">
                        <motion.img src={ind.image} alt={ind.imageAlt} loading="lazy" style={still ? undefined : { y, scale: 1.18 }} />
                        <span className="op-ind-module-no" aria-hidden="true">{no}</span>
                        <span className="op-ind-photo-icon"><Icon size={18} /></span>
                    </div>
                    <span className="op-ind-count">Module {no} / {String(INDUSTRIES.length).padStart(2, '0')}</span>
                    <h2>{ind.name}</h2>
                    <span className="op-ind-tagline">{ind.tagline}</span>
                    <p>{ind.summary}</p>
                    {ind.note && <p className="op-ind-note">{ind.note}</p>}
                </div>
                <IndustryGroups industry={ind} />
            </div>
        </section>
    );
}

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
                </div>
                <div className="op-wrap op-wrap-wide">
                    <nav className="op-ind-cards" aria-label="Industries on this page">
                        {INDUSTRIES.map(({ slug, name, image, icon: Icon }, i) => (
                            <motion.a
                                key={slug} href={`#${slug}`} className={`op-ind-card f${i}`}
                                initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.7, delay: 0.25 + i * 0.1, ease: [0.2, 0.7, 0.2, 1] }}
                            >
                                <img src={image} alt="" />
                                <span><Icon size={15} /> {name}</span>
                            </motion.a>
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
                    <LayersDiagram />
                </div>
            </section>

            {INDUSTRIES.map((ind, i) => <Module key={ind.slug} ind={ind} i={i} />)}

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

            <CatalogueSection source="industries" />

            <section className="op-section op-ind-audit-sec">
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
