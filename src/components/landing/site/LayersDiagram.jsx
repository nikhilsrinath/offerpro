// "Three Layers. One System.": the catalogue's isometric stack, drawn in the
// site's colours. The slabs rise into place when the diagram comes into view,
// then float; small pulses travel between them (the agents read from the
// workspace and write back). Pointing at a layer or its label lifts it.
// Reduced motion shows the finished stack, still.
import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import './layers.css';

const LAYERS = [
    {
        key: 'industry', no: 3, name: 'Industry Modules', body: "Built for one industry's daily work.",
        top: '#FF3B40', left: '#D8181E', right: '#A80F14', y: 96,
    },
    {
        key: 'intelligence', no: 2, name: 'Intelligence', body: 'AI agents working around the clock.',
        top: '#8CC3E6', left: '#5D9FCB', right: '#3F7FAD', y: 222, glass: true,
    },
    {
        key: 'workspace', no: 1, name: 'Workspace', body: 'The foundation for any business.',
        top: '#2A4A6B', left: '#14293E', right: '#0B1A28', y: 348,
    },
];

// Slab geometry (viewBox units).
const CX = 210;
const W = 178;
const H = 100;
const T = 24;

const top = (y) => `${CX},${y - H} ${CX + W},${y} ${CX},${y + H} ${CX - W},${y}`;
const left = (y) => `${CX - W},${y} ${CX},${y + H} ${CX},${y + H + T} ${CX - W},${y + T}`;
const right = (y) => `${CX},${y + H} ${CX + W},${y} ${CX + W},${y + T} ${CX},${y + H + T}`;

function Slab({ layer, i, shown, still, active, hovered, onHover }) {
    const lift = active === layer.key ? -14 : 0;
    // Only a pointer fades the others; the automatic tour just lifts.
    const dim = hovered && hovered !== layer.key;
    return (
        <motion.g
            className="op-layer-slab"
            initial={still ? false : { opacity: 0, y: layer.key === 'industry' ? -120 : 90 }}
            animate={shown ? { opacity: dim ? 0.7 : 1, y: lift } : undefined}
            transition={{ type: 'spring', stiffness: 120, damping: 16, delay: still ? 0 : shown && !active ? 0.15 + (2 - i) * 0.22 : 0 }}
            onPointerEnter={() => onHover(layer.key)}
            onPointerLeave={() => onHover(null)}
        >
            <g className={still ? undefined : `op-layer-float f${i}`}>
                <polygon points={left(layer.y)} fill={layer.left} opacity={layer.glass ? 0.92 : 1} />
                <polygon points={right(layer.y)} fill={layer.right} opacity={layer.glass ? 0.92 : 1} />
                <polygon points={top(layer.y)} fill={layer.top} opacity={layer.glass ? 0.88 : 1}
                    stroke="rgba(255,255,255,.45)" strokeWidth="1" />
                {/* A soft sheen across the top face */}
                <polygon points={top(layer.y)} fill="url(#op-layer-sheen)" />
            </g>
        </motion.g>
    );
}

export default function LayersDiagram() {
    const ref = useRef(null);
    const inView = useInView(ref, { once: true, amount: 0.35 });
    const still = useReducedMotion();
    const shown = still || inView;
    const [hover, setHover] = useState(null);
    const [tour, setTour] = useState(null);

    // Once settled, light the layers one after another, bottom to top, until
    // someone points at one.
    useEffect(() => {
        if (!shown || still || hover) return undefined;
        const order = ['workspace', 'intelligence', 'industry', null];
        let k = 0;
        const id = setInterval(() => { setTour(order[k % order.length]); k += 1; }, 1800);
        return () => clearInterval(id);
    }, [shown, still, hover]);

    const active = hover || tour;

    return (
        <div className="op-layers" ref={ref}>
            <svg className="op-layers-svg" viewBox="0 0 420 520" role="img"
                aria-label="Three layers stacked: Workspace at the base, Intelligence in the middle, Industry Modules on top.">
                <defs>
                    <linearGradient id="op-layer-sheen" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#fff" stopOpacity=".28" />
                        <stop offset=".55" stopColor="#fff" stopOpacity="0" />
                    </linearGradient>
                    <radialGradient id="op-layer-shadow">
                        <stop offset="0" stopColor="#14293E" stopOpacity=".22" />
                        <stop offset="1" stopColor="#14293E" stopOpacity="0" />
                    </radialGradient>
                </defs>
                <ellipse cx={CX} cy={482} rx={210} ry={34} fill="url(#op-layer-shadow)" className={still ? undefined : 'op-layer-shadow'} />
                {[...LAYERS].reverse().map((l) => (
                    <Slab key={l.key} layer={l} i={LAYERS.indexOf(l)} shown={shown} still={still} active={active} hovered={hover} onHover={setHover} />
                ))}
                {/* Pulses between the layers: data up, actions back down. */}
                {!still && shown && (
                    <g className="op-layer-pulses" aria-hidden="true">
                        <circle className="p1" cx={CX} cy={348} r="4" />
                        <circle className="p2" cx={CX} cy={348} r="4" />
                        <circle className="p3" cx={CX} cy={348} r="3.5" />
                    </g>
                )}
            </svg>

            <ol className="op-layers-labels">
                {LAYERS.map((l) => (
                    <li
                        key={l.key}
                        className={`op-layers-label ${active === l.key ? 'is-active' : ''}`}
                        style={{ '--y': `${(l.y / 520) * 100}%` }}
                        onPointerEnter={() => setHover(l.key)}
                        onPointerLeave={() => setHover(null)}
                    >
                        <motion.div
                            className="op-layers-label-in"
                            initial={still ? false : { opacity: 0, x: 24 }}
                            animate={shown ? { opacity: 1, x: 0 } : undefined}
                            transition={{ duration: 0.5, delay: still ? 0 : 0.6 + (2 - LAYERS.indexOf(l)) * 0.22 }}
                        >
                            <span className="op-layers-line" aria-hidden="true" />
                            <div>
                                <small>Layer {l.no}</small>
                                <b>{l.name}</b>
                                <p>{l.body}</p>
                            </div>
                        </motion.div>
                    </li>
                ))}
            </ol>
        </div>
    );
}

/** The home page band that introduces the stack. */
export function SystemSection() {
    return (
        <section className="op-section op-system" id="system">
            <div className="op-wrap op-system-grid">
                <div className="op-system-copy">
                    <span className="op-system-eyebrow">Meet Opstead</span>
                    <h2>Three Layers. <br /><strong>One System.</strong></h2>
                    <p>Opstead is an intelligent layer that runs underneath your business. Workspace works for any business. Intelligence does the work. Industry makes it fit yours.</p>
                </div>
                <LayersDiagram />
            </div>
        </section>
    );
}
