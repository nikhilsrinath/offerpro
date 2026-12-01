// The Product Catalogue download. A visitor gives a name and an email, the
// request is recorded (public.request_catalogue, migration 0126) and the PDF
// downloads. Someone who has already filled the form on this browser goes
// straight to the download. If recording fails for a reason other than bad
// input or too many tries, the download still goes ahead: the visitor did
// their part.
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { Download, X, CheckCircle2, FileText, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import './catalogue.css';

export const CATALOGUE_URL = '/downloads/opstead-product-catalogue.pdf';
const FILE_NAME = 'Opstead Product Catalogue.pdf';
const DONE_KEY = 'op-catalogue-requested';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const remembered = () => { try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return false; } };
const remember = () => { try { localStorage.setItem(DONE_KEY, '1'); } catch { /* private mode */ } };

function startDownload() {
    const a = document.createElement('a');
    a.href = CATALOGUE_URL;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

function CatalogueModal({ source, onClose }) {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [trap, setTrap] = useState('');
    const [state, setState] = useState(() => (remembered() ? 'done' : 'form'));
    const [error, setError] = useState('');
    const first = useRef(null);
    const box = useRef(null);
    const titleId = useId();

    useEffect(() => {
        const prev = document.activeElement;
        (first.current || box.current)?.focus();
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
            if (e.key !== 'Tab' || !box.current) return;
            const items = box.current.querySelectorAll('button, a[href], input:not([tabindex="-1"])');
            const list = [...items].filter((el) => !el.disabled);
            if (!list.length) return;
            const [a, z] = [list[0], list[list.length - 1]];
            if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
            else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        };
        document.addEventListener('keydown', onKey);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = overflow;
            prev?.focus?.();
        };
    }, [onClose]);

    const submit = async (e) => {
        e.preventDefault();
        setError('');
        const n = name.trim();
        const m = email.trim();
        if (!n) { setError('Please enter your name.'); return; }
        if (!EMAIL_RE.test(m)) { setError('Please enter a valid email address.'); return; }
        setState('sending');
        if (!trap) {
            const { error: err } = await supabase.rpc('request_catalogue', { p_name: n, p_email: m, p_source: source });
            if (err && (err.code === '22023' || err.code === '54000')) {
                setError(err.message);
                setState('form');
                return;
            }
            if (err) console.warn('Catalogue request was not recorded:', err.message);
        }
        remember();
        setState('done');
        startDownload();
    };

    return createPortal(
        <div className="op-landing op-cat-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="op-cat-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box} tabIndex={-1}>
                <button type="button" className="op-cat-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
                <div className="op-cat-modal-art" aria-hidden="true">
                    <img src="/site/catalogue-p01.jpg" alt="" />
                </div>
                <div className="op-cat-modal-body">
                    {state === 'done' ? (
                        <div className="op-cat-done">
                            <CheckCircle2 size={28} />
                            <h3 id={titleId}>Your Catalogue Is Downloading</h3>
                            <p>If it did not start, use the button below. Questions? Write to <a href="mailto:info@agentrive.com">info@agentrive.com</a>.</p>
                            <a href={CATALOGUE_URL} download={FILE_NAME} className="op-btn op-btn-ink op-btn-lg"><Download size={16} /> Download Again</a>
                        </div>
                    ) : (
                        <form onSubmit={submit} noValidate>
                            <span className="op-cat-kicker"><FileText size={14} /> Product Catalogue · PDF · 24 pages</span>
                            <h3 id={titleId}>Get The Opstead Catalogue</h3>
                            <p className="op-cat-lead">The three layers, all fifteen agents, the four industry modules and the plans, in one document.</p>
                            <label className="op-cat-field">
                                <span>Name</span>
                                <input ref={first} type="text" autoComplete="name" value={name} maxLength={120}
                                    onChange={(e) => setName(e.target.value)} required />
                            </label>
                            <label className="op-cat-field">
                                <span>Email</span>
                                <input type="email" autoComplete="email" inputMode="email" value={email} maxLength={254}
                                    onChange={(e) => setEmail(e.target.value)} required />
                            </label>
                            {/* Left empty by people; bots fill it. */}
                            <input className="op-cat-trap" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true"
                                value={trap} onChange={(e) => setTrap(e.target.value)} name="website" />
                            {error && <p className="op-cat-error" role="alert">{error}</p>}
                            <button type="submit" className="op-btn op-btn-red op-btn-lg op-cat-submit" disabled={state === 'sending'}>
                                {state === 'sending' ? <><Loader2 size={16} className="op-cat-spin" /> Preparing</> : <><Download size={16} /> Download Catalogue</>}
                            </button>
                            <p className="op-cat-fine">We use your details only to follow up about Opstead. See our <Link to="/privacy" onClick={onClose}>Privacy Policy</Link>.</p>
                        </form>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}

/** A button that opens the catalogue form. `source` says where on the site it was. */
export function CatalogueButton({ source, className = 'op-btn op-btn-red op-btn-lg', children }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" className={className} onClick={() => setOpen(true)}>
                {children || <><Download size={16} /> Download Catalogue</>}
            </button>
            {open && <CatalogueModal source={source} onClose={() => setOpen(false)} />}
        </>
    );
}

const PAGES = [
    { src: '/site/catalogue-p16.jpg', rest: { rotate: 9, x: 70, y: 18 }, fan: { rotate: 16, x: 150, y: 26 } },
    { src: '/site/catalogue-p07.jpg', rest: { rotate: 4, x: 36, y: 8 }, fan: { rotate: 7, x: 78, y: 8 } },
    { src: '/site/catalogue-p01.jpg', rest: { rotate: -3, x: 0, y: 0 }, fan: { rotate: -5, x: 0, y: -6 } },
];

/** The band that offers the catalogue, with its pages fanned beside the copy. */
export function CatalogueSection({ source }) {
    const still = useReducedMotion();
    const [fan, setFan] = useState(false);
    const stack = useRef(null);
    const seen = useInView(stack, { once: true, amount: 0.3 });
    return (
        <section className="op-section op-cat" id="catalogue">
            <div className="op-wrap">
                <div className="op-cat-band">
                    <div className="op-cat-copy">
                        <span className="op-cat-kicker op-cat-kicker-light"><FileText size={14} /> Free download</span>
                        <h2>Take Opstead <br />With You</h2>
                        <p>The full product catalogue: how the three layers fit, every agent on the roster, the four industry modules and the plans. Share it with your team.</p>
                        <ul className="op-cat-points">
                            <li>24 pages</li><li>15 AI agents</li><li>4 industry modules</li>
                        </ul>
                        <CatalogueButton source={source} />
                    </div>
                    <div className="op-cat-stack" aria-hidden="true" ref={stack}
                        onPointerEnter={() => setFan(true)} onPointerLeave={() => setFan(false)}>
                        {PAGES.map(({ src, rest, fan: open }, i) => (
                            <motion.img
                                key={src} src={src} alt="" loading="lazy" className="op-cat-page"
                                initial={still ? false : { opacity: 0, y: 80, x: 0, rotate: 0 }}
                                animate={still || seen ? { opacity: 1, ...(fan ? open : rest) } : undefined}
                                transition={{ type: 'spring', stiffness: 110, damping: 15, delay: still ? 0 : i * 0.08 }}
                                style={{ zIndex: i }}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
