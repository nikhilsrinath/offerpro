// Small static replicas of Opstead screens, shared by the home page and the
// product pages. Sample data for a fictional studio; nothing reads tenant data.
import React from 'react';
import {
    Check, Receipt, Landmark, FileSignature, FileText, Award, ScrollText,
    CalendarDays, Sun, Plus, Upload,
} from 'lucide-react';
import { Chip, Avatar } from './ProductScreens';
import { money } from './landingData';

/* ─────────────── Feature mini UIs ─────────────── */

export function InvoicesMini() {
    const rows = [
        ['INV-044', 'Larkspur Hotels', 236000, 'Paid'],
        ['INV-043', 'Harbor Developers', 412500, 'Paid'],
        ['INV-042', 'Larkspur Hotels', 184000, 'Sent'],
        ['INV-041', 'Verdant Foods', 95000, 'Sent'],
    ];
    return (
        <div className="op-mini op-mini-invoices">
            <div className="op-mini-head"><b>Client Invoices</b><span className="opm-btn opm-btn-dark"><Plus size={11} /> Create Invoice</span></div>
            {rows.map(([no, who, amt, st]) => (
                <div key={no} className="op-inv-row">
                    <span className="opm-code">{no}</span><b>{who}</b>
                    <span className="num">{money(amt)}</span>
                    <Chip tone={st === 'Paid' ? 'green' : 'blue'}>{st}</Chip>
                </div>
            ))}
        </div>
    );
}

export function BillMini() {
    return (
        <div className="op-mini op-mini-bill">
            <div className="op-mini-head"><b>Arcline Prints</b><Chip tone="soft">Vendor</Chip></div>
            <div className="op-bill">
                <span><small>Bill BL-2219</small><b>{money(104300)}</b></span>
                <div className="op-bill-bar"><i style={{ width: '60%' }} /></div>
                <small>{money(62580)} paid, {money(41720)} due</small>
            </div>
            <div className="op-bill-lines">
                <span><Upload size={12} /> Bill uploaded with GST and round off</span>
                <span><Landmark size={12} /> Payments settle oldest bills first</span>
            </div>
        </div>
    );
}

export function PayrollMini() {
    const rows = [['AR', 'Aarav Rao', 'Design Lead', 95000, true], ['MK', 'Meera Kapoor', 'Architect', 82000, true], ['SP', 'Sahil Pillai', 'Site Engineer', 64000, false]];
    return (
        <div className="op-mini">
            <div className="op-mini-head"><b>Salaries, November</b></div>
            {rows.map(([i, name, role, sal, paid]) => (
                <div key={i} className="op-pay-row">
                    <Avatar who={i} size={26} />
                    <span><b>{name}</b><small>{role}</small></span>
                    <span className="num">{money(sal)}</span>
                    {paid ? <Chip tone="green">Paid</Chip> : <span className="opm-btn opm-btn-dark">Pay</span>}
                </div>
            ))}
        </div>
    );
}

export function TodayMini() {
    return (
        <div className="op-mini op-mini-today">
            <div className="op-mini-head"><b><Sun size={14} /> Good Morning, Aarav</b><small>Monday, 16 November</small></div>
            <div className="op-today-grid">
                <div className="opm-stat"><span>Cash In This Week</span><b>{money(743500)}</b></div>
                <div className="opm-stat"><span>Tasks Due Today</span><b>6</b></div>
                <div className="opm-stat"><span>Deals To Follow Up</span><b>3</b></div>
            </div>
            <ul className="opm-list">
                <li><Receipt size={14} className="t-blue" /><span><b>Send reminder for INV-031</b><small>Pinecrest Bank, 47 days open</small></span></li>
                <li><CalendarDays size={14} className="t-teal" /><span><b>Client walkthrough at 3:00 PM</b><small>Harbor Residences, site office</small></span></li>
            </ul>
        </div>
    );
}

export function DocumentsMini() {
    const docs = [
        { icon: FileSignature, name: 'Offer Letter', sub: 'Signed by Meera Kapoor', tone: 'green', active: true },
        { icon: ScrollText, name: 'Non-Disclosure Agreement', sub: 'Sent to Orbit Fintech', tone: 'blue' },
        { icon: FileText, name: 'Quotation QT-018', sub: 'Draft for Quarry Coffee', tone: 'amber' },
        { icon: Award, name: 'Internship Certificate', sub: 'Issued to Riya Thomas', tone: 'teal' },
    ];
    return (
        <div className="op-mini op-docs">
            <div className="op-docs-list">
                <div className="op-mini-head"><b>Document Library</b></div>
                {docs.map(({ icon: Icon, name, sub, tone, active }) => (
                    <div key={name} className={`op-doc-row ${active ? 'is-active' : ''}`}>
                        <span className="op-doc-icon"><Icon size={13} /></span>
                        <span className="op-doc-meta"><b>{name}</b><small>{sub}</small></span>
                        <i className={`op-doc-dot op-doc-dot-${tone}`} />
                    </div>
                ))}
            </div>
            <div className="op-page">
                <div className="op-page-head">
                    <span className="opm-org-mark">K</span>
                    <span><b>Kestrel Studio</b><small>12 Lavelle Road, Bengaluru 560001</small></span>
                    <small className="op-page-ref">KS/HR/2026/014</small>
                </div>
                <b className="op-page-title">Offer Of Employment</b>
                <p className="op-page-to">Dear Meera Kapoor,</p>
                <span className="op-page-line" /><span className="op-page-line" /><span className="op-page-line short" />
                <div className="op-page-terms">
                    <span><small>Role</small><b>Architect</b></span>
                    <span><small>Start Date</small><b>01 Dec 2026</b></span>
                    <span><small>Annual CTC</small><b>{money(984000)}</b></span>
                </div>
                <div className="op-page-sign">
                    <span><i className="op-sig">A. Rao</i><small>Aarav Rao, Director</small></span>
                    <span className="op-page-signed"><Check size={11} /> Signed 12 Nov 2026</span>
                </div>
            </div>
        </div>
    );
}

export function CalendarMini() {
    const days = Array.from({ length: 30 }, (_, i) => i + 1);
    const marks = { 4: 'teal', 11: 'navy', 16: 'red', 19: 'teal', 20: 'amber', 26: 'navy' };
    return (
        <div className="op-mini op-cal">
            <div className="op-mini-head"><b>November 2026</b><small>My Tasks, Notes</small></div>
            <div className="op-cal-grid">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="op-cal-dow">{d}</span>)}
                {Array.from({ length: 6 }, (_, i) => <span key={`b${i}`} />)}
                {days.map((d) => (
                    <span key={d} className={`op-cal-day ${d === 16 ? 'is-today' : ''}`}>
                        {d}{marks[d] && d !== 16 && <i className={`op-dot op-dot-${marks[d]}`} />}
                    </span>
                ))}
            </div>
        </div>
    );
}
