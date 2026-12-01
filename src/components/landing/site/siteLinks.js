// The public site's navigation, shared by the home page and every page linked
// from its footer, so the header and footer read the same everywhere.

import { FolderKanban, Handshake, Building2, Users, FileText, Sparkles } from 'lucide-react';

// Header links. Section anchors live on the home page; elsewhere they lead back to it.
// Product is a menu of the product pages (PRODUCT_MENU), not a plain link.
export const NAV = [
    { section: 'features', label: 'Features' },
    { section: 'ai', label: 'AI' },
    { section: 'industries', label: 'Industries' },
    { section: 'why', label: 'Why Opstead' },
    { href: '/pricing', label: 'Pricing' },
];

export const navHref = (item, onHome) => item.href || (onHome ? `#${item.section}` : `/#${item.section}`);

// The header's Product menu: one entry per product page.
export const PRODUCT_MENU = [
    { href: '/product/projects', label: 'Projects', desc: 'Plan, track and see which projects pay', icon: FolderKanban },
    { href: '/product/clients-and-billing', label: 'Clients & Billing', desc: 'CRM, quotations and GST invoices', icon: Handshake },
    { href: '/product/vendors-and-bills', label: 'Vendors & Bills', desc: 'Bills, payments and what you owe', icon: Building2 },
    { href: '/product/people-and-payroll', label: 'People & Payroll', desc: 'Team, attendance, leave and salaries', icon: Users },
    { href: '/product/documents', label: 'Documents', desc: 'Offer letters, agreements, certificates', icon: FileText },
    { href: '/product/ai', label: 'Opstead AI', desc: 'Answers and agents from your own books', icon: Sparkles },
];

// One page per part of the app (src/components/landing/product).
export const PRODUCT_LINKS = [
    { href: '/product/projects', label: 'Projects' },
    { href: '/product/clients-and-billing', label: 'Clients & Billing' },
    { href: '/product/vendors-and-bills', label: 'Vendors & Bills' },
    { href: '/product/people-and-payroll', label: 'People & Payroll' },
    { href: '/product/documents', label: 'Documents' },
    { href: '/product/ai', label: 'Opstead AI' },
    { href: '/pricing', label: 'Pricing' },
];

// One link per industry module, each to its part of the Industries page.
export const INDUSTRY_LINKS = [
    { href: '/industries#construction', label: 'Construction & Design' },
    { href: '/industries#real-estate', label: 'Real Estate' },
    { href: '/industries#healthcare', label: 'Healthcare & Clinics' },
    { href: '/industries#finance', label: 'Finance & Accounting' },
];

export const FOOTER = [
    { title: 'Product', links: PRODUCT_LINKS },
    { title: 'Industries', links: INDUSTRY_LINKS },
    {
        title: 'Resources', links: [
            { href: '/#catalogue', label: 'Product Catalogue' },
            { href: '/documentation', label: 'Documentation' },
            { href: '/support', label: 'Support' },
        ],
    },
    {
        title: 'Company', links: [
            { href: '/privacy', label: 'Privacy' },
            { href: '/terms', label: 'Terms' },
            { href: '/security', label: 'Security' },
        ],
    },
];

export const CONTACT_EMAIL = 'info@agentrive.com';
export const CONTACT_PHONE = '+91 90305 40251';
export const CONTACT_PHONE_HREF = 'tel:+919030540251';
export const AGENTRIVE_URL = 'https://www.agentrive.com';
export const LINKEDIN_URL = 'https://www.linkedin.com/company/agentrive';

// A Gmail draft to the team in a new tab; hold Alt (Option) to use the
// computer's own mail app instead. Spread onto an <a>.
const mailLink = (subject, body) => ({
    href: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(CONTACT_EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
    target: '_blank',
    rel: 'noopener noreferrer',
    onClick: (e) => {
        if (!e.altKey) return;
        e.preventDefault();
        window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    },
});

// Book a Demo, as the Pricing page does.
export const demoLink = mailLink('Opstead demo', `Hi Opstead team,

I'd like a short demo of Opstead for my team.

Company:
Team size:
A good time to talk:

Thanks,
`);

// The free 30-minute automation audit offered on the Industries page.
export const auditLink = mailLink('Free automation audit', `Hi Opstead team,

I'd like to book the free 30-minute automation audit.

Company:
Industry:
Team size:
Where the most time goes today:
A good time to talk:

Thanks,
`);

// The public site's addresses. Their loading screens stay light whatever theme
// the app is set to (index.html keeps its own copy of this list).
const SITE_PATHS = new Set(['/', '/login', '/signup', '/pricing', '/documentation', '/support', '/privacy', '/terms', '/security', '/industries']);
export const isSitePath = (pathname) => SITE_PATHS.has(pathname) || pathname.startsWith('/product/');

// Older public addresses, kept working: each now lands on the page that covers it.
export const SITE_REDIRECTS = {
    '/invoicing': '/product/clients-and-billing',
    '/quotations': '/product/clients-and-billing',
    '/offer-letters': '/product/documents',
    '/legal-documents': '/product/documents',
    '/certificates': '/product/documents',
    '/ai-cofounder': '/product/ai',
    '/changelog': '/',
};
