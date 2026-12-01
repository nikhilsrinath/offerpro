// The Opstead AI page's full agent roster: the agents in the app today are
// marked Live, the rest Rolling Out (site/industryData.js AGENT_ROSTER).
import React from 'react';
import { MessagesSquare, Bot, BrainCircuit } from 'lucide-react';
import { AGENT_ROSTER } from '../site/industryData';

// Numbered straight through both columns, 01 to 15.
const START = { conversational: 0, background: AGENT_ROSTER.conversational.length };
const LIVE = [...AGENT_ROSTER.conversational, ...AGENT_ROSTER.background].filter((a) => a.live).length;

const COLUMNS = [
    { key: 'conversational', icon: MessagesSquare, title: 'Conversational Agents', sub: 'Answer the moment you ask' },
    { key: 'background', icon: Bot, title: 'Background Agents', sub: 'Once set up, keep working on their own' },
];

export default function AgentRoster() {
    return (
        <section className="op-section">
            <div className="op-wrap">
                <div className="op-section-head">
                    <h2>Meet Your AI Agents</h2>
                    <p>{LIVE} agents are live today and the rest are rolling out. We set every one up for you, no technical knowledge needed.</p>
                </div>
                <div className="op-roster">
                    {COLUMNS.map(({ key, icon: Icon, title, sub }) => (
                        <div key={key} className="op-roster-col">
                            <div className="op-roster-head">
                                <span className="op-point-icon"><Icon size={17} /></span>
                                <div><h3>{title}</h3><p>{sub}</p></div>
                            </div>
                            <ol>
                                {AGENT_ROSTER[key].map((a, i) => (
                                    <li key={a.name}>
                                        <span className="op-roster-no">{String(START[key] + i + 1).padStart(2, '0')}</span>
                                        <span className="op-roster-name"><b>{a.name}</b><small>{a.desc}</small></span>
                                        <span className={`op-roster-tag ${a.live ? 'is-live' : ''}`}>{a.live ? 'Live' : 'Rolling Out'}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    ))}
                </div>
                <div className="op-roster-brain">
                    <span className="op-point-icon"><BrainCircuit size={17} /></span>
                    <p><b>Plus Neurals, the Opstead brain.</b> One place to ask anything, answered from your own business data. Your data stays yours, and only your team sees it.</p>
                </div>
            </div>
        </section>
    );
}
