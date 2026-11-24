import { describe, it, expect, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ErrorBoundary, { CrashScreen } from './ErrorBoundary.jsx';

describe('ErrorBoundary', () => {
  it('renders its children untouched while nothing has failed', () => {
    const b = new ErrorBoundary({ children: 'page' });
    expect(b.render()).toBe('page');
  });

  it('switches to the crash screen on a render error', () => {
    const err = new Error('boom');
    expect(ErrorBoundary.getDerivedStateFromError(err)).toEqual({ error: err });
    const b = new ErrorBoundary({ children: 'page' });
    b.state = { error: err };
    expect(b.render().type).toBe(CrashScreen);
  });

  it('tries again when the route (resetKey) changes, and not otherwise', () => {
    const b = new ErrorBoundary({ resetKey: '/a', children: 'page' });
    let next = null;
    b.setState = (s) => { next = s; };
    b.state = { error: new Error('boom') };
    b.componentDidUpdate({ resetKey: '/a' });
    expect(next).toBeNull();
    b.props = { resetKey: '/b', children: 'page' };
    b.componentDidUpdate({ resetKey: '/a' });
    expect(next).toEqual({ error: null });
  });
});

describe('CrashScreen', () => {
  const realWindow = globalThis.window;
  afterEach(() => { globalThis.window = realWindow; });

  it('offers Reload and Back to dashboard inside the app', () => {
    globalThis.window = { location: { pathname: '/clients/billing/invoices' } };
    const html = renderToStaticMarkup(createElement(CrashScreen));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Reload');
    expect(html).toMatch(/Back to Dashboard/i); // Btn title-cases its label
  });

  it('offers only Reload to a recipient on a portal link', () => {
    globalThis.window = { location: { pathname: '/portal/abc' } };
    const html = renderToStaticMarkup(createElement(CrashScreen, { full: true }));
    expect(html).toContain('Reload');
    expect(html).not.toMatch(/dashboard/i);
  });
});
