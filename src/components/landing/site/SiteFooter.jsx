// The public site's footer, the same on the home page and every footer page.
import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, Linkedin } from 'lucide-react';
import {
    FOOTER, CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_HREF, AGENTRIVE_URL, LINKEDIN_URL,
} from './siteLinks';

export default function SiteFooter() {
    return (
        <footer className="op-footer">
            <div className="op-wrap op-footer-grid">
                <div className="op-footer-brand">
                    <Link to="/" aria-label="Opstead home"><img src="/opstead-logo.png" alt="Opstead" /></Link>
                    <p>The agentic operating system for businesses.</p>
                    <div className="op-footer-contact">
                        <a href={`mailto:${CONTACT_EMAIL}`}><Mail size={14} /> {CONTACT_EMAIL}</a>
                        <a href={CONTACT_PHONE_HREF}><Phone size={14} /> {CONTACT_PHONE}</a>
                        <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer"><Linkedin size={14} /> Agentrive on LinkedIn</a>
                    </div>
                </div>
                {FOOTER.map((col) => (
                    <div key={col.title}>
                        <h4>{col.title}</h4>
                        {col.links.map((l) => <Link key={l.href + l.label} to={l.href}>{l.label}</Link>)}
                    </div>
                ))}
            </div>
            <div className="op-wrap op-footer-base">
                <span>© {new Date().getFullYear()} Opstead</span>
                <span>A product of <a href={AGENTRIVE_URL} target="_blank" rel="noopener noreferrer">Agentrive</a></span>
            </div>
        </footer>
    );
}
