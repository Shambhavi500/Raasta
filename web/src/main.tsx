import { Component, StrictMode, type PropsWithChildren } from 'react'
import { createRoot } from 'react-dom/client'
import './font.css'
import App from './App'
import { I18nProvider } from './i18n'

class AppBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="shell-message">
          <h1>Raasta couldn’t open this screen</h1>
          <p>Go back to the planner to try again.</p>
          <a href="/">Open journey planner</a>
        </main>
      )
    }

    return this.props.children
  }
}

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <AppBoundary>
        <I18nProvider>
          <App />
        </I18nProvider>
      </AppBoundary>
    </StrictMode>,
  )
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ordinary browser use remains available when offline caching is blocked.
    })
  })
}

