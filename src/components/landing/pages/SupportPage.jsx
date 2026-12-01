import React from 'react';
import { HeadphonesIcon, Mail, LifeBuoy, BookOpen, ArrowRight } from 'lucide-react';

const contacts = [
  { icon: Mail, title: 'Email Or Call', desc: 'Write to info@agentrive.com or call +91 90305 40251. We reply within one business day.' },
  { icon: LifeBuoy, title: 'Help Inside The App', desc: 'Open Help & Support from the sidebar for a guide to the page you are on.' },
  { icon: BookOpen, title: 'Documentation', desc: 'Step-by-step guides for setting up your company, billing, documents and the client portal.' },
];

const faqs = [
  { q: 'How do I sign in?', a: 'Sign in with Google, or with the email and password you signed up with.' },
  { q: 'Can I change my company details after signing up?', a: 'Yes. Open Company Profile to update your logo, address, GSTIN, bank details and signature at any time.' },
  { q: 'How do I raise a GST invoice?', a: 'Go to Clients, then Billing, then Invoices, and choose New Invoice. Add line items with HSN or SAC codes and Opstead works out CGST, SGST or IGST from the two GSTINs.' },
  { q: 'Can I send documents by WhatsApp?', a: 'Yes. Share a document by email or WhatsApp; the recipient gets a portal link to view and download it, with no account needed.' },
  { q: 'Is my data secure?', a: "Your data is stored in Supabase's managed Postgres with row-level security per organisation, and is encrypted at rest and in transit. See the Security page for details." },
  { q: 'Can I export my documents?', a: 'Yes. Every document downloads as a PDF, Records lists everything you have issued, and most lists export to CSV.' },
];

const SupportPage = () => (
  <>
    <section className="sp-hero">
      <div className="sp-hero-glow" />
      <div className="eos-container">
        <div className="sp-hero-badge"><HeadphonesIcon size={12} /> Support</div>
        <h1 className="sp-hero-title">We're Here To Help</h1>
        <p className="sp-hero-subtitle">
          Get answers to your questions, report issues, or reach out to our support team directly.
        </p>
      </div>
    </section>

    <section className="eos-section" style={{ paddingTop: 0 }}>
      <div className="eos-container">
        <div className="sp-contact-grid">
          {contacts.map((c, i) => (
            <div key={i} className="sp-contact-card eos-parallax">
              <div className="sp-contact-icon"><c.icon size={22} /></div>
              <h3 className="sp-contact-title">{c.title}</h3>
              <p className="sp-contact-desc">{c.desc}</p>
            </div>
          ))}
        </div>

        <div className="eos-section-header eos-parallax" style={{ marginTop: '2rem' }}>
          <h2 className="eos-section-title">Frequently Asked Questions</h2>
        </div>

        <div className="sp-faq-list">
          {faqs.map((f, i) => (
            <div key={i} className="sp-faq-item eos-parallax">
              <h3 className="sp-faq-q">{f.q}</h3>
              <p className="sp-faq-a">{f.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    <section className="sp-cta">
      <div className="eos-container">
        <div className="sp-cta-box eos-parallax">
          <h2 className="sp-cta-title">Still need help?</h2>
          <p className="sp-cta-subtitle">Our team is available to assist you with any question or issue.</p>
          <a href="mailto:info@agentrive.com" className="eos-btn eos-btn-primary" style={{ textDecoration: 'none' }}>
            Email Support <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </section>
  </>
);

export default SupportPage;
