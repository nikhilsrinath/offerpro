// The public site's top bar: the home page and every footer page use this one.
// Links move between pages inside the app (no reload), so there is no loading
// screen between them.
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, X, ArrowLeft } from 'lucide-react';
import { NAV, navHref } from './siteLinks';

export default function SiteHeader({ onHome = false, onSignIn }) {
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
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
    const navLink = (item, onClick) => (onHome
        ? <a key={item.label} href={navHref(item, true)} onClick={onClick}>{item.label}</a>
        : <Link key={item.label} to={navHref(item, false)} onClick={onClick}>{item.label}</Link>);

    return (
        <header className={`op-nav ${scrolled ? 'is-scrolled' : ''}`}>
            <div className="op-nav-inner">
                <div className="op-nav-brand">
                    {!onHome && (
                        <Link to="/" className="op-back" aria-label="Back to the home page" title="Back to the home page">
                            <ArrowLeft size={18} />
                        </Link>
                    )}
                    <Link to="/" className="op-logo" aria-label="Opstead home"><img src="/opstead-logo.png" alt="Opstead" /></Link>
                </div>
                <nav className="op-nav-links" aria-label="Main">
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
                    {NAV.map((n) => navLink(n, () => setMenuOpen(false)))}
                    <button type="button" className="op-btn op-btn-outline" onClick={signIn}>Sign In</button>
                </div>
            )}
        </header>
    );
}
