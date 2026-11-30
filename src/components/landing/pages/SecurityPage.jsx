import React from 'react';
import { Lock, Shield, Server, Key, Eye, RefreshCw, ArrowRight } from 'lucide-react';

const features = [
  { icon: Lock, title: 'Encrypted At Rest And In Transit', desc: 'Your data is stored encrypted, and every connection to Opstead runs over TLS. Keys for connectors such as Apollo are stored encrypted and never shown again.' },
  { icon: Shield, title: 'Row-Level Security', desc: "Every table is guarded by Postgres row-level security, so people only ever reach their own organisation's data. Roles decide what each person can see or change." },
  { icon: Key, title: 'Sign-In', desc: 'Sign in with Google or with an email and password, through Supabase Auth. Opstead never stores passwords itself.' },
  { icon: Server, title: 'Managed Infrastructure', desc: "The app runs on Vercel and your data lives in Supabase's managed Postgres database." },
  { icon: Eye, title: 'Audit Log', desc: 'Changes to important records are written to an append-only audit log: who changed what, and when.' },
  { icon: RefreshCw, title: 'Private Files', desc: 'Receipts and uploaded documents are stored privately. Download links are signed and expire after a few minutes.' },
];

const SecurityPage = () => (
  <>
    <section className="sp-hero">
      <div className="sp-hero-glow" />
      <div className="eos-container">
        <div className="sp-hero-badge"><Shield size={12} /> Security</div>
        <h1 className="sp-hero-title">Security At Opstead</h1>
        <p className="sp-hero-subtitle">
          How your company's data is stored, who can reach it, and how changes are recorded.
        </p>
      </div>
    </section>

    <section className="eos-section" style={{ paddingTop: 0 }}>
      <div className="eos-container">
        <div className="sp-features-grid">
          {features.map((f, i) => (
            <div key={i} className="sp-feature-card eos-parallax">
              <div className="sp-fc-icon"><f.icon size={22} /></div>
              <h3 className="sp-fc-title">{f.title}</h3>
              <p className="sp-fc-desc">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    <section className="sp-cta">
      <div className="eos-container">
        <div className="sp-cta-box eos-parallax">
          <h2 className="sp-cta-title">Have security questions?</h2>
          <p className="sp-cta-subtitle">Our team is happy to discuss our security practices in detail.</p>
          <a href="mailto:info@agentrive.com" className="eos-btn eos-btn-primary" style={{ textDecoration: 'none' }}>
            Email Us <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </section>
  </>
);

export default SecurityPage;
