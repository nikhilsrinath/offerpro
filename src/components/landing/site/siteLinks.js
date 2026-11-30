// The public site's navigation, shared by the home page and every page linked
// from its footer, so the header and footer read the same everywhere.

// Header links. Section anchors live on the home page; elsewhere they lead back to it.
export const NAV = [
    { section: 'product', label: 'Product' },
    { section: 'features', label: 'Features' },
    { section: 'ai', label: 'AI' },
    { section: 'why', label: 'Why Opstead' },
    { href: '/pricing', label: 'Pricing' },
];

export const navHref = (item, onHome) => item.href || (onHome ? `#${item.section}` : `/#${item.section}`);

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

export const FOOTER = [
    { title: 'Product', links: PRODUCT_LINKS },
    {
        title: 'Resources', links: [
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

// The public site's addresses. Their loading screens stay light whatever theme
// the app is set to (index.html keeps its own copy of this list).
const SITE_PATHS = new Set(['/', '/login', '/signup', '/pricing', '/documentation', '/support', '/privacy', '/terms', '/security']);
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
