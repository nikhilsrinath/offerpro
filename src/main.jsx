import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { installBrand } from './theme/palette.js'
import App from './App.jsx'
import NavHistoryProvider from './components/shell/NavHistoryProvider'
import ErrorBoundary from './components/shared/ErrorBoundary'

// Brand colours (--brand-* CSS variables) — switch palettes in src/theme/palette.js.
installBrand()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* Last resort: anything the page-level boundary in App.jsx does not catch
        (the providers, the portal, the shell itself) shows a reload screen
        instead of a blank page. */}
    <ErrorBoundary full>
      <BrowserRouter>
        <NavHistoryProvider>
          <App />
        </NavHistoryProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
