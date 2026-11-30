// The public site's footer, the same on the home page and every footer page.
import React from 'react';
import { FOOTER, CONTACT_EMAIL } from './siteLinks';

export default function SiteFooter() {
    return (
        <footer className="op-footer">
            <div className="op-wrap op-footer-grid">
                <div className="op-footer-brand">
                    <a href="/" aria-label="Opstead home"><img src="/opstead-logo-white.png" alt="Opstead" /></a>
                    <p>The agentic operating system for businesses.</p>
                    <a className="op-footer-mail" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
                </div>
                {FOOTER.map((col) => (
                    <div key={col.title}>
                        <h4>{col.title}</h4>
                        {col.links.map((l) => <a key={l.href + l.label} href={l.href}>{l.label}</a>)}
                    </div>
                ))}
            </div>
            <div className="op-wrap op-footer-base"><span>© {new Date().getFullYear()} Opstead</span></div>
        </footer>
    );
}
