// Frame for every public page linked from the home page's footer: the same
// header, footer, fonts and colours as the home page (landing.css, site.css).
import React, { useEffect, useLayoutEffect, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import SiteHeader from './site/SiteHeader';
import SiteFooter from './site/SiteFooter';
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
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="op-landing">
      <SiteHeader />
      <Suspense fallback={<div className="op-sub-loading" style={{ minHeight: '70vh' }} />}>
        <main>{children}</main>
      </Suspense>
      <SiteFooter />
    </div>
  );
};

export default SubPage;
