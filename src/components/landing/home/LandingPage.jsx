// The public home page at "/". Product screens are static replicas from
// ProductScreens.jsx; nothing here reads tenant data.
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    Receipt, FileText, ArrowRight, Wallet, Users, Sparkles, Plus, Globe,
    PieChart, FolderKanban, Handshake, ArrowUp, ShieldCheck, Lock, CalendarClock,
    QrCode, MessageCircle, KeyRound, PlugZap, Mail, FileDown,
} from 'lucide-react';
import {
    Scaled, AppWindow, Chip, Avatar,
    DashboardScreen, ProjectsScreen, CrmScreen, FinancialsScreen, AiScreen,
} from './ProductScreens';
import { InvoicesMini, BillMini, PayrollMini, TodayMini, DocumentsMini, CalendarMini } from './featureMinis';
import NeuralsSection from './NeuralsSection';
import IndustriesSection from './IndustriesSection';
import { SystemSection } from '../site/LayersDiagram';
import { CatalogueSection } from '../site/Catalogue';
import { WhyStory, StepsStory } from './ScrollStory';
import SiteHeader from '../site/SiteHeader';
import SiteFooter from '../site/SiteFooter';
import { demoLink } from '../site/siteLinks';
import { useSiteMeta } from '../site/useSiteMeta';
import './landing.css';

const SCREENS = [
    { id: 'dashboard', label: 'Dashboard', icon: PieChart, Component: DashboardScreen },
    { id: 'projects', label: 'Projects', icon: FolderKanban, Component: ProjectsScreen },
    { id: 'crm', label: 'CRM', icon: Handshake, Component: CrmScreen },
    { id: 'financials', label: 'Financials', icon: Wallet, Component: FinancialsScreen },
    { id: 'ai', label: 'AI', icon: Sparkles, Component: AiScreen },
];

const reducedMotion = () => typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ─────────────── Hero product tour ─────────────── */

function ProductTour() {
    const [active, setActive] = useState(0);
    const [auto, setAuto] = useState(() => !reducedMotion());
    const Screen = SCREENS[active].Component;
    const pick = (i) => { setAuto(false); setActive(i); };
    return (
        <div className="op-tour" id="product">
            <div className="op-tour-tabs" role="tablist" aria-label="Opstead screens">
                {SCREENS.map(({ id, label, icon: Icon }, i) => (
                    <button
                        key={id} type="button" role="tab" aria-selected={i === active}
                        className={`op-tour-tab ${i === active ? 'is-active' : ''}`}
                        onClick={() => pick(i)}
                    >
                        <Icon size={15} /> {label}
                        {i === active && auto && (
                            <span
                                className="op-tour-timer"
                                onAnimationEnd={() => setActive((a) => (a + 1) % SCREENS.length)}
                            />
                        )}
                    </button>
                ))}
            </div>
            <div className="op-tour-stage">
                <Scaled width={1120} className="op-tour-window">
                    <div key={SCREENS[active].id} className="op-screen-in"><Screen /></div>
                </Scaled>
            </div>
        </div>
    );
}

const FEATURES = [
    { title: 'Clients And Billing', body: 'GST invoices, quotations and receipts. A receipt settles the oldest invoices first, so balances are never worked out by hand.', Mini: InvoicesMini, span: 2, href: '/product/clients-and-billing' },
    { title: 'Vendors And Bills', body: 'Upload a bill, record a payment, and see what each vendor is owed across every project.', Mini: BillMini, href: '/product/vendors-and-bills' },
    { title: 'People And Payroll', body: 'Employee registry, attendance and one-click salary pay that posts straight to the ledger.', Mini: PayrollMini, href: '/product/people-and-payroll' },
    { title: 'Today', body: 'One page each morning with the cash, tasks, deadlines and deals that need you.', Mini: TodayMini, span: 2, href: '/product/ai' },
    { title: 'Documents', body: 'Offer letters, NDAs, MoUs, quotations and certificates on your letterhead, ready to sign.', Mini: DocumentsMini, span: 2, href: '/product/documents' },
    { title: 'Workspace', body: 'A private calendar, task list and notes for every person on the team.', Mini: CalendarMini },
];

/* ─────────────── Steps ─────────────── */

function CompanyStep() {
    return (
        <AppWindow active="company" path="settings/company-profile" railCollapsed>
            <div className="opm-head"><div><h4>Company Profile</h4><p>Used on invoices, letters and reports</p></div></div>
            <div className="op-form">
                {[['Company Name', 'Kestrel Studio'], ['Country', 'India'], ['State', 'Karnataka'], ['Currency', 'INR, Indian Rupee'], ['GSTIN', '29ABCDE1234F1Z5']].map(([k, v]) => (
                    <div key={k} className="op-form-row"><span>{k}</span><span className="op-input">{v}</span></div>
                ))}
                <div className="op-form-row"><span>Logo</span><span className="op-upload"><span className="opm-org-mark">K</span> kestrel-logo.png</span></div>
            </div>
        </AppWindow>
    );
}

function PeopleStep() {
    const rows = [['Harbor Developers', 'Real estate', 'Client', 3], ['Larkspur Hotels', 'Hospitality', 'Client', 2], ['Arcline Prints', 'Printing', 'Vendor', 4], ['Stoneworks Supply', 'Materials', 'Vendor', 1]];
    return (
        <AppWindow active="clients" path="clients/directory" railCollapsed>
            <div className="opm-head"><div><h4>Directory</h4><p>Clients and vendors, linked to projects</p></div><div className="opm-head-actions"><span className="opm-btn opm-btn-dark"><Plus size={12} /> Add Client</span></div></div>
            <div className="opm-table">
                <div className="opm-tr opm-th op-dir"><span>Name</span><span>Industry</span><span>Type</span><span className="r">Projects</span></div>
                {rows.map(([n, ind, t, p]) => (
                    <div key={n} className="opm-tr op-dir"><span><b>{n}</b></span><span className="muted">{ind}</span><span><Chip tone={t === 'Client' ? 'teal' : 'soft'}>{t}</Chip></span><span className="r">{p}</span></div>
                ))}
            </div>
        </AppWindow>
    );
}

function TodayStep() {
    return (
        <AppWindow active="today" path="today" railCollapsed>
            <TodayMini />
        </AppWindow>
    );
}

const STEPS = [
    { title: 'Set Up Your Company', body: 'Add your name, logo, country and currency. Invoices, letters and tax fields follow from there.', Screen: CompanyStep },
    { title: 'Bring In Your Clients, Vendors And Team', body: 'Add them once in the directory and link them to projects. Roles decide who sees what.', Screen: PeopleStep },
    { title: 'Run The Day From Today', body: 'Open Opstead each morning to the cash, tasks and deadlines that need you, then act on them in place.', Screen: TodayStep },
];

/* ─────────────── Hero trust line, facts, customer quotes ─────────────── */

const TRUST = [
    { icon: ShieldCheck, label: 'GST And TDS Ready' },
    { icon: Lock, label: 'Role-Based Access' },
    { icon: Sparkles, label: 'AI That Shows Its Sources' },
];

const FACTS = [
    ['9', 'Connected Modules', 'Projects to payroll, one login'],
    ['5', 'AI Agents', 'Watching deadlines, cash and deals'],
    ['1', 'Workspace', 'For the whole company'],
    ['0', 'Spreadsheets To Reconcile', 'Each entry posts everywhere it belongs'],
];

// Things Opstead works with today (each one is in the app).
const WORKS_WITH = [
    { icon: ShieldCheck, label: 'GST And TDS' },
    { icon: QrCode, label: 'UPI Payments' },
    { icon: MessageCircle, label: 'WhatsApp Sharing' },
    { icon: KeyRound, label: 'Google Sign-In' },
    { icon: PlugZap, label: 'Apollo.io' },
    { icon: Mail, label: 'Email' },
    { icon: FileDown, label: 'PDF And CSV Export' },
];

// Real customer quotes only: the section stays hidden while this is empty.
// Each entry: { quote, name, role, company }.
const QUOTES = [];

/* ─────────────── Back to top ─────────────── */

function ToTop() {
    const [show, setShow] = useState(false);
    useEffect(() => {
        const onScroll = () => setShow(window.scrollY > 700);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);
    const up = () => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    return (
        <button type="button" className={`op-totop ${show ? 'is-on' : ''}`} onClick={up}
            aria-label="Back to the top" title="Back to the top" tabIndex={show ? 0 : -1}>
            <ArrowUp size={18} />
        </button>
    );
}

/* ─────────────── Phone sign-up bar ─────────────── */

// On phones, once the hero is behind you, Start Free stays within reach.
function PhoneCta({ onStart }) {
    const [show, setShow] = useState(false);
    useEffect(() => {
        const onScroll = () => {
            const hero = document.querySelector('.op-hero');
            const cta = document.querySelector('.op-cta');
            const pastHero = hero ? hero.getBoundingClientRect().bottom < 0 : window.scrollY > 600;
            const atCta = cta ? cta.getBoundingClientRect().top < window.innerHeight : false;
            setShow(pastHero && !atCta);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);
    useEffect(() => {
        document.documentElement.classList.toggle('op-phone-cta-on', show);
        return () => document.documentElement.classList.remove('op-phone-cta-on');
    }, [show]);
    return (
        <div className={`op-phone-cta ${show ? 'is-on' : ''}`} aria-hidden={!show}>
            <span><b>Run your company on Opstead</b><small>Free to start, no card needed</small></span>
            <button type="button" className="op-btn op-btn-red" onClick={onStart} tabIndex={show ? 0 : -1}>Start Free</button>
        </div>
    );
}

/* ─────────────── Page ─────────────── */

const FAQ = [
    ['Is Opstead ready for GST and TDS?', 'Yes. Invoices and bills carry GST per line, people and labour payments carry TDS, and the tax view adds them up for filing.'],
    ['Can we bill in our own currency?', 'Each company sets its country, state and currency in the profile, and every figure across the app uses it.'],
    ['Who on the team can see what?', 'Owners and admins decide per role. Employees get their own portal for tasks, attendance and documents, without the books.'],
    ['Where do AI answers come from?', 'Only from your own records. Each answer says what it read, such as how many invoices and receipts, so you can check it.'],
    ['Can clients see their invoices?', 'Yes. Share a portal link and the client sees their invoices and documents, nothing else.'],
];

export default function LandingPage({ onEnter }) {
    const navigate = useNavigate();
    const { hash } = useLocation();
    useSiteMeta('/');
    const signIn = () => (onEnter ? onEnter() : navigate('/login'));
    const getStarted = () => navigate('/signup');

    useEffect(() => {
        const root = document.documentElement;
        const prev = root.getAttribute('data-theme');
        root.setAttribute('data-theme', 'light');
        return () => root.setAttribute('data-theme', prev || 'light');
    }, []);

    // Sections rise in as they come into view. Without JS, or with reduced
    // motion, nothing is hidden: the hidden state needs .op-reveal-on on the root.
    useEffect(() => {
        if (reducedMotion() || typeof IntersectionObserver === 'undefined') return undefined;
        const root = document.querySelector('.op-landing');
        const io = new IntersectionObserver((entries) => entries.forEach((e) => {
            if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
        }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
        document.querySelectorAll('.op-reveal').forEach((el) => {
            if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-in');
            else io.observe(el);
        });
        root?.classList.add('op-reveal-on');
        return () => io.disconnect();
    }, []);

    // Arriving from another page's menu (/#features): go to that section, else the top.
    useEffect(() => {
        const el = hash ? document.getElementById(hash.slice(1)) : null;
        if (el) el.scrollIntoView();
        else window.scrollTo(0, 0);
    }, [hash]);

    return (
        <div className="op-landing">
            <SiteHeader onHome onSignIn={signIn} />

            <section className="op-hero">
                <div className="op-sky" aria-hidden="true"><i className="c1" /><i className="c2" /><i className="c3" /><i className="c4" /></div>
                <div className="op-wrap op-hero-copy">
                    <h1>An <span className="op-accent">Agentic</span> Operating System <br />For Businesses</h1>
                    <p>Projects, clients, ledgers, payroll and documents in one workspace, with AI that answers from your own books.</p>
                    <div className="op-hero-ctas">
                        <button type="button" className="op-btn op-btn-red op-btn-lg" onClick={getStarted}>Start Free</button>
                        <a href="#product" className="op-btn op-btn-outline op-btn-lg">Tour The Product</a>
                    </div>
                    <ul className="op-trust">
                        {TRUST.map(({ icon: Icon, label }) => <li key={label}><Icon size={14} /> {label}</li>)}
                    </ul>
                </div>
                <div className="op-wrap op-wrap-wide"><ProductTour /></div>
            </section>

            <section className="op-band">
                <div className="op-wrap">
                    <div className="op-facts op-reveal">
                        {FACTS.map(([n, label, sub]) => (
                            <div key={label} className="op-fact">
                                <b>{n}</b>
                                <span>{label}</span>
                                <small>{sub}</small>
                            </div>
                        ))}
                    </div>
                    <p className="op-band-for">Works for any business. Built with founding clients in <a href="#industries">construction and design, real estate, healthcare and finance</a>.</p>
                    <div className="op-works">
                        <span className="op-works-label">Works with what you already use</span>
                        <ul>
                            {WORKS_WITH.map(({ icon: Icon, label }) => <li key={label}><Icon size={15} /> {label}</li>)}
                        </ul>
                    </div>
                </div>
            </section>

            <SystemSection />

            <section className="op-section" id="features">
                <div className="op-wrap">
                    <div className="op-section-head">
                        <h2>Everything Your Company Runs On, <br />Already Connected</h2>
                        <p>Record a payment once. It lands in the project, the client ledger, your P&amp;L and your GST report.</p>
                    </div>
                    <div className="op-bento">
                        {FEATURES.map(({ title, body, Mini, span, href }) => (
                            <article key={title} className={`op-feature op-reveal ${span === 2 ? 'span-2' : ''}`}>
                                <div className="op-feature-copy">
                                    <h3>{title}</h3><p>{body}</p>
                                    {href && <Link to={href} className="op-more">See how it works <ArrowRight size={14} /></Link>}
                                </div>
                                <div className="op-feature-ui" aria-hidden="true"><Mini /></div>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <NeuralsSection />

            <IndustriesSection />

            <WhyStory />

            <StepsStory steps={STEPS} />

            {QUOTES.length > 0 && (
                <section className="op-section op-section-tint" id="customers">
                    <div className="op-wrap">
                        <div className="op-section-head"><h2>Teams Running On Opstead</h2></div>
                        <div className="op-quotes">
                            {QUOTES.map(({ quote, name, role, company }) => (
                                <figure key={name} className="op-quote op-reveal">
                                    <blockquote>{quote}</blockquote>
                                    <figcaption><b>{name}</b><span>{role}, {company}</span></figcaption>
                                </figure>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            <CatalogueSection source="home" />

            <section className="op-section" id="faq">
                <div className="op-wrap op-faq-grid">
                    <div className="op-section-head op-left">
                        <h2>Questions Teams Ask First</h2>
                        <p>Something else on your mind? <Link to="/support">Talk to us</Link>.</p>
                    </div>
                    <div className="op-faq">
                        {FAQ.map(([q, a]) => (
                            <details key={q}>
                                <summary>{q}<Plus size={18} /></summary>
                                <p>{a}</p>
                            </details>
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
                    <div className="op-cta-icons" aria-hidden="true">
                        {[Wallet, Users, Receipt, FileText, Sparkles, Globe].map((Icon, i) => <span key={i}><Icon size={18} /></span>)}
                    </div>
                </div>
            </section>

            <SiteFooter />
            <ToTop />
            <PhoneCta onStart={getStarted} />
        </div>
    );
}
