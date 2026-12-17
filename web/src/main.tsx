import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './estilos/base.css'
import App from './App.tsx'
import { recarregarUmaVez } from './componentes/Protecao'

// o Vite avisa quando um pedaço do bundle não carrega (deploy novo com a aba aberta)
window.addEventListener('vite:preloadError', (e) => {
  if (recarregarUmaVez()) e.preventDefault()
})
// carregou certo: libera uma nova recarga automática numa próxima versão
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('lastro:recarregou'), 10_000))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
