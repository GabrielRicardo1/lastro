import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/base.css'
import App from './App.tsx'
import { reloadOnce } from './components/ErrorBoundary'

// Vite signals when a bundle chunk fails to load (new deploy with the tab open)
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnce()) e.preventDefault()
})
// loaded fine: allow another automatic reload on a future version
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('lastro:recarregou'), 10_000))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
