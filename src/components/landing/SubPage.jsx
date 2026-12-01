// Frame for every public page linked from the home page's footer: the same
// header, footer, fonts and colours as the home page (landing.css, site.css).
import React, { useEffect, useLayoutEffect, Suspense } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import SiteHeader from './site/SiteHeader';
import SiteFooter from './site/SiteFooter';
import { useSiteMeta } from './site/useSiteMeta';
import './home/landing.css';
import './site/site.css';

const SubPage = ({ children }) => {
  useEffect(() => {
    const prev = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'light');
    return () => document.documentElement.setAttribute('data-theme', prev || 'light');
  }, []);

  // React keeps this frame between footer pages, so start each new page at its top.
  const { pathname } = useLocation();
  useSiteMeta(pathname);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="op-landing op-sub">
      <SiteHeader />
      {/* Back to the home page, at the left edge of the content, level with the page's label. */}
      <div className="op-wrap op-backrow">
        <Link to="/" className="op-back" aria-label="Back to the home page" title="Back to the home page">
          <ArrowLeft size={18} />
        </Link>
      </div>
      <Suspense fallback={<div className="op-sub-loading" style={{ minHeight: '70vh' }} />}>
        <main>{children}</main>
      </Suspense>
      <SiteFooter />
    </div>
  );
};

export default SubPage;
