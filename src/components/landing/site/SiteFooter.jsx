// The public site's footer, the same on the home page and every footer page.
import React from 'react';
import { Link } from 'react-router-dom';
import { FOOTER, CONTACT_EMAIL } from './siteLinks';

export default function SiteFooter() {
    return (
        <footer className="op-footer">
            <div className="op-wrap op-footer-grid">
                <div className="op-footer-brand">
                    <Link to="/" aria-label="Opstead home"><img src="/opstead-logo.png" alt="Opstead" /></Link>
                    <p>The agentic operating system for businesses.</p>
                    <a className="op-footer-mail" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
                </div>
                {FOOTER.map((col) => (
                    <div key={col.title}>
                        <h4>{col.title}</h4>
                        {col.links.map((l) => <Link key={l.href + l.label} to={l.href}>{l.label}</Link>)}
                    </div>
                ))}
            </div>
            <div className="op-wrap op-footer-base"><span>© {new Date().getFullYear()} Opstead</span></div>
        </footer>
    );
}
