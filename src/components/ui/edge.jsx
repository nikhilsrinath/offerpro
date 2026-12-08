import React, { useRef, useId, useState, useEffect, useLayoutEffect, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check, ChevronDown, EyeOff, Inbox, MoreHorizontal, Pencil, Search as SearchIcon, X } from 'lucide-react';
import { MONO, useT, useDialog, InDrawer, drawerWidth, tableFrame, thStyle, tdStyle } from './edgeUtils';
import { confirmDialog } from '../../services/confirm';
import { titleCase, titleCaseNode } from '../../utils/titleCase';
import { useStickyHead } from './useStickyHead';
import './drawer.css';
import { prefSet, prefRemove, PREFS_EVENT } from '../../services/userPrefs';

/* Set by <Modal>: buttons in the side panel's foot are the small ones
   (InDrawer, in edgeUtils, gives its controls their tighter sizes). */
const InDrawerFoot = createContext(false);

/* ══════════════════════════════════════════════════════════════════════════
   The kit every converted page is built from.

   Rules the kit encodes so pages do not have to re-decide them:
   · One typeface (Inter), three sizes, sentence case. Structure comes from
     layered surfaces (page, card, control) and hairlines.
   · Colour is signal. Greys carry the layout; the one blue marks the primary
     action, the current choice and the focused data. Any other hue means
     something specific (a status, a department, up vs down).
   · Actions live in a page toolbar or at the end of the row they act on,
     never floating over content, never as a bare icon without a label.
   · Quantities get a bar, not just a number, wherever a reader would compare.
   ══════════════════════════════════════════════════════════════════════════ */

/* ── layout ───────────────────────────────────────────────────────────────── */

/** `fill` is for the pages that are one viewport rather than a document: the
    page takes the exact height of the shell's body and manages its own
    scrolling inside, instead of growing and handing the scroll upwards. */
export function Page({ children, pad = true, fill = false }) {
    const t = useT();
    return (
        <div className="edge-page" style={{
            fontFamily: MONO, color: t.text, background: t.panel,
            padding: pad ? 0 : 0,
            ...(fill
                ? { height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }
                : { minHeight: '100%' }),
        }}>
            {children}
            <PageStyle t={t} />
        </div>
    );
}

/** The strip of controls at the top of a page. It scrolls with the page,
    so nothing floats over the content (agreed 2026-11-26); `sticky` pins it
    to the top for a page that really needs that. */
export function Toolbar({ children, right, sticky = false }) {
    const t = useT();
    return (
        <div className="edge-toolbar" style={{
            display: 'flex', alignItems: 'flex-start', gap: 10,
            padding: 10, marginBottom: 12,
            background: t.card, border: '1px solid ' + t.line, borderRadius: 12,
            ...(sticky ? { position: 'sticky', top: 0, zIndex: 20 } : {}),
        }}>
            {/* The filters wrap among themselves; the right-hand action stays
                pinned to the top line instead of dropping under them. */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {children}
            </div>
            {right && <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>{right}</div>}
        </div>
    );
}

export function Row({ children, gap = 10, wrap, align = 'center', style }) {
    return (
        <div style={{
            display: 'flex', alignItems: align, gap,
            flexWrap: wrap ? 'wrap' : 'nowrap', minWidth: 0, ...style,
        }}>{children}</div>
    );
}

export function Panel({ children, title, note, actions, pad = 0, style }) {
    const t = useT();
    const drawer = useContext(InDrawer);
    // A Panel that is only its header (a table's title bar, the table under it
    // on its own) has no body, so no line under the header either.
    const hasBody = React.Children.toArray(children).length > 0;
    // In the side panel a Panel is a section of the sheet, not a card on it:
    // no frame of its own, its title a band, its fields the sheet's rows.
    return (
        <section style={drawer ? { minWidth: 0, ...style, margin: 0, border: 0, borderRadius: 0, background: 'transparent' } : {
            border: '1px solid ' + t.line, borderRadius: 12,
            // `clip` (with its own block context) rounds the corners like `hidden`
            // but lets a table's sticky header inside hold to the page (useStickyHead).
            background: t.card, overflow: 'clip', display: 'flow-root', minWidth: 0, ...style,
        }}>
            {(title || actions) && (
                <header className="edge-panel-head" style={{
                    display: 'flex', alignItems: 'center', gap: 10, borderBottom: hasBody ? '1px solid ' + t.line : 'none',
                    ...(drawer ? { padding: '12px 20px', background: t.panelAlt } : { padding: '10px 14px' }),
                }}>
                    {/* The title and its note share a baseline: the note is smaller, so centring them sets it low. */}
                    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 10, minWidth: 0, flexWrap: 'wrap', rowGap: 2 }}>
                        <span style={{ fontSize: 13, color: t.text, fontWeight: 600, letterSpacing: '-0.005em' }}>{titleCaseNode(title)}</span>
                        {note && <span style={{ fontSize: 11.5, color: t.faint }}>{note}</span>}
                    </span>
                    <div style={{ flex: 1 }} />
                    {actions}
                </header>
            )}
            {hasBody && <div className="edge-panel-body" style={{ padding: drawer ? 0 : pad }}>{children}</div>}
        </section>
    );
}

export function Grid({ children, min = 240, gap = 12, cols }) {
    return (
        <div style={{
            display: 'grid', gap,
            gridTemplateColumns: cols || `repeat(auto-fill, minmax(${min}px, 1fr))`,
        }}>{children}</div>
    );
}

/* ── type ─────────────────────────────────────────────────────────────────── */

export function Label({ children }) {
    const t = useT();
    return <span style={{ fontSize: 12, fontWeight: 500, color: t.faint }}>{titleCaseNode(children)}</span>;
}

export function Muted({ children, size = 12 }) {
    const t = useT();
    return <span style={{ fontSize: size, color: t.faint }}>{children}</span>;
}

/* ── controls ─────────────────────────────────────────────────────────────── */

/* Three looks, as the brand palette's three colours (theme/palette.js):
     primary         — navy (light blue in dark mode): the one main action
     variant="teal"  — teal: a second, positive action (create, add, send)
     variant="soft"  — light blue: a quieter action that still reads as one
   and the default outline button for everything else. */
export function Btn({ children, onClick, primary, danger, disabled, title, size: sizeProp = 'md', type = 'button', full, style, variant, ...rest }) {
    const t = useT();
    const size = useContext(InDrawerFoot) ? 'sm' : sizeProp;
    const h = size === 'sm' ? 28 : 32;
    const look = primary ? 'primary' : variant === 'teal' || variant === 'soft' ? variant : null;
    const fill = { primary: [t.accentBtn, t.onAccent], teal: [t.teal, t.onTeal], soft: [t.soft, t.softText] }[look];
    return (
        <button
            {...rest}
            type={type} onClick={onClick} disabled={disabled} title={title}
            className={'edge-btn' + (look ? ' edge-btn-primary edge-btn-' + look : '')}
            style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                height: h, padding: size === 'sm' ? '0 10px' : '0 12px', borderRadius: 7,
                fontFamily: MONO, fontSize: size === 'sm' ? 12 : 12.5, fontWeight: 500, whiteSpace: 'nowrap',
                cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1,
                width: full ? '100%' : undefined,
                border: '1px solid ' + (fill ? 'transparent' : t.lineStrong),
                background: fill ? fill[0] : t.card,
                boxShadow: 'none',
                color: fill ? fill[1] : (danger ? t.down : t.text),
                transition: 'border-color .15s, background .15s, color .15s, opacity .15s, filter .15s',
                ...style,
            }}
        >{titleCaseNode(children)}</button>
    );
}

/** Segmented control. The default way to switch a view or filter a list,
    every option is visible, so nobody has to open a menu to learn what exists. */
export function Seg({ value, onChange, options, size = 'md', label: groupLabel }) {
    const t = useT();
    const h = size === 'sm' ? 28 : 32;
    const ids = options.map((o) => (typeof o === 'string' ? o : o.id));
    // One tab stop for the whole control; arrows move between options, the way
    // a native radio group behaves.
    const onKeyDown = (e) => {
        const i = ids.indexOf(value);
        let next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = ids[(i + 1) % ids.length];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = ids[(i - 1 + ids.length) % ids.length];
        else if (e.key === 'Home') next = ids[0];
        else if (e.key === 'End') next = ids[ids.length - 1];
        if (next == null) return;
        e.preventDefault();
        onChange(next);
        const el = e.currentTarget.querySelector(`[data-seg="${CSS.escape(String(next))}"]`);
        el?.focus();
    };
    return (
        <div role="radiogroup" aria-label={groupLabel} onKeyDown={onKeyDown} className="edge-segbar" style={{
            display: 'inline-flex', alignItems: 'center', gap: 2, height: h,
            padding: 2, boxSizing: 'border-box', border: '1px solid ' + t.line, borderRadius: 8, background: t.panelAlt,
        }}>
            {options.map((o) => {
                const id = typeof o === 'string' ? o : o.id;
                const label = typeof o === 'string' ? o : o.label;
                const active = id === value;
                return (
                    <button
                        key={id} type="button" role="radio" aria-checked={active}
                        tabIndex={active || (!ids.includes(value) && id === ids[0]) ? 0 : -1}
                        data-seg={id}
                        onClick={() => onChange(id)} className="edge-seg"
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            height: '100%', padding: '0 10px', borderRadius: 6,
                            fontFamily: MONO, fontSize: size === 'sm' ? 12 : 12.5, fontWeight: 600,
                            border: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
                            // The chosen option: the light-blue tint, navy text.
                            background: active ? t.soft : 'transparent',
                            boxShadow: 'none',
                            color: active ? t.softText : t.faint,
                            transition: 'color .14s, background .14s',
                        }}
                    >
                        {titleCaseNode(label)}
                    </button>
                );
            })}
        </div>
    );
}

export function Search({ value, onChange, placeholder = 'Search…', width = 240, height = 32 }) {
    const t = useT();
    return (
        <span className="edge-search" style={{ position: 'relative', display: 'inline-flex', width, maxWidth: '100%' }}>
            <SearchIcon size={14} aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: t.faint, pointerEvents: 'none' }} />
            <input
                type="search"
                value={value} onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder} aria-label={placeholder}
                className="edge-input"
                style={{
                    height: Math.max(height, 32), width: '100%', padding: '0 10px 0 30px', boxSizing: 'border-box',
                    background: t.card, border: '1px solid ' + t.line, borderRadius: 7,
                    color: t.text, fontFamily: MONO, fontSize: 12.5, outline: 'none',
                }}
            />
        </span>
    );
}

/** The mark for a field the form won't save without. */
export function ReqStar() {
    const t = useT();
    return <span aria-hidden="true" style={{ color: t.down, marginLeft: 3 }}>*</span>;
}

/* A field is mandatory when the caller says so, or when the control inside it
   carries `required` · so a form only has to state it once. */
function childRequired(children) {
    let req = false;
    React.Children.forEach(children, (c) => { if (c?.props?.required) req = true; });
    return req;
}

export function Field({ label, children, hint, wide, required }) {
    const t = useT();
    const drawer = useContext(InDrawer);
    const req = required ?? childRequired(children);
    // In the side panel, drawer.css lays this out as a row: the label on the
    // left, the control and its hint on the right.
    return (
        <label className="edge-field" style={{ display: 'block', minWidth: 0, gridColumn: wide ? '1 / -1' : undefined }}>
            <span className="edge-field-label" style={{
                display: 'block', fontSize: drawer ? 13.5 : 12.5, fontWeight: 500, lineHeight: drawer ? 1.4 : undefined,
                color: drawer ? t.text : t.dim, marginBottom: 6,
            }}>{titleCaseNode(label)}{req && <ReqStar />}</span>
            <span className="edge-field-control" style={{ display: 'block', minWidth: 0 }}>
                {children}
                {hint && <span className="edge-field-hint" style={{ display: 'block', fontSize: 11.5, color: t.faint, marginTop: drawer ? 8 : 5 }}>{hint}</span>}
            </span>
        </label>
    );
}

/* The panel's controls are a little shorter and squarer than the page's. */
const ctl = (drawer) => (drawer
    ? { height: 32, borderRadius: 7, fontSize: 13 }
    : { height: 32, borderRadius: 7, fontSize: 12.5 });

export function Input(props) {
    const t = useT();
    const drawer = useContext(InDrawer);
    return (
        <input
            {...props} className="edge-input"
            style={{
                verticalAlign: 'top', width: '100%', boxSizing: 'border-box', padding: drawer ? '0 11px' : '0 12px',
                background: t.panelAlt, border: '1px solid ' + (drawer ? t.lineStrong : t.line),
                color: t.text, fontFamily: MONO, outline: 'none', ...ctl(drawer), ...props.style,
            }}
        />
    );
}

export function Select({ children, ...props }) {
    const t = useT();
    const drawer = useContext(InDrawer);
    return (
        <select
            {...props} className="edge-input"
            style={{
                verticalAlign: 'top', width: '100%', boxSizing: 'border-box',
                padding: drawer ? '0 28px 0 11px' : '0 28px 0 12px', cursor: 'pointer',
                backgroundColor: t.panelAlt, border: '1px solid ' + (drawer ? t.lineStrong : t.line),
                color: t.text, fontFamily: MONO, outline: 'none', ...ctl(drawer),
                // The native control paints its own light chrome, which reads as a
                // hole in a dark panel. Draw the caret ourselves instead.
                appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none',
                backgroundImage: `linear-gradient(45deg, transparent 50%, ${t.faint} 50%), linear-gradient(135deg, ${t.faint} 50%, transparent 50%)`,
                backgroundPosition: 'calc(100% - 14px) center, calc(100% - 9px) center',
                backgroundSize: '5px 5px, 5px 5px',
                backgroundRepeat: 'no-repeat',
                ...props.style,
            }}
        >{children}</select>
    );
}

export function Textarea(props) {
    const t = useT();
    const drawer = useContext(InDrawer);
    return (
        <textarea
            {...props} className="edge-input"
            style={{
                width: '100%', boxSizing: 'border-box', padding: drawer ? '8px 11px' : '9px 12px', minHeight: drawer ? 72 : 74,
                background: t.panelAlt, border: '1px solid ' + (drawer ? t.lineStrong : t.line), borderRadius: drawer ? 7 : 10,
                color: t.text, fontFamily: MONO, fontSize: 12.5, outline: 'none',
                resize: 'vertical', lineHeight: 1.6, ...props.style,
            }}
        />
    );
}

/* ── data display ─────────────────────────────────────────────────────────── */

/** A status word, not a coloured pill: the dot carries the colour and the
    word carries the meaning, so it still reads without colour vision. */
/**
 * A status chip. The colour says what the status means, the same in every
 * module: accent (teal) in progress, warn (amber) waiting on someone, up
 * (green) done, down (red) at risk, neutral / mute (grey) not started or
 * set aside. The words are in Title Case.
 */
const WARN_INK = (t) => (t.isDark ? '#e0a020' : '#9a6300');
export function Status({ tone = 'neutral', children }) {
    const t = useT();
    const color = tone === 'up' ? t.up : tone === 'down' ? t.down : tone === 'accent' ? t.accent : tone === 'warn' ? WARN_INK(t) : tone === 'mute' ? t.ghost : t.dim;
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 9px', borderRadius: 99,
            fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap',
            color: tone === 'neutral' || tone === 'mute' ? t.dim : color,
            background: `color-mix(in srgb, ${color} ${t.isDark ? 16 : 11}%, transparent)`,
            boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 22%, transparent)`,
        }}>
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: color, flexShrink: 0 }} />
            {titleCaseNode(children)}
        </span>
    );
}

export function Avatar({ name = '', size = 26, photo }) {
    const t = useT();
    const ini = name.trim().split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase() || '?';
    return (
        <span style={{
            width: size, height: size, borderRadius: '50%', flexShrink: 0,
            background: t.accentSoft, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${t.accent} 25%, transparent)`,
            position: 'relative', overflow: 'hidden', display: 'grid', placeItems: 'center',
            fontSize: Math.max(9, Math.round(size * 0.38)), fontWeight: 600, color: t.accent,
        }}>
            {ini}
            {photo}
        </span>
    );
}

/** A share of a whole, drawn. Used wherever the page would otherwise show a
    bare percentage the reader has to compare in their head. */
export function Bar({ value, max = 1, height = 3, tone }) {
    const t = useT();
    const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
    const c = tone || t.accent;
    return (
        <span aria-hidden="true" style={{
            display: 'block', height: Math.max(5, height), background: t.panelAlt, borderRadius: 99, overflow: 'hidden',
            boxShadow: 'inset 0 0 0 1px ' + t.line,
        }}>
            <span style={{
                display: 'block', height: '100%', width: (pct * 100).toFixed(1) + '%', borderRadius: 99,
                background: `linear-gradient(90deg, color-mix(in srgb, ${c} 55%, transparent), ${c})`,
                transition: 'width .5s cubic-bezier(.16,1,.3,1)',
            }} />
        </span>
    );
}

/** Compact distribution: one row per bucket, sorted, with a bar. Replaces the
    pie charts and donut rings that were being used to show four numbers. */
export function Breakdown({ rows, total, max = 6 }) {
    const t = useT();
    const sum = total ?? rows.reduce((a, r) => a + r.value, 0);
    const top = [...rows].sort((a, b) => b.value - a.value).slice(0, max);
    const peak = Math.max(...top.map((r) => r.value), 1);
    if (top.length === 0) return <Empty>Nothing to show yet</Empty>;
    return (
        <div style={{ display: 'grid', gap: 9 }}>
            {top.map((r) => (
                <div key={r.label}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
                        {r.color && <span style={{ width: 5, height: 5, borderRadius: '50%', background: r.color, flexShrink: 0 }} />}
                        <span style={{
                            flex: 1, minWidth: 0, fontSize: 12.5, color: t.text,
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        }}>{r.label}</span>
                        <span style={{ fontSize: 12.5, color: t.text }}>{r.value}</span>
                        {sum > 0 && <span style={{ fontSize: 11, color: t.ghost, minWidth: 52, flexShrink: 0, whiteSpace: 'nowrap', textAlign: 'right' }}>
                            {Number((r.value / sum) * 100).toFixed(2)}%
                        </span>}
                    </div>
                    <Bar value={r.value} max={peak} tone={r.color} />
                </div>
            ))}
        </div>
    );
}

export function Stat({ label, value, note, tone, formula, reserveNote, empty }) {
    const t = useT();
    // No figure ('-', empty): say so in words, at the figure's height, so the
    // tile does not read as broken. `empty` names why ("Not tracked yet").
    const none = value == null || value === '' || value === '-';
    return (
        <div style={{ minWidth: 0 }}>
            {none ? (
                <div className="edge-stat-value is-empty" style={{ fontSize: 15, fontWeight: 600, lineHeight: '23px', color: t.dim }}>{empty || 'No data yet'}</div>
            ) : (
                <div className="edge-stat-value" style={{
                    fontSize: 21, fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.03em',
                    fontVariantNumeric: 'tabular-nums',
                    color: tone === 'up' ? t.up : tone === 'down' ? t.down : t.text,
                }}>{value}</div>
            )}
            <div style={{ fontSize: 12, fontWeight: 500, color: t.dim, marginTop: 5 }}>{titleCaseNode(label)}</div>
            {note
                ? <div style={{ fontSize: 11.5, color: t.faint, marginTop: 3 }}>{note}</div>
                // An empty note line, so a card without a note is as tall as one with it.
                : reserveNote && <div aria-hidden="true" style={{ fontSize: 11.5, marginTop: 3 }}>&nbsp;</div>}
            {/* How the figure is worked out, with the figures that went into it. */}
            {formula && (
                <div style={{ fontSize: 11, color: t.faint, marginTop: 6, paddingTop: 6, borderTop: '1px dashed ' + t.line, lineHeight: 1.45 }}>
                    {formula}
                </div>
            )}
        </div>
    );
}

/** The page's headline numbers, in one hairline-separated band rather than a
    row of cards: four boxes for four integers was more frame than content. */
export function StatBand({ items }) {
    return (
        <div className="edge-statband" style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', marginBottom: 12 }}>
            {items.map((s) => (
                <div key={s.label} className="stat-box" style={{ padding: '16px 18px', minWidth: 0, overflow: 'hidden' }}>
                    <Stat reserveNote {...s} />
                </div>
            ))}
        </div>
    );
}

/* ── table ────────────────────────────────────────────────────────────────── */

/* Which columns a table shows is a per-person choice, saved with the
   person's settings (0116) so it is the same on every device. Only the overrides are stored ({ key: true|false }), so a column
   added to a table later still follows its own default. */
const colStoreKey = (id) => 'edgeos.cols.' + id;
function readColPrefs(id) {
    try { return JSON.parse(localStorage.getItem(colStoreKey(id)) || '{}') || {}; } catch { return {}; }
}
function writeColPrefs(id, prefs) {
    if (Object.keys(prefs).length) prefSet(colStoreKey(id), JSON.stringify(prefs));
    else prefRemove(colStoreKey(id));
}

/** The pencil above a table. Opens a dialog in the centre of the screen listing
    every column the table can show, as toggle tiles. A column with `always`
    (the row's name, its actions) is shown as locked. */
function ColumnPicker({ cols, isOn, onToggle, onReset, onAll, changed, height = 30 }) {
    const t = useT();
    const [open, setOpen] = useState(false);
    const list = cols.filter((c) => c.pickLabel || c.label);
    const onCount = list.filter(isOn).length;

    return (
        <>
            <button
                type="button" className="edge-btn" aria-label="Edit columns" title="Edit columns"
                aria-haspopup="dialog" onClick={() => setOpen(true)}
                style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    height, padding: '0 11px', borderRadius: 9, cursor: 'pointer',
                    fontFamily: MONO, fontSize: 12.5, fontWeight: 500,
                    border: '1px solid ' + (changed ? t.accent : t.lineStrong),
                    background: t.panelAlt, boxShadow: t.highlight, color: t.text,
                }}
            ><Pencil size={13} aria-hidden="true" />Columns</button>
            {/* On the page's body, so no box around the table can clip the panel. */}
            {open && createPortal(<Modal
                open={open} onClose={() => setOpen(false)} width={560}
                title="Edit columns"
                note="Tick the columns you want in this table and untick the ones you don't. Saved to your account, so every device you sign in on shows the same columns."
                footer={<>
                    <Btn onClick={onReset} disabled={!changed}>Reset to default</Btn>
                    <Btn onClick={onAll} disabled={onCount === list.length}>Show all</Btn>
                    <div style={{ flex: 1 }} />
                    <Btn primary onClick={() => setOpen(false)}>Done</Btn>
                </>}
            >
                <div style={{ fontSize: 11.5, color: t.faint, marginBottom: 10 }}>
                    {onCount} of {list.length} columns showing
                </div>
                <div role="group" aria-label="Columns" style={{
                    display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                }}>
                    {list.map((c) => {
                        const on = isOn(c);
                        return (
                            <button
                                key={c.key} type="button" role="checkbox" aria-checked={on}
                                disabled={!!c.always} onClick={() => onToggle(c)}
                                className="edge-tr"
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                                    padding: '10px 12px', borderRadius: 10, fontFamily: MONO, fontSize: 13,
                                    cursor: c.always ? 'default' : 'pointer', color: t.text,
                                    border: '1px solid ' + (on ? t.lineStrong : t.line),
                                    background: on ? t.panelAlt : t.card,
                                    opacity: c.always ? 0.7 : 1,
                                }}
                            >
                                <span aria-hidden="true" style={{
                                    width: 17, height: 17, flexShrink: 0, borderRadius: 5,
                                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                    border: '1px solid ' + (on ? t.teal : t.lineStrong),
                                    background: on ? t.teal : 'transparent', color: t.onTeal,
                                }}>{on && <Check size={12} strokeWidth={3} />}</span>
                                <span style={{ flex: 1, minWidth: 0 }}>{titleCaseNode(c.pickLabel || c.label)}</span>
                                {c.always && <span style={{ fontSize: 10.5, color: t.faint }}>always</span>}
                            </button>
                        );
                    })}
                </div>
            </Modal>, document.body)}
        </>
    );
}

/** `cols` is every column the table can show: { key, label, align, width,
    always, def }. `def: false` starts a column hidden; `always` keeps it on.

    Give the table an `id` and write the rows as a function to get the pencil:
        <Table id="projects" cols={ALL}>{(show) => rows.map(r =>
            <Tr>{show('code') && <Td>…</Td>}…</Tr>)}</Table>
    `show(key)` says whether to draw a column. A second argument is the list of
    visible columns, for rows that loop over them. Without an `id`, or with
    plain children, nothing changes and every column in `cols` is shown.

    `lead` puts the page's own filters on the same bar as `actions` and the
    Columns button: one toolbar over the table. With `onSort`, every titled
    column has a "⋯" menu (Sort Ascending, Sort Descending, Hide Column) and
    its title sorts on click; `sort` is { key, dir: 'asc' | 'desc' } or null.
    A column with `sortable: false` keeps only Hide.

    `pickerIn` is an element in the page's own toolbar to put the Columns
    button in (for a page whose toolbar sits apart from the table). While it
    is null the button waits; leave it out to keep the button over the table.
    `pickerSize="sm"` makes it 28px, beside a panel header's small buttons. */
export function Table({ id, cols: allCols, children, empty, actions, sticky, lead, sort, onSort, pinEnd, pickerIn, pickerSize }) {
    const t = useT();
    const [prefs, setPrefs] = useState(() => (id ? readColPrefs(id) : {}));
    // Columns changed on another device arrive with the settings sync (0116):
    // an open table takes them up at once rather than on its next visit.
    useEffect(() => {
        if (!id) return undefined;
        const onPrefs = (e) => {
            if (e.detail?.keys?.includes(colStoreKey(id))) setPrefs(readColPrefs(id));
        };
        window.addEventListener(PREFS_EVENT, onPrefs);
        return () => window.removeEventListener(PREFS_EVENT, onPrefs);
    }, [id]);
    const pickable = !!id && typeof children === 'function' && allCols.length > 1;
    const isOn = (c) => !!c.always || (c.key in prefs ? !!prefs[c.key] : c.def !== false);
    const cols = pickable ? allCols.filter(isOn) : allCols;
    const shown = new Set(cols.map((c) => c.key));
    const toggle = (c) => {
        const next = { ...prefs };
        const on = !isOn(c);
        if (on === (c.def !== false)) delete next[c.key]; else next[c.key] = on;
        setPrefs(next); writeColPrefs(id, next);
    };
    const reset = () => { setPrefs({}); writeColPrefs(id, {}); };
    const showAll = () => {
        const next = Object.fromEntries(allCols.filter((c) => c.def === false).map((c) => [c.key, true]));
        setPrefs(next); writeColPrefs(id, next);
    };
    const body = typeof children === 'function' ? children((k) => shown.has(k), cols) : children;

    const { boxRef, headRef } = useStickyHead(sticky);

    const outside = pickerIn !== undefined;
    const pickerEl = pickable && <ColumnPicker cols={allCols} isOn={isOn} onToggle={toggle} onReset={reset} onAll={showAll}
        changed={Object.keys(prefs).length > 0} height={pickerSize === 'sm' ? 28 : lead || outside ? 32 : 30} />;
    const picker = outside ? null : pickerEl;
    // What a column's "⋯" offers: its sort, and hiding it (not a column that is always shown).
    const colItems = (c) => [
        onSort && c.sortable !== false && { label: 'Sort Ascending', icon: ArrowUp, onClick: () => onSort({ key: c.key, dir: 'asc' }) },
        onSort && c.sortable !== false && { label: 'Sort Descending', icon: ArrowDown, onClick: () => onSort({ key: c.key, dir: 'desc' }) },
        onSort && sort?.key === c.key && { label: 'Clear Sort', icon: X, onClick: () => onSort(null) },
        pickable && !c.always && { label: 'Hide Column', icon: EyeOff, onClick: () => toggle(c) },
    ].filter(Boolean);
    const flip = (c) => onSort(sort?.key === c.key && sort.dir === 'asc' ? { key: c.key, dir: 'desc' } : { key: c.key, dir: 'asc' });

    return (
        <div>
            {outside && pickerIn && pickerEl && createPortal(pickerEl, pickerIn)}
            {lead ? (
                <div className="prod-toolbar edge-table-bar">
                    {lead}
                    <div style={{ flex: '1 0 0' }} />
                    {actions}
                    {picker}
                </div>
            ) : ((pickable && !outside) || actions) && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                    {actions}
                    {picker}
                </div>
            )}
        <div style={tableFrame(t)}>
            <div ref={boxRef} className="edge-scroll" style={{ overflowX: 'auto' }}>
                {/* `pinEnd` holds the last column (a row's actions) at the right edge while the rest scrolls. */}
                <table className={pinEnd ? 'edge-table-pin-end' : undefined} style={{ width: '100%', borderCollapse: 'collapse', fontFamily: MONO }}>
                    <thead ref={headRef}>
                        <tr>
                            {cols.map((c) => {
                                const menu = (onSort || pickable) && c.label ? colItems(c) : [];
                                const sorted = sort?.key === c.key ? sort.dir : null;
                                const canSort = onSort && c.sortable !== false;
                                return (
                                    <th key={c.key} scope="col" aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined} style={{
                                        ...thStyle(t, c.align), width: c.width,
                                        // A collapsed border stays behind with the rows; an inset line moves with the title.
                                        ...(sticky && { borderBottom: 0, boxShadow: `inset 0 -1px 0 ${t.thBg}` }),
                                        ...(menu.length > 0 && { paddingRight: 6 }),
                                    }}>
                                        {menu.length > 0 ? (
                                            <span style={{
                                                display: 'flex', alignItems: 'center', gap: 4,
                                                justifyContent: c.align === 'right' ? 'flex-end' : 'flex-start',
                                            }}>
                                                {canSort ? (
                                                    <button type="button" onClick={() => flip(c)} title={`Sort by ${titleCase(String(c.label))}`} style={{
                                                        display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0, border: 0,
                                                        background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer',
                                                    }}>
                                                        {titleCaseNode(c.label)}
                                                        {sorted === 'asc' && <ArrowUp size={12} aria-hidden="true" />}
                                                        {sorted === 'desc' && <ArrowDown size={12} aria-hidden="true" />}
                                                    </button>
                                                ) : titleCaseNode(c.label)}
                                                <span className="edge-th-menu" style={{ display: 'inline-flex' }}>
                                                    <RowMenu size="xs" label={`Options for ${titleCase(String(c.label))}`} items={menu} />
                                                </span>
                                            </span>
                                        ) : titleCaseNode(c.label)}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>{body}</tbody>
                </table>
            </div>
            {empty}
        </div>
        </div>
    );
}

/** The bar a Table draws over itself (its `lead` and `actions`), on its own:
    for when there are no rows yet and the filters must stay over the message. */
export function TableBar({ lead, actions }) {
    return (
        <div className="prod-toolbar edge-table-bar">
            {lead}
            <div style={{ flex: '1 0 0' }} />
            {actions}
        </div>
    );
}

/** A table's name on the bar over it (Table `lead`), where a Panel's title would
    be: the table stays its own box instead of sitting inside another one. */
export function TableTitle({ children, note }) {
    const t = useT();
    return (
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 10, minWidth: 0, padding: '0 4px', lineHeight: '32px', whiteSpace: 'nowrap' }}>
            <span style={{ fontSize: 13, color: t.text, fontWeight: 600, letterSpacing: '-0.005em' }}>{titleCaseNode(children)}</span>
            {note && <span style={{ fontSize: 11.5, color: t.faint, overflow: 'hidden', textOverflow: 'ellipsis' }}>{note}</span>}
        </span>
    );
}

export function Td({ children, align, nowrap, muted, width, style }) {
    const t = useT();
    return (
        <td style={{
            ...tdStyle(t, align), width,
            color: muted ? t.dim : t.text,
            whiteSpace: nowrap ? 'nowrap' : undefined,
            ...style,
        }}>{children}</td>
    );
}

// `focus`: the key(s) a `?focus=` link finds this row by (shell/focusTarget.js).
export function Tr({ children, onClick, selected, label, debit, focus }) {
    const t = useT();
    // A clickable row is reachable and operable from the keyboard too. Keys
    // pressed on a control inside the row are left to that control.
    const onKeyDown = onClick ? (e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); }
    } : undefined;
    return (
        <tr
            className={debit ? 'edge-tr edge-tr-debit' : 'edge-tr'} onClick={onClick} onKeyDown={onKeyDown}
            tabIndex={onClick ? 0 : undefined} aria-label={label} data-focus={focus || undefined}
            style={{
                cursor: onClick ? 'pointer' : undefined,
                background: selected ? t.accentSoft : undefined,
            }}
        >{children}</tr>
    );
}

/* ── feedback ─────────────────────────────────────────────────────────────── */

/**
 * Nothing to show yet: a small icon that fits the place (`icon`, a lucide
 * icon; an inbox when none is given), an optional `title`, the words, and
 * at most one `action`. `done` is the good kind of empty (all caught up):
 * the icon on teal.
 */
export function Empty({ children, action, icon: Icon = Inbox, title, done = false }) {
    const t = useT();
    return (
        <div className="edge-empty" style={{ padding: '34px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <span aria-hidden="true" style={{
                width: 46, height: 46, borderRadius: 99, display: 'grid', placeItems: 'center', marginBottom: 4,
                background: done ? t.tealSoft : t.soft, color: done ? t.accent : t.softText,
            }}><Icon size={21} strokeWidth={1.8} /></span>
            {title && <div style={{ fontSize: 13.5, fontWeight: 600, color: t.text }}>{titleCaseNode(title)}</div>}
            {children && (
                <div style={{ fontSize: 12.5, color: t.faint, lineHeight: 1.6, maxWidth: 380 }}>
                    {children}
                </div>
            )}
            {action && <div style={{ marginTop: 8 }}>{action}</div>}
        </div>
    );
}

/** While a page's data is on its way: grey shapes of a page, not a blank box that jumps. */
export function Loading({ children = 'Loading…' }) {
    const t = useT();
    const bar = (w, h = 10) => <span style={{ display: 'block', width: w, height: h, borderRadius: 6, background: t.lineSoft }} />;
    return (
        <div role="status" aria-live="polite" className="edge-skeleton" style={{ padding: 18, display: 'grid', gap: 12 }}>
            <span className="sr-only">{children}</span>
            {bar('36%', 12)}
            <span style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                {[0, 1, 2].map((i) => <span key={i} style={{ height: 44, borderRadius: 9, background: t.lineSoft }} />)}
            </span>
            {bar('78%')}
            {bar('62%')}
            {bar('70%')}
        </div>
    );
}

/** A side panel. Slides in from the right edge at full height, one at a
    time, dismissed on Escape or a click outside, with its actions pinned to
    the foot where the reader finishes. Fields inside it are rows, label on
    the left and control on the right (drawer.css). Every form opens at the
    one 680px width; a `width` of 900 or more keeps a wide panel for the
    ones that show a table, a preview or a profile. */
/** `compact`: a short panel (a reason, a confirmation) whose buttons sit right
    under what it asks, not pinned to the foot of the screen. */
export function Modal({ open, onClose, title, note, children, footer, width = 520, compact = false }) {
    const t = useT();
    const ref = useRef(null);
    const sheetRef = useRef(null);
    const titleId = useId();
    useDialog(sheetRef, onClose, open);

    if (!open) return null;
    return (
        <div
            className="edge-drawer-backdrop"
            onMouseDown={(e) => { if (e.target === ref.current) onClose?.(); }}
            ref={ref}
            style={{ fontFamily: MONO, background: t.isDark ? 'rgba(0,0,0,.62)' : 'rgba(20,28,32,.34)' }}
        >
            {/* The palette rides along as variables, so the panel paints the
                same outside the shell too. */}
            <div ref={sheetRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
                className="edge-drawer"
                style={{
                    outline: 'none', width: drawerWidth(width),
                    '--dr-bg': t.card, '--dr-field': t.panelAlt, '--dr-line': t.line, '--dr-line-strong': t.lineStrong,
                    '--dr-text': t.text, '--dr-dim': t.dim, '--dr-faint': t.faint, '--dr-down': t.down, '--dr-shadow': t.shadow,
                }}>
                <header className="edge-drawer-head">
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <h2 id={titleId}>{titleCaseNode(title)}</h2>
                        {note && <div className="edge-drawer-note">{note}</div>}
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close" title="Close (Esc)" className="edge-drawer-close">
                        <X size={16} aria-hidden="true" />
                    </button>
                </header>
                <InDrawer.Provider value>
                    <div className="edge-drawer-body edge-scroll">
                        {children}
                        {compact && footer && (
                            <InDrawerFoot.Provider value>
                                <footer className="edge-drawer-foot compact">{footer}</footer>
                            </InDrawerFoot.Provider>
                        )}
                    </div>
                    {footer && !compact && (
                        <InDrawerFoot.Provider value>
                            <footer className="edge-drawer-foot">{footer}</footer>
                        </InDrawerFoot.Provider>
                    )}
                </InDrawer.Provider>
            </div>
        </div>
    );
}

/** A destructive action that asks first, through the app's one confirmation
    dialog (services/confirm.js). `title` and `message` word that dialog;
    `confirmLabel` is its red button. */
export function ConfirmBtn({ label = 'Delete', confirmLabel, title, message, onConfirm, size = 'sm', tone = 'danger' }) {
    const ask = async () => {
        const ok = await confirmDialog({
            title: title || `${label}?`,
            message: message || 'Are you sure? This cannot be undone.',
            confirmLabel: confirmLabel || label,
            tone,
        });
        if (ok) onConfirm();
    };
    return <Btn size={size} onClick={ask}>{label}</Btn>;
}

function PageStyle({ t }) {
    return (
        <style>{`
            .edge-page .edge-btn:not(.edge-btn-primary):hover:not(:disabled) {
                border-color: ${t.lineStrong} !important; background: ${t.soft} !important; color: ${t.softText} !important;
            }
            .edge-page .edge-btn-primary.edge-btn-primary:hover:not(:disabled) { background: ${t.accentBtnHover} !important; }
            .edge-page .edge-btn-teal.edge-btn-teal:hover:not(:disabled) { background: ${t.teal} !important; filter: brightness(.92); }
            .edge-page .edge-btn-soft.edge-btn-soft:hover:not(:disabled) { background: ${t.softHover} !important; }
            .edge-page .edge-seg:hover { color: ${t.text} !important; }
            .edge-page .edge-input:focus { border-color: ${t.ghost} !important; box-shadow: none; }
            .edge-page .edge-input::placeholder { color: ${t.faint}; }
            .edge-page input[list]::-webkit-calendar-picker-indicator { display: none !important; opacity: 0; }
            .edge-page select.edge-input option { background: ${t.card}; color: ${t.text}; }
            .edge-page .edge-toolbar :is(.edge-input, .edge-btn, .edge-dropdown) { height: 32px !important; }
            /* A toolbar or stat band brings 12px under it; in a stack that already spaces its
               blocks (a gap), the gap is the space, so the two never add up to 24. */
            .edge-page [style*="gap:"] > :is(.edge-toolbar, .edge-statband, .prod-toolbar, .prod-stats) { margin-bottom: 0 !important; }
            .edge-page .edge-btn[aria-pressed="true"]:not(.edge-btn-primary) {
                background: ${t.accentSoft} !important; border-color: color-mix(in srgb, ${t.accent} 45%, transparent) !important; color: ${t.accent} !important;
            }
            .edge-page .edge-tr:hover { background: ${t.panelAlt}; }
            .edge-page .edge-table-pin-end tr > :last-child {
                position: sticky; right: 0; z-index: 1; background: ${t.card}; box-shadow: inset 1px 0 0 ${t.line};
            }
            .edge-page .edge-table-pin-end thead tr > :last-child { background: ${t.panelAlt}; }
            .edge-page .edge-table-pin-end .edge-tr:hover > :last-child { background: ${t.panelAlt}; }
            .edge-page .edge-th-menu { opacity: 0; transition: opacity .12s; }
            .edge-page th:hover .edge-th-menu, .edge-page th:focus-within .edge-th-menu,
            .edge-page .edge-th-menu:has([aria-expanded="true"]) { opacity: 1; }
            @media (hover: none) { .edge-page .edge-th-menu { opacity: 1; } }
            .edge-page .edge-tr:focus-visible { outline-offset: -2px; background: ${t.panelAlt}; }
            .edge-page tbody tr:last-child td { border-bottom: none; }
            .edge-page .edge-scroll::-webkit-scrollbar-thumb {
                background: ${t.lineStrong}; background-clip: content-box;
            }
            .edge-page :focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
            .edge-page .edge-input:focus-visible { outline-offset: 0; }
            @media (prefers-reduced-motion: reduce) {
                .edge-page *, .edge-page *::before, .edge-page *::after {
                    animation-duration: .01ms !important; transition-duration: .01ms !important;
                }
            }
        `}</style>
    );
}

/** The sheet of a dialog whose look comes from elsewhere (the legacy
    fin-modal / customer-modal / prod-modal classes). Adds what makes it a
    dialog: the role, a name, focus kept inside, Escape to close. `as` lets a
    motion.div keep its animation. */
export function DialogSheet({ as: As = 'div', label, labelledBy, onClose, children, ...rest }) {
    const ref = useRef(null);
    useDialog(ref, onClose);
    return (
        <As
            {...rest}
            ref={ref} role="dialog" aria-modal="true" tabIndex={-1}
            aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy}
            onClick={(e) => e.stopPropagation()}
            style={{ outline: 'none', ...rest.style }}
        >{children}</As>
    );
}

/** A row's actions behind one "⋯" button. Opens a labelled list, so every
    action reads as words instead of an icon to decode. `items` takes falsy
    entries so callers can write `cond && {...}` inline. Each item:
    { label, icon, onClick, tone: 'danger' | 'success', disabled, hint, busy }.
    Danger items sit last, below a hairline. The list is portalled to <body>
    so a table's overflow cannot clip it. `{ divider: true }` draws a hairline
    between groups. `text` makes the trigger a worded button ("Actions ⌄")
    instead of the "⋯". */
export function RowMenu({ items, label = 'Actions', size = 'sm', text }) {
    const t = useT();
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState(null);
    const [hover, setHover] = useState(false);
    const btnRef = useRef(null);
    const listRef = useRef(null);
    const id = useId();

    const list = (items || []).filter(Boolean);
    const plain = list.filter((it) => it.tone !== 'danger');
    const danger = list.filter((it) => it.tone === 'danger');

    const place = () => {
        const r = btnRef.current?.getBoundingClientRect();
        if (!r) return;
        const below = window.innerHeight - r.bottom;
        const h = listRef.current?.offsetHeight || 0;
        setPos({
            right: Math.max(8, window.innerWidth - r.right),
            ...(h && below < h + 12 && r.top > below
                ? { bottom: window.innerHeight - r.top + 4 }
                : { top: r.bottom + 4 }),
        });
    };

    useLayoutEffect(() => {
        if (!open) return;
        place();
        const first = listRef.current?.querySelector('[role="menuitem"]:not([disabled])');
        first?.focus({ preventScroll: true });
    }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (listRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
            setOpen(false);
        };
        const close = () => setOpen(false);
        document.addEventListener('mousedown', onDown);
        window.addEventListener('resize', close);
        window.addEventListener('scroll', close, true);
        return () => {
            document.removeEventListener('mousedown', onDown);
            window.removeEventListener('resize', close);
            window.removeEventListener('scroll', close, true);
        };
    }, [open]);

    if (list.length === 0) return null;

    const onKey = (e) => {
        const els = Array.from(listRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || []);
        const i = els.indexOf(document.activeElement);
        if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault(); e.stopPropagation();
            setOpen(false); btnRef.current?.focus();
        } else if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
        else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus(); }
        else if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus(); }
    };

    const run = (it) => (e) => {
        e.stopPropagation();
        if (it.disabled) return;
        setOpen(false);
        btnRef.current?.focus({ preventScroll: true });
        it.onClick?.(e);
    };

    const item = (it, k) => {
        if (it.divider) return <div key={k} role="separator" style={{ height: 1, background: t.line, margin: '4px 2px' }} />;
        const Icon = it.icon;
        const colour = it.tone === 'danger' ? t.down : it.tone === 'success' ? t.up : t.text;
        return (
            <button
                key={k} type="button" role="menuitem" className="edge-menu-item"
                disabled={it.disabled} title={it.hint || undefined} onClick={run(it)}
                style={{
                    display: 'flex', alignItems: 'center', gap: 9, width: '100%',
                    padding: '7px 10px', border: 'none', borderRadius: 6, background: 'transparent',
                    color: colour, fontFamily: MONO, fontSize: 12.5, textAlign: 'left',
                    cursor: it.disabled ? 'not-allowed' : 'pointer', opacity: it.disabled || it.muted ? 0.5 : 1,
                    whiteSpace: 'nowrap',
                }}
            >
                {Icon && <Icon size={14} aria-hidden="true" style={{ flexShrink: 0 }} />}
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span>{it.busy ? (it.busyLabel || `${titleCase(it.label)}…`) : titleCaseNode(it.label)}</span>
                    {it.hint && it.showHint && (
                        <span style={{ fontSize: 11, color: t.faint, whiteSpace: 'normal', maxWidth: 220 }}>{it.hint}</span>
                    )}
                </span>
            </button>
        );
    };

    const h = size === 'xs' ? 22 : size === 'sm' ? 30 : 36;
    // A column header's "⋯" is a quiet one: no frame until it is pointed at or open.
    const ghost = size === 'xs';
    const lit = open || hover;
    return (
        <>
            <button
                ref={btnRef} type="button" className="edge-menu-trigger"
                aria-label={label} title={label}
                aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
                onClick={(e) => { e.stopPropagation(); setPos(null); setOpen((o) => !o); }}
                onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}
                onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
                style={text ? {
                    display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 10px 0 12px',
                    borderRadius: 7, cursor: 'pointer', flexShrink: 0, fontFamily: MONO, fontSize: 12.5, fontWeight: 500,
                    border: '1px solid ' + (lit ? t.text : t.lineStrong), background: t.card, color: t.text,
                    transition: 'border-color .15s, background .15s',
                } : {
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    width: h, height: h, padding: 0, borderRadius: ghost ? 6 : 9, cursor: 'pointer', flexShrink: 0,
                    border: '1px solid ' + (lit ? t.lineStrong : ghost ? 'transparent' : t.line),
                    background: lit ? t.raised : ghost ? 'transparent' : t.panelAlt,
                    boxShadow: ghost && !lit ? 'none' : t.highlight, color: ghost && !lit ? t.faint : t.text,
                    transition: 'border-color .15s, background .15s',
                }}
            >
                {text
                    ? <>{titleCaseNode(text)}<ChevronDown size={14} aria-hidden="true" /></>
                    : <MoreHorizontal size={ghost ? 14 : 15} aria-hidden="true" />}
            </button>
            {open && createPortal(
                <div
                    ref={listRef} id={id} role="menu" aria-label={label}
                    onKeyDown={onKey} onClick={(e) => e.stopPropagation()}
                    style={{
                        position: 'fixed', zIndex: 2000, minWidth: 170, padding: 4,
                        visibility: pos ? 'visible' : 'hidden',
                        top: pos?.top, bottom: pos?.bottom, right: pos?.right ?? 0,
                        background: t.card, border: '1px solid ' + t.lineStrong, borderRadius: 12,
                        boxShadow: t.shadow,
                    }}
                >
                    <style>{`
                        .edge-menu-item:hover:not(:disabled), .edge-menu-item:focus-visible { background: ${t.panelAlt} !important; outline: none; }
                    `}</style>
                    {plain.map(item)}
                    {plain.length > 0 && danger.length > 0 && (
                        <div role="separator" style={{ height: 1, background: t.line, margin: '4px 2px' }} />
                    )}
                    {danger.map((it, k) => item(it, 'd' + k))}
                </div>,
                document.body,
            )}
        </>
    );
}

/** A compact filter dropdown for page toolbars: one button that reads
    "Label  Value ⌄" and opens a list with a tick on the current choice.
    `options` is [{ id, label }]. Keyboard: Enter/Space/↑↓ opens, ↑↓ Home End
    move, Enter picks, Esc or Tab closes. The list is portalled to <body> so a
    container's overflow cannot clip it. */
export function Dropdown({ label, value, onChange, options, height = 32 }) {
    const t = useT();
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState(null);
    const [hover, setHover] = useState(false);
    const btnRef = useRef(null);
    const listRef = useRef(null);
    const id = useId();
    const current = options.find((o) => o.id === value) || options[0];

    const place = () => {
        const r = btnRef.current?.getBoundingClientRect();
        if (!r) return;
        const below = window.innerHeight - r.bottom;
        const h = listRef.current?.offsetHeight || 0;
        const w = Math.max(r.width, 200);
        setPos({
            left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)),
            minWidth: w,
            ...(h && below < h + 12 && r.top > below
                ? { bottom: window.innerHeight - r.top + 6 }
                : { top: r.bottom + 6 }),
        });
    };

    useLayoutEffect(() => {
        if (open) place();
    }, [open]);

    // Focus once the list is placed. A visibility:hidden option cannot take focus.
    const placed = open && !!pos;
    useLayoutEffect(() => {
        if (!placed) return;
        const sel = listRef.current?.querySelector('[aria-selected="true"]')
            || listRef.current?.querySelector('[role="option"]');
        sel?.focus({ preventScroll: true });
        // Scroll only the list, scrollIntoView would move the page and close it.
        if (sel && listRef.current) listRef.current.scrollTop = Math.max(0, sel.offsetTop - 5);
    }, [placed]);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (listRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
            setOpen(false);
        };
        // Scrolling the list itself is fine; scrolling the page detaches it.
        const onScroll = (e) => { if (!listRef.current?.contains(e.target)) setOpen(false); };
        const onResize = () => setOpen(false);
        document.addEventListener('mousedown', onDown);
        window.addEventListener('resize', onResize);
        window.addEventListener('scroll', onScroll, true);
        return () => {
            document.removeEventListener('mousedown', onDown);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll, true);
        };
    }, [open]);

    const pick = (o) => {
        setOpen(false);
        btnRef.current?.focus({ preventScroll: true });
        if (o.id !== value) onChange(o.id);
    };

    const onKey = (e) => {
        const els = Array.from(listRef.current?.querySelectorAll('[role="option"]') || []);
        const i = els.indexOf(document.activeElement);
        if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault(); e.stopPropagation();
            setOpen(false); btnRef.current?.focus();
        } else if (e.key === 'ArrowDown') { e.preventDefault(); els[Math.min(i + 1, els.length - 1)]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); els[Math.max(i - 1, 0)]?.focus(); }
        else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus(); }
        else if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus(); }
    };

    const active = open || hover;
    return (
        <>
            <style>{`
                .edge-dropdown:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
                .edge-dropdown-opt:hover, .edge-dropdown-opt:focus-visible { background: ${t.panelAlt} !important; outline: none; }
            `}</style>
            <button
                ref={btnRef} type="button" className="edge-dropdown"
                aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
                aria-label={`${label}: ${current?.label ?? ''}`}
                onClick={() => { setPos(null); setOpen((o) => !o); }}
                onKeyDown={(e) => {
                    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) { e.preventDefault(); setPos(null); setOpen(true); }
                }}
                onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
                style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8, height,
                    padding: '0 9px 0 11px', borderRadius: 7, cursor: 'pointer',
                    border: '1px solid ' + (active ? t.lineStrong : t.line),
                    background: active ? t.raised : t.card, color: t.text,
                    fontFamily: MONO, fontSize: 12.5, whiteSpace: 'nowrap', maxWidth: 260,
                    transition: 'border-color .15s, background .15s',
                }}
            >
                <span style={{ color: t.faint, fontSize: 11.5 }}>{titleCaseNode(label)}</span>
                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{current?.label}</span>
                <ChevronDown size={14} aria-hidden="true" style={{
                    flexShrink: 0, color: t.faint, transition: 'transform .15s',
                    transform: open ? 'rotate(180deg)' : 'none',
                }} />
            </button>
            {open && createPortal(
                <div
                    ref={listRef} id={id} role="listbox" aria-label={label}
                    onKeyDown={onKey}
                    style={{
                        position: 'fixed', zIndex: 2000, padding: 5,
                        visibility: pos ? 'visible' : 'hidden',
                        top: pos?.top, bottom: pos?.bottom, left: pos?.left ?? 0, minWidth: pos?.minWidth,
                        maxHeight: 320, overflowY: 'auto',
                        background: t.card, border: '1px solid ' + t.lineStrong, borderRadius: 12,
                        boxShadow: t.shadow,
                    }}
                >
                    {options.map((o) => {
                        const selected = o.id === value;
                        return (
                            <button
                                key={o.id} type="button" role="option" aria-selected={selected}
                                className="edge-dropdown-opt" onClick={() => pick(o)}
                                style={{
                                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
                                    width: '100%', padding: '8px 10px', border: 'none', borderRadius: 8,
                                    background: selected ? t.panelAlt : 'transparent', color: t.text,
                                    fontFamily: MONO, fontSize: 12.5, fontWeight: selected ? 600 : 400,
                                    textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap',
                                }}
                            >
                                <span>{titleCaseNode(o.label)}</span>
                                {selected
                                    ? <Check size={14} aria-hidden="true" style={{ flexShrink: 0, color: t.accent }} />
                                    : <span aria-hidden="true" style={{ width: 14, flexShrink: 0 }} />}
                            </button>
                        );
                    })}
                </div>,
                document.body,
            )}
        </>
    );
}
