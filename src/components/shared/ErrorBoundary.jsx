import { Component } from 'react';
import { Btn } from '../ui/edge';
import { useT } from '../ui/edgeUtils';
import { HOME } from '../shell/modules';

/**
 * Catches a render error below it so one broken page does not blank the
 * whole app. Without a boundary React unmounts the entire tree on an
 * uncaught render error, which is what used to leave a white screen.
 *
 * `resetKey`: when it changes (the route, for the page boundary) the
 * boundary tries its children again, so moving to another page recovers.
 * `full`: the last-resort boundary around the whole app, which paints its own
 * background because nothing else is on screen.
 *
 * Nothing renders differently while there is no error.
 */
export default class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error('[crash]', error, info?.componentStack || '');
    }

    componentDidUpdate(prevProps) {
        if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ error: null });
        }
    }

    render() {
        if (!this.state.error) return this.props.children;
        return <CrashScreen full={this.props.full} />;
    }
}

export function CrashScreen({ full }) {
    const t = useT();
    const path = typeof window === 'undefined' ? '' : window.location.pathname;
    // A recipient on a portal link or someone joining has no dashboard to go back to.
    const showHome = !/^\/(portal|join)(\/|$)/.test(path);

    const body = (
        <div role="alert" style={{ padding: '48px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: 14, fontWeight: 500, color: t.text, marginBottom: 6 }}>
                This page ran into a problem and couldn&apos;t be shown.
            </div>
            <div style={{ fontSize: 13, color: t.faint, lineHeight: 1.7, maxWidth: 380, margin: '0 auto' }}>
                Nothing was lost. Reload to try again{showHome ? ', or go back to the dashboard' : ''}.
            </div>
            <div style={{ marginTop: 16, display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <Btn primary onClick={() => window.location.reload()}>Reload</Btn>
                {showHome && <Btn onClick={() => window.location.assign(HOME)}>Back to dashboard</Btn>}
            </div>
        </div>
    );

    if (!full) return body;
    return (
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: t.shell, fontFamily: 'Inter, system-ui, sans-serif' }}>
            {body}
        </div>
    );
}
