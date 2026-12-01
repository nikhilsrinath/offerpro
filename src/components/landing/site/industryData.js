// What the public site says about the Industry layer, the full agent roster and
// how Opstead works with a client. Source: the Opstead Product Catalogue.
// Industry modules are built with founding clients and released in stages;
// keep "Live" on an agent only while it is in the app (src/components/agents).
import {
    HardHat, Building, Stethoscope, Calculator,
    Search, Hammer, RefreshCw,
    LayoutGrid, Sparkles, Factory,
} from 'lucide-react';

export const INDUSTRIES = [
    {
        slug: 'construction',
        name: 'Construction & Design',
        icon: HardHat,
        tagline: 'Site To Office. No One Chasing Anyone.',
        summary: 'Site updates, approvals, materials and payments, tracked without chasing people.',
        groups: [
            { title: 'Project Operations', items: ['WhatsApp-to-Report Intelligence', 'Planning and Project Progress Automation', 'Client Approval Acceleration', 'Client Communication Automation'] },
            { title: 'Procurement & Finance', items: ['Material Procurement Automation', 'Material Variance Tracker', 'Finance and Budgeting Automation', 'Vendor Payment Automation'] },
            { title: 'Workforce & Compliance', items: ['Subcontractor Performance Intelligence', 'Labour and HR Management Automation', 'Document Intelligence System'] },
        ],
    },
    {
        slug: 'real-estate',
        name: 'Real Estate',
        icon: Building,
        tagline: 'Every Inquiry Answered. Every Deal Tracked.',
        summary: 'Every inquiry answered, every site visit followed up, every deal tracked to closing.',
        groups: [
            { title: 'Acquisition', items: ['Lead Acquisition', 'Property Matching', 'Listing Response Automation', 'Site Visit Intelligence'] },
            { title: 'Transactions', items: ['Document Automation', 'Channel Partner Management', 'Buyer Progress Communication'] },
            { title: 'Intelligence', items: ['Inventory Insights', 'Broker Performance Dashboard', 'Market Intelligence Agent'] },
        ],
    },
    {
        slug: 'healthcare',
        name: 'Healthcare & Clinics',
        icon: Stethoscope,
        tagline: 'Care That Continues, Long After The Visit.',
        summary: 'Fewer missed appointments, faster billing and claims, and care beyond the visit.',
        note: 'Patient data is kept private. Access is limited to your team.',
        groups: [
            { title: 'Patient Journey', items: ['Appointment Intelligence System', 'Patient Virtual Assistant', 'Post-Consultation Care Continuity', 'Chronic Patient Monitoring Loop'] },
            { title: 'Clinical Intelligence', items: ['Lab Result Intelligence Layer', 'Patient Records Intelligence', 'Report Summarisation'] },
            { title: 'Operations & Finance', items: ['Billing and Revenue Management', 'Insurance Claims Automation', 'Clinic Operations Intelligence'] },
        ],
    },
    {
        slug: 'finance',
        name: 'Finance & Accounting',
        icon: Calculator,
        tagline: 'Documents In. Filings Out. Always On Time.',
        summary: 'Documents collected, deadlines never missed, filings prepared on time.',
        groups: [
            { title: 'Client Management', items: ['Client Onboarding Automation', 'Document Collection and Extraction', 'Engagement Lifecycle Automation', 'Client Portfolio Health Monitor'] },
            { title: 'Compliance & Filing', items: ['Tax and Compliance Automation', 'Invoice Anomaly Detection', 'Compliance Deadline Intelligence'] },
            { title: 'Operations & Finance', items: ['Accounts Payable and Procurement', 'Payroll and Expense Management', 'Asset Monitoring and Management'] },
        ],
    },
];

export const INDUSTRY_NOTE = 'Industry modules are built with founding clients and released in stages, as part of the Enterprise plan.';

// The three layers, bottom to top.
export const LAYERS = [
    { icon: LayoutGrid, name: 'Workspace', role: 'Runs your operations', body: 'Clients, projects, tasks, finance, team and documents in one place. Works for any business.' },
    { icon: Sparkles, name: 'Intelligence', role: 'Runs your automations', body: 'AI agents on top of the workspace that answer when you ask and keep working when you do not.' },
    { icon: Factory, name: 'Industry', role: 'Makes it fit yours', body: 'Workflows built for one industry\'s daily work, mapped with the people who do it.' },
];

export const HOW_WE_WORK = [
    { icon: Search, title: 'Understand', body: 'We map your workflows, systems and bottlenecks, and find where time is lost, where errors happen and where automation pays off first.' },
    { icon: Hammer, title: 'Build', body: 'We design AI-powered workflows for your operations, connect your tools and remove the manual hand-offs.' },
    { icon: RefreshCw, title: 'Optimise', body: 'Automation is never a one-time setup. We monitor, refine and improve, so your systems grow with your business.' },
];

// [other tools and agencies, Opstead]
export const COMPARISON = [
    ['Sell you a tool and leave you to set it up', 'Study your business and build around it'],
    ['Generic templates bent to fit your workflow', 'Built for your operations and your industry'],
    ['You manage and maintain it after delivery', 'We monitor, optimise and support it, ongoing'],
    ['Per-execution pricing that grows with usage', 'Clear plans, with usage included'],
    ['Technical knowledge required from you', 'No technical knowledge needed'],
];

export const AUDIT_STEPS = [
    { title: 'Map', body: 'We map how your operations run today.' },
    { title: 'Find', body: 'We find where time and revenue leak.' },
    { title: 'Show', body: 'We show exactly where the intelligent layer goes.' },
];

// The full roster. `live` marks the agents that are in the app today.
export const AGENT_ROSTER = {
    conversational: [
        { name: 'Deal Intelligence', desc: 'Tracks every deal and what comes next', live: true },
        { name: 'Business Intelligence', desc: 'Answers questions about your business', live: true },
        { name: 'Internal Knowledge', desc: 'Answers from your own documents', live: true },
        { name: 'Compliance and Deadline', desc: 'Watches every due date', live: true },
        { name: 'Operations Monitoring', desc: 'Flags delays before they cost you', live: true },
        { name: 'Client Communication', desc: 'Prepares client messages' },
        { name: 'Report and Dashboard', desc: 'Builds reports on demand' },
        { name: 'Meeting Notes and Action', desc: 'Turns meetings into tasks' },
    ],
    background: [
        { name: 'Lead Automation', desc: 'Captures and qualifies new leads' },
        { name: 'Outbound Sales', desc: 'Runs outreach and follow-ups' },
        { name: 'Customer Support', desc: 'Answers customers, day and night' },
        { name: 'WhatsApp Business', desc: 'Handles conversations on WhatsApp' },
        { name: 'Hiring and Onboarding', desc: 'Screens, schedules and onboards' },
        { name: 'Vendor and Procurement', desc: 'Keeps vendors and orders moving' },
        { name: 'Voice Receptionist', desc: 'Answers your phone calls' },
    ],
};
