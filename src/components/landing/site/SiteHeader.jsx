// The public site's top bar: the home page and every footer page use this one.
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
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

    return (
        <header className={`op-nav ${scrolled ? 'is-scrolled' : ''}`}>
            <div className="op-nav-inner">
                <a href="/" className="op-logo" aria-label="Opstead home"><img src="/opstead-logo.png" alt="Opstead" /></a>
                <nav className="op-nav-links" aria-label="Main">
                    {NAV.map((n) => <a key={n.label} href={navHref(n, onHome)}>{n.label}</a>)}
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
                    {NAV.map((n) => <a key={n.label} href={navHref(n, onHome)} onClick={() => setMenuOpen(false)}>{n.label}</a>)}
                    <button type="button" className="op-btn op-btn-outline" onClick={signIn}>Sign In</button>
                </div>
            )}
        </header>
    );
}
