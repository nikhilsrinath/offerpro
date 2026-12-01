// The home page's Industry layer: the four industry modules, one tab at a
// time, each with its photo. While the section is in view the tabs advance on
// their own (a bar fills on the active tab) until someone picks one. The full
// write-up of each is on the Industries page (/industries).
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { INDUSTRIES, INDUSTRY_NOTE } from '../site/industryData';
import '../site/industries.css';

export function IndustryGroups({ industry, animate = false }) {
    return (
        <div className="op-ind-groups">
            {industry.groups.map((g, gi) => (
                <motion.div
                    key={g.title} className="op-ind-group"
                    initial={animate ? { opacity: 0, y: 16 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: animate ? 0.1 + gi * 0.08 : 0 }}
                >
                    <h4>{g.title}</h4>
                    <ul>{g.items.map((it) => <li key={it}>{it}</li>)}</ul>
                </motion.div>
            ))}
        </div>
    );
}

export default function IndustriesSection() {
    const [active, setActive] = useState(0);
    const still = useReducedMotion();
    const [auto, setAuto] = useState(true);
    const sectionRef = useRef(null);
    const inView = useInView(sectionRef, { amount: 0.4 });
    const ind = INDUSTRIES[active];
    const Icon = ind.icon;
    const playing = auto && !still && inView;

    const pick = (i) => { setAuto(false); setActive(i); };

    // Arrow keys move between tabs, as a tab list should.
    const onKey = (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = (active + step + INDUSTRIES.length) % INDUSTRIES.length;
        pick(next);
        document.getElementById(`op-ind-tab-${INDUSTRIES[next].slug}`)?.focus();
    };

    return (
        <section className="op-section op-section-tint" id="industries" ref={sectionRef}>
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
                            onClick={() => pick(i)}
                        >
                            <TabIcon size={16} /> {name}
                            {i === active && playing && (
                                <span className="op-ind-timer" onAnimationEnd={() => setActive((a) => (a + 1) % INDUSTRIES.length)} />
                            )}
                        </button>
                    ))}
                </div>

                <div className="op-ind-panel op-reveal" id="op-ind-panel" role="tabpanel" aria-labelledby={`op-ind-tab-${ind.slug}`}
                    onPointerDown={() => setAuto(false)}>
                    <div className="op-ind-panel-in">
                        <div className="op-ind-photo">
                            <AnimatePresence initial={false}>
                                <motion.img
                                    key={ind.slug} src={ind.image} alt={ind.imageAlt} loading="lazy"
                                    initial={still ? false : { opacity: 0, scale: 1.12 }}
                                    animate={{ opacity: 1, scale: 1.02 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ opacity: { duration: 0.6 }, scale: { duration: 7, ease: 'easeOut' } }}
                                />
                            </AnimatePresence>
                            <div className="op-ind-photo-copy">
                                <span className="op-ind-photo-icon"><Icon size={18} /></span>
                                <motion.div key={ind.slug} initial={still ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.1 }}>
                                    <span className="op-ind-tagline">{ind.tagline}</span>
                                    <h3>{ind.name}</h3>
                                </motion.div>
                            </div>
                        </div>
                        <div className="op-ind-side">
                            <p className="op-ind-summary">{ind.summary}</p>
                            <IndustryGroups key={ind.slug} industry={ind} animate={!still} />
                            <div className="op-ind-side-foot">
                                {ind.note && <p className="op-ind-note">{ind.note}</p>}
                                <Link to={`/industries#${ind.slug}`} className="op-more">See the {ind.name} module <ArrowRight size={14} /></Link>
                            </div>
                        </div>
                    </div>
                </div>

                <p className="op-ind-foot">
                    {INDUSTRY_NOTE} <Link to="/industries">How we build them <ArrowRight size={13} /></Link>
                </p>
            </div>
        </section>
    );
}
