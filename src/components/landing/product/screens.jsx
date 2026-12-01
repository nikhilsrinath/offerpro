// Static product screens for the product pages, built from the same replica
// parts as the home page. Sample data for a fictional studio only.
import React from 'react';
import { Plus, Upload, Banknote } from 'lucide-react';
import { AppWindow, Chip, Avatar } from '../home/ProductScreens';
import { DocumentsMini } from '../home/featureMinis';
import { money } from '../home/landingData';

function Head({ title, sub, children }) {
    return (
        <div className="opm-head">
            <div><h4>{title}</h4><p>{sub}</p></div>
            <div className="opm-head-actions">{children}</div>
        </div>
    );
}

function Stats({ items }) {
    return (
        <div className="opm-stats">
            {items.map(([label, value, note]) => (
                <div key={label} className="opm-stat"><span>{label}</span><b>{value}</b>{note && <small>{note}</small>}</div>
            ))}
        </div>
    );
}

export function BillingScreen() {
    const rows = [
        ['INV-044', 'Larkspur Hotels', 'Harbor Lobby Refit', 236000, 'Paid'],
        ['INV-043', 'Harbor Developers', 'Tower B Interiors', 412500, 'Paid'],
        ['INV-042', 'Larkspur Hotels', 'Harbor Lobby Refit', 184000, 'Sent'],
        ['INV-041', 'Verdant Foods', 'Store Fit-Out', 95000, 'Overdue'],
        ['INV-040', 'Orbit Fintech', 'Office Branding', 128000, 'Paid'],
    ];
    const tone = { Paid: 'green', Sent: 'blue', Overdue: 'red' };
    return (
        <AppWindow active="clients" path="clients/billing/invoices">
            <Head title="Billing" sub="Quotations, proformas and invoices">
                <span className="opm-btn opm-btn-dark"><Plus size={12} /> New Invoice</span>
            </Head>
            <Stats items={[['Invoiced', money(1842500), '24 invoices'], ['Collected', money(1367500), '74% of invoiced'], ['Outstanding', money(475000), '6 awaiting payment'], ['Overdue', money(95000), '1 past due']]} />
            <div className="opm-table">
                <div className="opm-tr opm-th op-t5"><span>Invoice</span><span>Client</span><span>Project</span><span className="r">Amount</span><span className="r">Status</span></div>
                {rows.map(([no, who, proj, amt, st]) => (
                    <div key={no} className="opm-tr op-t5">
                        <span className="opm-code">{no}</span><span><b>{who}</b></span><span className="muted">{proj}</span>
                        <span className="r num">{money(amt)}</span><span className="r"><Chip tone={tone[st]}>{st}</Chip></span>
                    </div>
                ))}
            </div>
        </AppWindow>
    );
}

export function VendorsScreen() {
    const rows = [
        ['26 Nov', 'Arcline Prints', 'Against Pending', 'UPI', 41720],
        ['23 Nov', 'Stoneworks Supply', 'Vendor Bill', 'Credit', 188800],
        ['18 Nov', 'Arcline Prints', 'Vendor Bill', 'Credit', 104300],
        ['12 Nov', 'Brightline Electric', 'Advance', 'Bank', 50000],
        ['07 Nov', 'Stoneworks Supply', 'Against Pending', 'Bank', 120000],
    ];
    return (
        <AppWindow active="vendors" path="vendors/general-ledger">
            <Head title="General Ledger" sub="Vendor bills, payments and amounts payable">
                <span className="opm-btn"><Upload size={12} /> Upload Vendor Invoice</span>
                <span className="opm-btn opm-btn-dark"><Banknote size={12} /> Record Payment</span>
            </Head>
            <Stats items={[['Total Billed', money(1274929)], ['Paid', money(1062409)], ['Payable', money(212520), '3 vendors'], ['GST On Bills', money(149211)]]} />
            <div className="opm-table">
                <div className="opm-tr opm-th op-t5"><span>Date</span><span>Vendor</span><span>Type</span><span>Mode</span><span className="r">Amount</span></div>
                {rows.map(([d, who, type, mode, amt]) => (
                    <div key={d + who} className="opm-tr op-t5">
                        <span className="muted">{d}</span><span><b>{who}</b></span>
                        <span><Chip tone={type === 'Vendor Bill' ? 'soft' : type === 'Advance' ? 'warn' : 'teal'}>{type}</Chip></span>
                        <span className="muted">{mode}</span>
                        <span className={`r num ${type === 'Vendor Bill' ? '' : 'debit'}`}>{money(amt)}</span>
                    </div>
                ))}
            </div>
        </AppWindow>
    );
}

export function PeopleScreen() {
    const rows = [
        ['AR', 'Aarav Rao', 'Design Lead', 'EMP-0001', 'Design', 95000, 'Paid'],
        ['MK', 'Meera Kapoor', 'Architect', 'EMP-0004', 'Design', 82000, 'Paid'],
        ['SP', 'Sahil Pillai', 'Site Engineer', 'EMP-0007', 'Projects', 64000, 'Due'],
        ['DV', 'Divya Varma', 'Accounts', 'EMP-0009', 'Finance', 58000, 'Due'],
        ['RT', 'Riya Thomas', 'Intern', 'EMP-0012', 'Design', 15000, 'Due'],
    ];
    return (
        <AppWindow active="company" path="company/employees">
            <Head title="Employees" sub="Your team and their onboarding">
                <span className="opm-btn opm-btn-dark"><Plus size={12} /> Add Employee</span>
            </Head>
            <Stats items={[['On The Team', '12', '1 new in November'], ['Full-Time', '10'], ['Interns', '2'], ['Monthly Payroll', money(714000), '3 to pay']]} />
            <div className="opm-table">
                <div className="opm-tr opm-th op-t5"><span>Name</span><span>Employee ID</span><span>Department</span><span className="r">Salary</span><span className="r">This Month</span></div>
                {rows.map(([i, name, role, id, dept, sal, st]) => (
                    <div key={id} className="opm-tr op-t5">
                        <span className="op-person"><Avatar who={i} size={24} /><span><b>{name}</b><small>{role}</small></span></span>
                        <span className="opm-code">{id}</span><span className="muted">{dept}</span>
                        <span className="r num">{money(sal)}</span>
                        <span className="r">{st === 'Paid' ? <Chip tone="green">Paid</Chip> : <span className="opm-btn opm-btn-dark">Pay</span>}</span>
                    </div>
                ))}
            </div>
        </AppWindow>
    );
}

export function DocumentsScreen() {
    return (
        <AppWindow active="documents" path="documents/offer-letters">
            <Head title="Documents" sub="Offer letters, agreements and certificates on your letterhead" />
            <DocumentsMini />
        </AppWindow>
    );
}
