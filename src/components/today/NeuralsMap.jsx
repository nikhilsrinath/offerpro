import React, { useEffect, useRef } from 'react';
import {
    Check, Users, Handshake, Wallet, Package, FileText, Workflow, Activity, History,
} from 'lucide-react';

/* ══════════════════════════════════════════════════════════════════════════
   The picture on the Activate Neurals screen: a constellation.

   Each area Opstead already holds is a cluster of records floating in a
   slowly turning 3D space. Reading an area lights its cluster, then draws
   named links to the areas already read. The names are real link types the
   brain stores in brain_edges (billed_to, works_on, includes …); which areas
   they join here is illustrative. When the build lands, a core forms at the
   centre and the network turns as one.

   phase 'idle'      clusters sit dim with dashed inner links, turning slowly.
         'building'  the area the caption names (`focus`, one of
                     NeuralsActivation's STEPS) lights up and links to the
                     areas already passed; the newest link names show.
         'done'      every link lit and named, the core forms with a check.

   Drawn on one canvas in a 500 × 400 space. The area chips are HTML so they
   stay crisp and share the app's chip style; each frame moves them over
   their cluster. Colours come from the theme tokens and are re-read as the
   theme changes. Reduced motion gets a still frame of each state.
   ══════════════════════════════════════════════════════════════════════════ */

const W = 500;
const H = 400;
const CX = W / 2;
const CY = H / 2;

// Labels match NeuralsActivation's STEPS exactly.
const AREAS = [
    { id: 'Team', Icon: Users },
    { id: 'Customers', Icon: Handshake },
    { id: 'Finance', Icon: Wallet },
    { id: 'Products', Icon: Package },
    { id: 'Documents', Icon: FileText },
    { id: 'Operations', Icon: Workflow },
    { id: 'Activity', Icon: Activity },
    { id: 'History', Icon: History },
];
const IDS = AREAS.map((a) => a.id);

// [from, to, link name] — names from brain_edges.rel, spaces for underscores.
const LINKS = [
    ['Finance', 'Customers', 'billed to'],
    ['Finance', 'Products', 'includes'],
    ['Team', 'Operations', 'works on'],
    ['Operations', 'Customers', 'for client'],
    ['Documents', 'Team', 'document of'],
    ['Documents', 'Customers', 'issued to'],
    ['Activity', 'Customers', 'about'],
    ['Products', 'Operations', 'allocated to'],
    ['Activity', 'Team', 'requested by'],
    ['History', 'Operations', 'part of'],
];

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// One fixed shape on every load: a seeded random, then clusters spread over a
// sphere with a few records each and their two nearest neighbours linked.
function buildScene() {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const gauss = () => clamp(Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd()), -2, 2);
    const GOLD = Math.PI * (3 - Math.sqrt(5));
    const clusters = IDS.map((id, i) => {
        const y = 1 - ((i + 0.5) / IDS.length) * 2;
        const r = Math.sqrt(1 - y * y);
        const th = i * GOLD;
        const c = { x: Math.cos(th) * r * 128, y: y * 112, z: Math.sin(th) * r * 128 };
        const pts = Array.from({ length: 15 }, () => ({ x: c.x + gauss() * 17, y: c.y + gauss() * 17, z: c.z + gauss() * 17 }));
        const edges = [];
        pts.forEach((p, a) => {
            pts.map((q, b) => [b, (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2])
                .filter(([b]) => b !== a)
                .sort((u, v) => u[1] - v[1])
                .slice(0, 2)
                .forEach(([b]) => { if (!edges.some(([x, y2]) => x === b && y2 === a)) edges.push([a, b]); });
        });
        return { id, i, c, pts, edges, litAt: 0 };
    });
    const links = LINKS.map(([a, b, label]) => {
        const A = clusters[IDS.indexOf(a)];
        const B = clusters[IDS.indexOf(b)];
        return { A, B, label, pa: A.pts[Math.floor(rnd() * 15)], pb: B.pts[Math.floor(rnd() * 15)] };
    });
    return { clusters, links };
}

// Normalise any CSS colour (hex, rgb(), var-resolved) to [r, g, b].
function colourReader() {
    const probe = document.createElement('canvas').getContext('2d');
    return (value, fallback) => {
        probe.fillStyle = '#000';
        probe.fillStyle = value || fallback;
        const s = probe.fillStyle;
        if (s[0] === '#') { const n = parseInt(s.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
        const m = s.match(/[\d.]+/g) || [0, 0, 0];
        return [+m[0], +m[1], +m[2]];
    };
}

export default function NeuralsMap({ phase, focus }) {
    const boxRef = useRef(null);
    const canvasRef = useRef(null);
    const chipRefs = useRef([]);
    const coreRef = useRef(null);
    // The animation loop reads the latest props from here, so it starts once.
    const live = useRef({ phase, focus, seen: new Set(), doneAt: 0 });

    // Track what the build has passed and when each cluster lit up. Done
    // during render: it only touches the ref, so React state stays untouched.
    const s = live.current;
    if (s.phase !== phase || s.focus !== focus) {
        if (phase !== 'building') s.seen = new Set();
        else if (focus) s.seen.add(focus);
        if (phase === 'done' && s.phase !== 'done') s.doneAt = performance.now();
        s.phase = phase;
        s.focus = focus;
        s.dirty = true;
    }

    const stateOf = (id) => {
        if (phase === 'done') return 'on';
        if (phase === 'building') return id === focus ? 'hot' : s.seen.has(id) ? 'on' : 'off';
        return 'idle';
    };

    useEffect(() => {
        const box = boxRef.current;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        const read = colourReader();
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        const { clusters, links } = buildScene();
        const st = live.current;
        const stateNow = (id) => {
            if (st.phase === 'done') return 'on';
            if (st.phase === 'building') return id === st.focus ? 'hot' : st.seen.has(id) ? 'on' : 'off';
            return 'idle';
        };

        let C = {};
        const readTokens = () => {
            const cs = getComputedStyle(box);
            C = {
                a: read(cs.getPropertyValue('--na-a').trim(), '#0EA5E9'),
                b: read(cs.getPropertyValue('--na-b').trim(), '#6366F1'),
                line: read(cs.getPropertyValue('--line-2').trim(), '#CBD5E1'),
                muted: read(cs.getPropertyValue('--muted').trim(), '#64748B'),
                card: read(cs.getPropertyValue('--card').trim(), '#FFFFFF'),
                sel: read(cs.getPropertyValue('--accent').trim(), '#0284C7'),
                selSoft: read(cs.getPropertyValue('--accent-soft').trim(), '#E0F2FE'),
            };
        };
        readTokens();

        const fit = () => {
            const r = box.getBoundingClientRect();
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.max(1, Math.round(r.width * dpr));
            canvas.height = Math.max(1, Math.round(r.height * dpr));
            ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
        };
        const ro = new ResizeObserver(fit);
        ro.observe(box);
        fit();

        let visible = true;
        const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
        io.observe(box);

        const AX = -0.36;
        const cosX = Math.cos(AX);
        const sinX = Math.sin(AX);
        let ay = 0.6;
        let last = performance.now();
        let frame = 0;
        let raf = 0;

        const proj = (p, cy, sy) => {
            const x = p.x * cy - p.z * sy;
            const z1 = p.x * sy + p.z * cy;
            const y = p.y * cosX - z1 * sinX;
            const z = p.y * sinX + z1 * cosX;
            const k = 520 / (520 + z);
            return { x: CX + x * k, y: CY + y * k, s: k, z };
        };

        const draw = (now) => {
            raf = requestAnimationFrame(draw);
            if (!visible) { last = now; return; }
            if (++frame % 30 === 0) readTokens();

            // cluster light-up times follow the phase
            if (st.dirty) {
                st.dirty = false;
                for (const c of clusters) {
                    const on = stateNow(c.id) === 'on' || stateNow(c.id) === 'hot';
                    if (on && !c.litAt) c.litAt = now;
                    if (!on) c.litAt = 0;
                }
            }

            const still = reduce.matches;
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const since = (now - st.doneAt) / 1000;
            const speed = st.phase === 'done' ? 0.18 + 0.5 * Math.exp(-since * 1.2) : st.phase === 'building' ? 0.22 : 0.14;
            if (!still) ay += dt * speed;
            const cy = Math.cos(ay);
            const sy = Math.sin(ay);
            const prog = (t0, dur = 700) => (still ? 1 : clamp((now - t0) / dur));
            const isOn = (x) => x === 'on' || x === 'hot';

            ctx.clearRect(0, 0, W, H);

            // the core forms once everything is connected
            const coreK = st.phase === 'done' ? prog(st.doneAt + 300, 900) : 0;
            if (coreK > 0) {
                for (const c of clusters) {
                    const p = proj(c.c, cy, sy);
                    ctx.strokeStyle = rgba(C.a, 0.18 * coreK);
                    ctx.lineWidth = 1;
                    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(CX, CY); ctx.stroke();
                }
                const glow = ctx.createRadialGradient(CX, CY, 0, CX, CY, 56);
                glow.addColorStop(0, rgba(C.b, 0.3 * coreK));
                glow.addColorStop(1, rgba(C.b, 0));
                ctx.fillStyle = glow;
                ctx.beginPath(); ctx.arc(CX, CY, 56, 0, 7); ctx.fill();
                const g = ctx.createLinearGradient(CX - 20, CY - 20, CX + 20, CY + 20);
                g.addColorStop(0, rgba(C.a, coreK));
                g.addColorStop(1, rgba(C.b, coreK));
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(CX, CY, 20 * (0.6 + 0.4 * coreK), 0, 7); ctx.fill();
            }
            if (coreRef.current) coreRef.current.style.opacity = String(coreK);

            // links inside each area
            for (const c of clusters) {
                const state = stateNow(c.id);
                const lit = isOn(state);
                const k = lit ? prog(c.litAt) : 1;
                c.P = c.pts.map((p) => proj(p, cy, sy));
                ctx.lineWidth = state === 'hot' ? 1.3 : 1;
                ctx.setLineDash(lit ? [] : [2, 4]);
                for (const [a, b] of c.edges) {
                    const A = c.P[a];
                    const B = c.P[b];
                    const depth = clamp(1 - (A.z + 140) / 380, 0.25, 1);
                    ctx.strokeStyle = lit
                        ? rgba(state === 'hot' ? C.b : C.a, (state === 'hot' ? 0.8 : 0.5) * depth)
                        : rgba(C.line, 0.8 * depth);
                    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(A.x + (B.x - A.x) * k, A.y + (B.y - A.y) * k); ctx.stroke();
                }
            }
            ctx.setLineDash([]);

            // named links between areas, drawn once both ends are read
            const labels = [];
            for (const l of links) {
                const sa = stateNow(l.A.id);
                const sb = stateNow(l.B.id);
                if (!isOn(sa) || !isOn(sb)) continue;
                const k = prog(Math.max(l.A.litAt, l.B.litAt) + 250, 800);
                const A = proj(l.pa, cy, sy);
                const B = proj(l.pb, cy, sy);
                const mx = (A.x + B.x) / 2;
                const my = (A.y + B.y) / 2 - 18;
                const g = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
                g.addColorStop(0, rgba(C.a, 0.75));
                g.addColorStop(1, rgba(C.b, 0.75));
                ctx.strokeStyle = g;
                ctx.lineWidth = 1.3;
                ctx.beginPath(); ctx.moveTo(A.x, A.y);
                for (let i = 1; i <= 20 * k; i++) {
                    const t = i / 20;
                    const u = 1 - t;
                    ctx.lineTo(u * u * A.x + 2 * u * t * mx + t * t * B.x, u * u * A.y + 2 * u * t * my + t * t * B.y);
                }
                ctx.stroke();
                const fresh = st.phase === 'building' && (sa === 'hot' || sb === 'hot');
                if (k >= 1 && (fresh || st.phase === 'done')) labels.push({ x: mx, y: my + 9, text: l.label, strong: fresh });
            }

            // records, far ones first
            const all = [];
            for (const c of clusters) {
                const state = stateNow(c.id);
                for (const p of c.P) all.push([p, state, c]);
            }
            all.sort((u, v) => v[0].z - u[0].z);
            for (const [p, state, c] of all) {
                const depth = clamp(1 - (p.z + 140) / 380, 0.3, 1);
                const lit = isOn(state);
                const k = lit ? prog(c.litAt, 500) : 0;
                const r = (1.5 + k * 0.9 + (state === 'hot' ? 0.7 : 0)) * p.s;
                if (state === 'hot') {
                    ctx.fillStyle = rgba(C.a, 0.16);
                    ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, 7); ctx.fill();
                }
                ctx.fillStyle = lit
                    ? rgba(mix(C.a, C.b, state === 'hot' ? 0.8 : (c.i / 7) * 0.6), (0.55 + 0.45 * k) * depth)
                    : rgba(C.muted, 0.45 * depth);
                ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
            }

            // link names
            ctx.font = '600 10px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const l of labels) {
                const w = ctx.measureText(l.text).width + 12;
                ctx.fillStyle = rgba(l.strong ? C.selSoft : C.card, 0.92);
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(l.x - w / 2, l.y - 8, w, 16, 8); else ctx.rect(l.x - w / 2, l.y - 8, w, 16);
                ctx.fill();
                ctx.fillStyle = rgba(l.strong ? C.sel : C.muted, 1);
                ctx.fillText(l.text, l.x, l.y + 0.5);
            }

            // area chips ride above their cluster; far ones fade back
            clusters.forEach((c, i) => {
                const el = chipRefs.current[i];
                if (!el) return;
                const p = proj(c.c, cy, sy);
                el.style.left = `${(p.x / W) * 100}%`;
                el.style.top = `${((p.y - 34 * p.s) / H) * 100}%`;
                el.style.opacity = p.z > 30 ? '0.55' : '1';
                el.style.zIndex = String(Math.round(300 - p.z));
            });
        };
        raf = requestAnimationFrame(draw);

        return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
    }, []);

    return (
        <div className="na-map" data-phase={phase} ref={boxRef}>
            <canvas className="na-map-canvas" ref={canvasRef} aria-hidden="true" />

            <span className="na-core-icon" ref={coreRef} aria-hidden="true">
                {phase === 'done' && <Check size="40%" strokeWidth={2.6} />}
            </span>

            {AREAS.map(({ id, Icon }, i) => (
                <span key={id} ref={(el) => { chipRefs.current[i] = el; }} className={`na-chip is-${stateOf(id)}`}>
                    <Icon size="1.15em" strokeWidth={1.9} aria-hidden="true" />
                    {id}
                </span>
            ))}
        </div>
    );
}
