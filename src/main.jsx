import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/noto-sans-devanagari'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/jetbrains-mono'
import './styles/studio-fonts.css'
import './styles/tokens.css'
import './styles/global.css'
import './styles/clip-start.css'
import './styles/layout.css'
import './styles/home.css'
import './styles/tools.css'
import './styles/content.css'
import './styles/v3.css'
import './styles/ui-upgrades.css'
import './styles/fx.css'
import './styles/mobile.css'
import App from './App'
import { origin, pageKey } from './data/pages'

const root = document.getElementById('root')
const Router = import.meta.env.MODE === 'standalone' ? HashRouter : BrowserRouter
const app = (
  <React.StrictMode>
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </Router>
  </React.StrictMode>
)
const canonical = document.querySelector('link[rel=canonical]')?.href
if (root.firstElementChild && canonical === origin + pageKey(location.pathname)) hydrateRoot(root, app)
else createRoot(root).render(app)
