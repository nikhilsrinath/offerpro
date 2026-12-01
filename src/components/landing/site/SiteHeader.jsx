// The public site's top bar: the home page and every footer page use this one.
// Links move between pages inside the app (no reload), so there is no loading
// screen between them. On the home page the link for the section in view is
// highlighted (light blue, the app's selection colour).
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, X, ChevronDown, ArrowRight } from 'lucide-react';
import { NAV, navHref, PRODUCT_MENU } from './siteLinks';

// The home page sections the header follows while scrolling.
const SPY = ['product', 'features', 'ai', 'industries', 'why'];

function useSectionInView(enabled) {
    const [current, setCurrent] = useState(null);
    useEffect(() => {
        if (!enabled) return undefined;
        const onScroll = () => {
            const line = window.innerHeight * 0.35;
            let hit = null;
            for (const id of SPY) {
                const el = document.getElementById(id);
                if (!el) continue;
                const r = el.getBoundingClientRect();
                if (r.top <= line && r.bottom > line) hit = id;
            }
            setCurrent(hit);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
    }, [enabled]);
    return current;
}

function ProductMenu({ onHome, current }) {
    const [open, setOpen] = useState(false);
    const wrap = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
    }, [open]);
    const close = () => setOpen(false);
    return (
        <div className="op-menu" ref={wrap} onMouseLeave={close}>
            <button type="button" className={`op-menu-trigger ${current === 'product' ? 'is-current' : ''}`}
                aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} onMouseEnter={() => setOpen(true)}>
                Product <ChevronDown size={14} />
            </button>
            {open && (
                <div className="op-menu-panel" role="menu">
                    <div className="op-menu-grid">
                        {PRODUCT_MENU.map(({ href, label, desc, icon: Icon }) => (
                            <Link key={href} to={href} role="menuitem" className="op-menu-item" onClick={close}>
                                <span className="op-menu-icon"><Icon size={16} /></span>
                                <span><b>{label}</b><small>{desc}</small></span>
                            </Link>
                        ))}
                    </div>
                    {onHome
                        ? <a href="#product" className="op-menu-foot" onClick={close}>Take the product tour <ArrowRight size={14} /></a>
                        : <Link to="/#product" className="op-menu-foot" onClick={close}>Take the product tour <ArrowRight size={14} /></Link>}
                </div>
            )}
        </div>
    );
}

export default function SiteHeader({ onHome = false, onSignIn }) {
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const current = useSectionInView(onHome);
    const signIn = () => (onSignIn ? onSignIn() : navigate('/login'));
    const getStarted = () => navigate('/signup');

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 24);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // On the home page the section links are plain anchors; elsewhere they are
    // in-app links back to the home page's section.
    const navLink = (item, onClick) => {
        const cls = item.section && item.section === current ? 'is-current' : undefined;
        return onHome
            ? <a key={item.label} href={navHref(item, true)} onClick={onClick} className={cls} aria-current={cls ? 'location' : undefined}>{item.label}</a>
            : <Link key={item.label} to={navHref(item, false)} onClick={onClick}>{item.label}</Link>;
    };

    return (
        <header className={`op-nav ${scrolled ? 'is-scrolled' : ''}`}>
            <div className="op-nav-inner">
                <Link to="/" className="op-logo" aria-label="Opstead home"><img src="/opstead-logo.png" alt="Opstead" /></Link>
                <nav className="op-nav-links" aria-label="Main">
                    <ProductMenu onHome={onHome} current={current} />
                    {NAV.map((n) => navLink(n))}
                </nav>
                <div className="op-nav-actions">
                    <button type="button" className="op-btn op-btn-text" onClick={signIn}>Sign In</button>
                    <button type="button" className="op-btn op-btn-ink" onClick={getStarted}>Get Started</button>
                    <button type="button" className="op-menu-btn" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
                        {menuOpen ? <X size={20} /> : <Menu size={20} />}
                    </button>
                </div>
            </div>
            {menuOpen && (
                <div className="op-mobile-menu">
                    <span className="op-mobile-label">Product</span>
                    <div className="op-mobile-products">
                        {PRODUCT_MENU.map(({ href, label, icon: Icon }) => (
                            <Link key={href} to={href} onClick={() => setMenuOpen(false)}><Icon size={15} /> {label}</Link>
                        ))}
                    </div>
                    {NAV.map((n) => navLink(n, () => setMenuOpen(false)))}
                    <button type="button" className="op-btn op-btn-outline" onClick={signIn}>Sign In</button>
                </div>
            )}
        </header>
    );
}
