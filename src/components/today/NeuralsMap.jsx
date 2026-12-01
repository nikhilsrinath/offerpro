import React, { useState } from 'react';
import {
    Brain, Check, Users, Handshake, Wallet, Package, FileText, Workflow, Activity, History,
} from 'lucide-react';

/* ══════════════════════════════════════════════════════════════════════════
   The picture on the Activate Neurals screen.

   Replaces NeuralsGraph (the landing page's knowledge graph with its labels
   taken off), which read as a black box of unnamed dots. This one says what
   Neurals does in one look: the areas Opstead already holds sit on a ring,
   and their records flow inward to one core.

   phase 'idle'      every area streams slowly into the core.
         'building'  the area the caption names (`focus`, one of
                     NeuralsActivation's STEPS) lights up; areas already
                     passed stay connected. The ring order is the STEPS order,
                     so the build sweeps clockwise.
         'done'      every link lit, the core settles with a check.

   Lines and dots share one 500 × 400 coordinate space with the HTML chips
   (placed in percentages of the same box), so they always meet.
   ══════════════════════════════════════════════════════════════════════════ */

const W = 500;
const H = 400;
const CX = W / 2;
const CY = H / 2;

// Clockwise from the top. Labels match NeuralsActivation's STEPS exactly.
const AREAS = [
    { id: 'Team', Icon: Users },
    { id: 'Customers', Icon: Handshake },
    { id: 'Finance', Icon: Wallet },
    { id: 'Products', Icon: Package },
    { id: 'Documents', Icon: FileText },
    { id: 'Operations', Icon: Workflow },
    { id: 'Activity', Icon: Activity },
    { id: 'History', Icon: History },
].map((a, i) => {
    const t = (-90 + i * 45) * (Math.PI / 180);
    const x = CX + 182 * Math.cos(t);
    const y = CY + 148 * Math.sin(t);
    return { ...a, i, x, y, dx: CX - x, dy: CY - y };
});

export default function NeuralsMap({ phase, focus }) {
    // Areas the build has already passed, so they stay lit behind the sweep.
    // Updated during render (React's "adjust state on a prop change"), not in
    // an effect, so a new step paints once rather than twice.
    const [seen, setSeen] = useState(() => new Set());
    const building = phase === 'building';
    if (!building && seen.size) setSeen(new Set());
    else if (building && focus && !seen.has(focus)) setSeen(new Set(seen).add(focus));

    const stateOf = (id) => {
        if (phase === 'done') return 'on';
        if (phase === 'building') return id === focus ? 'hot' : seen.has(id) ? 'on' : 'off';
        return 'idle';
    };

    return (
        <div className="na-map" data-phase={phase}>
            <svg className="na-map-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
                <defs>
                    <linearGradient id="naCore" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#0EA5E9" />
                        <stop offset="1" stopColor="#6366F1" />
                    </linearGradient>
                </defs>

                {AREAS.map((a) => (
                    <g key={a.id} className={`na-link is-${stateOf(a.id)}`}>
                        <line x1={a.x} y1={a.y} x2={CX} y2={CY} />
                        {[0, 1].map((k) => (
                            <circle
                                key={k} className="na-pulse" cx={a.x} cy={a.y} r="3.2"
                                style={{
                                    '--dx': `${a.dx}px`, '--dy': `${a.dy}px`,
                                    '--delay': `-${(a.i * 0.45 + k * 2.1).toFixed(2)}s`,
                                    '--hot-delay': `-${(k * 0.55).toFixed(2)}s`,
                                }}
                            />
                        ))}
                    </g>
                ))}

                <circle className="na-halo" cx={CX} cy={CY} r="46" />
                <circle className="na-halo is-2" cx={CX} cy={CY} r="46" />
                <circle className="na-core" cx={CX} cy={CY} r="40" fill="url(#naCore)" />
            </svg>

            <span className="na-core-icon" aria-hidden="true">
                {phase === 'done'
                    ? <Check size="34%" strokeWidth={2.6} />
                    : <Brain size="40%" strokeWidth={1.7} />}
            </span>

            {AREAS.map(({ id, Icon, x, y }) => (
                <span
                    key={id} className={`na-chip is-${stateOf(id)}`}
                    style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}
                >
                    <Icon size="1.15em" strokeWidth={1.9} aria-hidden="true" />
                    {id}
                </span>
            ))}
        </div>
    );
}
