// Each public page's browser-tab title and search description. The defaults
// are index.html's, and they come back when a page unmounts (the app itself
// does not set titles).
import { useEffect } from 'react';

const DEFAULT_TITLE = 'Opstead | Agentic Operating System for Businesses';
const DEFAULT_DESC = 'Opstead: projects, clients, ledgers, payroll and documents in one workspace, with AI that answers from your own data.';

const META = {
    '/product/projects': ['Projects', 'Plan the work, track hours and money, and see which projects pay: tasks, Kanban, Gantt, whiteboard, timesheets and portfolio.'],
    '/product/clients-and-billing': ['Clients & Billing', 'CRM, client directory, quotations, proformas and GST invoices that settle against the money you receive.'],
    '/product/vendors-and-bills': ['Vendors & Bills', 'Upload vendor bills, record payments and advances, and see what each vendor is owed across every project.'],
    '/product/people-and-payroll': ['People & Payroll', 'Employee registry, attendance, leave and one-click salary pay that posts straight to the books.'],
    '/product/documents': ['Documents', 'Offer letters, NDAs, MoUs and certificates on your letterhead, ready to share and sign.'],
    '/product/ai': ['Opstead AI', 'Ask about cash, deals or deadlines and get answers from your own records. Agents watch the business for you.'],
    '/industries': ['Industries', 'Opstead for construction and design, real estate, healthcare and finance: industry workflows built with founding clients, and a free automation audit.'],
    '/pricing': ['Pricing', 'Opstead plans: start with the workspace, add agents as you grow.'],
    '/documentation': ['Documentation', 'Step-by-step guides for setting up your company, billing, documents and the client portal in Opstead.'],
    '/support': ['Support', 'Get help with Opstead by email, inside the app, or from the documentation.'],
    '/privacy': ['Privacy Policy', 'How Opstead collects, uses and protects your information.'],
    '/terms': ['Terms Of Service', 'The terms that govern your use of Opstead.'],
    '/security': ['Security', 'How Opstead stores your data, who can reach it, and how changes are recorded.'],
};

function setDescription(text) {
    const el = document.querySelector('meta[name="description"]');
    if (el) el.setAttribute('content', text);
}

export function useSiteMeta(pathname) {
    useEffect(() => {
        const entry = META[pathname];
        document.title = entry ? `${entry[0]} · Opstead` : DEFAULT_TITLE;
        setDescription(entry ? entry[1] : DEFAULT_DESC);
        return () => { document.title = DEFAULT_TITLE; setDescription(DEFAULT_DESC); };
    }, [pathname]);
}
