// The six product pages. Each describes what that part of the app really does
// today; keep it in step with the app when a feature changes.
import React from 'react';
import {
    FolderKanban, ListTree, Columns3, GanttChart, PenTool, Clock, PieChart,
    Handshake, Target, BookUser, FileText, Receipt, Repeat, Landmark, Share2,
    Building2, Upload, Banknote, Split, Paperclip, Percent,
    Users, IdCard, CalendarCheck, Plane, Wallet, Network, Megaphone, UserCheck,
    FileSignature, Award, ScrollText, Archive, Library, Send,
    Sparkles, MessageSquareText, Bot, BrainCircuit, PlugZap, ShieldCheck, Sun,
} from 'lucide-react';
import ModulePage from '../site/ModulePage';
import { ProjectsScreen, AiScreen } from '../home/ProductScreens';
import { InvoicesMini, BillMini, PayrollMini, TodayMini } from '../home/featureMinis';
import { BillingScreen, VendorsScreen, PeopleScreen, DocumentsScreen } from './screens';
import AgentRoster from './AgentRoster';
import '../site/site.css';

const PAGES = {
    projects: {
        path: '/product/projects', icon: FolderKanban, name: 'Projects',
        title: 'Every Project, From Plan To Profit',
        lead: 'Plan the work, track the hours and the money, and see which projects pay. Each project carries its own client, team, budget and books.',
        Screen: () => <ProjectsScreen />,
        pointsTitle: 'Plan, Run And Review In One Place',
        pointsLead: 'Pick the view that suits the work. They all read the same tasks.',
        points: [
            { icon: ListTree, title: 'Tasks (WBS)', body: 'Break a project into deliverables and tasks with owners, dates and progress, or start from a standard breakdown for your industry.' },
            { icon: Columns3, title: 'Kanban Board', body: 'Move tasks from Pending to In Progress to Done. Overdue and high-priority work stands out on the card.' },
            { icon: GanttChart, title: 'Gantt Chart', body: 'Every task on a timeline. Link tasks that depend on each other and see the critical path.' },
            { icon: PenTool, title: 'Whiteboard', body: 'Sticky notes, shapes, arrows and a pen to sketch a plan with the team, saved with the project.' },
            { icon: Clock, title: 'Timesheets', body: 'Hours by person and project, filled weekly and approved by someone else.' },
            { icon: PieChart, title: 'Portfolio', body: 'Health, margin and team load across every project, and a Kanban chart of projects by status.' },
        ],
        showcase: {
            title: 'Money Per Project',
            body: 'Invoices, receipts, vendor bills and salaries can each be tagged to a project, so its billing, costs and margin are always current.',
            list: ['Project billing and amounts outstanding', 'Vendor costs and payables', 'Profit and loss for the project'],
            Mini: () => <InvoicesMini />,
        },
    },
    clients: {
        path: '/product/clients-and-billing', icon: Handshake, name: 'Clients & Billing',
        title: 'Win The Work, Bill It, Get Paid',
        lead: 'A CRM for deals, one directory for clients, and GST-ready quotations, proformas and invoices that settle against the money you receive.',
        Screen: () => <BillingScreen />,
        pointsTitle: 'From First Call To Last Payment',
        pointsLead: 'Each client keeps its deals, documents and payments together.',
        points: [
            { icon: Target, title: 'CRM', body: 'Track deals from lead to won on a list or a board, with their value and what happened last.' },
            { icon: BookUser, title: 'Client Directory', body: 'Profiles with GSTIN, payment terms and contacts. Connect Apollo.io to fill in company details.' },
            { icon: FileText, title: 'Quotations And Proformas', body: 'Quote the work, send a proforma for an advance, then turn either into an invoice.' },
            { icon: Receipt, title: 'GST Invoices', body: 'CGST, SGST or IGST worked out from the two GSTINs, HSN and SAC codes per line, on your letterhead.' },
            { icon: Repeat, title: 'Recurring Invoices', body: 'Set a retainer up once, monthly to yearly, and see when the next invoice is due.' },
            { icon: Landmark, title: 'Client Ledger', body: 'A receipt settles the oldest invoices first, so what each client owes is never worked out by hand.' },
        ],
        showcase: {
            title: 'Send It Where They Read It',
            body: 'Share a quotation or invoice by email or WhatsApp. The client opens a portal link to view, download and pay, with no account needed.',
            list: ['Branded portal with your logo', 'Bank and UPI details on the invoice', 'Status updates as payments come in'],
            Mini: () => <InvoicesMini />,
        },
    },
    vendors: {
        path: '/product/vendors-and-bills', icon: Building2, name: 'Vendors & Bills',
        title: 'Know What You Owe, And To Whom',
        lead: 'Upload vendor bills, record payments and advances, and see what each vendor is owed across every project.',
        Screen: () => <VendorsScreen />,
        pointsTitle: 'Payables Without The Spreadsheet',
        pointsLead: 'Bills and payments land in the vendor ledger, the project and your tax summary at once.',
        points: [
            { icon: Upload, title: 'Upload Vendor Invoice', body: 'Record a bill with its GST, round off, due date and the project it belongs to.' },
            { icon: Banknote, title: 'Record Payment', body: 'Pay against pending bills or as an advance, by UPI, bank transfer, card or cash.' },
            { icon: Building2, title: 'Vendor Directory', body: 'Every vendor with contacts and bank accounts, ready when it is time to pay.' },
            { icon: Split, title: 'Split Across Projects', body: 'One payment can be shared between projects, so each carries its part of the cost.' },
            { icon: Paperclip, title: 'Receipts And Proof', body: 'Attach the receipt to the entry. Files are stored privately and links expire after a few minutes.' },
            { icon: Percent, title: 'GST On Bills', body: 'Input GST from vendor bills adds up in the tax summary, next to the GST you charged.' },
        ],
        showcase: {
            title: 'Oldest Bills Settle First',
            body: 'A payment to a vendor clears their oldest open bills first. An advance waits until the bill arrives.',
            list: ['Payable by vendor and by project', 'Advances shown until they are used', 'Every entry in the general ledger'],
            Mini: () => <BillMini />,
        },
    },
    people: {
        path: '/product/people-and-payroll', icon: Users, name: 'People & Payroll',
        title: 'Your Team, Their Time, Their Pay',
        lead: 'One registry for everyone you hire, with attendance, leave and salary pay that posts straight to the books.',
        Screen: () => <PeopleScreen />,
        pointsTitle: 'Everything HR Needs Day To Day',
        pointsLead: 'Owners and admins see the books. Employees get their own portal.',
        points: [
            { icon: IdCard, title: 'Employee Registry', body: 'Permanent employee IDs, roles, departments and salaries. A rehire keeps the same record.' },
            { icon: CalendarCheck, title: 'Attendance', body: 'A daily sheet and a monthly calendar: present, absent, on leave or remote.' },
            { icon: Plane, title: 'Leave', body: 'Requests, approvals and balances against the quotas you set.' },
            { icon: Wallet, title: 'Salary Pay', body: 'Pay a salary in one click. It posts to the ledger with its TDS.' },
            { icon: Network, title: 'Hierarchy', body: 'An org chart with departments and reporting lines.' },
            { icon: Megaphone, title: 'Announcements', body: 'Messages to the whole team or to one department.' },
        ],
        showcase: {
            title: 'From Offer To First Payslip',
            body: 'Send the offer letter, track its acceptance in the recruitment tracker, then add the new hire to the registry and pay them from the same place.',
            list: ['Recruitment tracker for every offer sent', 'My Portal for attendance, leave and notices', 'Payroll by month with what is still due'],
            Mini: () => <PayrollMini />,
        },
    },
    documents: {
        path: '/product/documents', icon: FileText, name: 'Documents',
        title: 'Every Business Document, On Your Letterhead',
        lead: 'Offer letters, NDAs, MoUs and certificates with your logo, signature and stamp, ready to share and sign.',
        Screen: () => <DocumentsScreen />,
        pointsTitle: 'Write Once, Reuse Everywhere',
        pointsLead: 'Your company profile fills in the details; the live preview shows the page as it will print.',
        points: [
            { icon: FileSignature, title: 'Offer Letters', body: 'Internship, full-time and collaboration offers, one at a time or a batch from a CSV.' },
            { icon: Award, title: 'Certificates', body: 'Landscape or portrait, your accent and background, issued singly or in bulk.' },
            { icon: ScrollText, title: 'Agreements', body: 'NDAs, MoUs, partnership agreements and your own custom templates.' },
            { icon: Send, title: 'Share And Track', body: 'Send a portal link by email or WhatsApp and see when an offer is accepted.' },
            { icon: Archive, title: 'Records', body: 'Find and download every document you have issued, by type and date.' },
            { icon: Library, title: 'Document Library', body: 'Store policies, contracts and price lists. Opstead AI can read them and answer from them.' },
        ],
    },
    ai: {
        path: '/product/ai', icon: Sparkles, name: 'Opstead AI',
        title: 'AI That Answers From Your Own Books',
        lead: 'Ask about cash, deals or deadlines in plain words. Agents watch the business in the background and tell you what needs attention.',
        Screen: () => <AiScreen />,
        pointsTitle: 'Answers You Can Check',
        pointsLead: 'Every answer starts from your records and says what it read. If the data is not there, it says so.',
        points: [
            { icon: MessageSquareText, title: 'Ask', body: 'Questions in plain words, answered with the numbers and the records behind them.' },
            { icon: Bot, title: 'Agents', body: 'Compliance and deadlines, business intelligence, deals, knowledge and operations, on a schedule you set.' },
            { icon: BrainCircuit, title: 'Neurals', body: 'Turns your company\'s records into one connected map, so context travels with every question.' },
            { icon: PlugZap, title: 'Connectors', body: 'Bring outside context in, such as company details and decision makers from Apollo.io.' },
            { icon: Sun, title: 'Today', body: 'A morning page with the cash, tasks and deals that need you, and Ask beside it.' },
            { icon: ShieldCheck, title: 'Respects Roles', body: 'AI sees only what the person asking is allowed to see.' },
        ],
        showcase: {
            title: 'Start The Day With What Matters',
            body: 'Today brings together what is late, what is due this week and who is waiting on you, with Ask Opstead one click away.',
            list: ['Needs attention, this week, recent activity', 'Your own tasks and events', 'Suggested questions to ask'],
            Mini: () => <TodayMini />,
        },
        Extra: AgentRoster,
    },
};

const make = (key) => {
    const Page = () => <ModulePage page={PAGES[key]} />;
    Page.displayName = `ProductPage(${key})`;
    return Page;
};

export const ProjectsPage = make('projects');
export const ClientsBillingPage = make('clients');
export const VendorsBillsPage = make('vendors');
export const PeoplePayrollPage = make('people');
export const DocumentsProductPage = make('documents');
export const AiProductPage = make('ai');
