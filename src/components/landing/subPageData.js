import { lazy } from 'react';

const product = () => import('./product/productPages');

// Public pages linked from the site footer, each drawn inside SubPage.
// Older addresses that now point elsewhere are in site/siteLinks.js (SITE_REDIRECTS).
const subPages = {
  '/product/projects': lazy(() => product().then((m) => ({ default: m.ProjectsPage }))),
  '/product/clients-and-billing': lazy(() => product().then((m) => ({ default: m.ClientsBillingPage }))),
  '/product/vendors-and-bills': lazy(() => product().then((m) => ({ default: m.VendorsBillsPage }))),
  '/product/people-and-payroll': lazy(() => product().then((m) => ({ default: m.PeoplePayrollPage }))),
  '/product/documents': lazy(() => product().then((m) => ({ default: m.DocumentsProductPage }))),
  '/product/ai': lazy(() => product().then((m) => ({ default: m.AiProductPage }))),
  '/industries': lazy(() => import('./pages/IndustriesPage')),
  '/pricing': lazy(() => import('./pages/PricingPage')),
  '/documentation': lazy(() => import('./pages/DocumentationPage')),
  '/support': lazy(() => import('./pages/SupportPage')),
  '/privacy': lazy(() => import('./pages/PrivacyPage')),
  '/terms': lazy(() => import('./pages/TermsPage')),
  '/security': lazy(() => import('./pages/SecurityPage')),
};

export default subPages;
