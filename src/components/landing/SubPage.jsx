// Frame for every public page linked from the home page's footer: the same
// header, footer, fonts and colours as the home page (landing.css, site.css).
import React, { useEffect, Suspense } from 'react';
import SiteHeader from './site/SiteHeader';
import SiteFooter from './site/SiteFooter';
import './home/landing.css';
import './site/site.css';

const SubPage = ({ children }) => {
  useEffect(() => {
    const prev = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'light');
    window.scrollTo(0, 0);
    return () => document.documentElement.setAttribute('data-theme', prev || 'light');
  }, []);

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
