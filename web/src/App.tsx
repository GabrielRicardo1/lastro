import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Carregando } from './componentes/base'
import { Layout } from './componentes/Layout'
import { Protecao } from './componentes/Protecao'
import { useI18n } from './i18n/contexto'
import { ProvedorI18n } from './i18n/Provedor'

// cada tela num pedaço próprio do bundle
const VisaoGeral = lazy(() => import('./paginas/VisaoGeral'))
const Mercado = lazy(() => import('./paginas/Mercado'))
const Ativo = lazy(() => import('./paginas/Ativo'))
const Comparador = lazy(() => import('./paginas/Comparador'))
const Carteira = lazy(() => import('./paginas/Carteira'))
const Wealth = lazy(() => import('./paginas/Wealth'))
const Assessores = lazy(() => import('./paginas/Assessores'))
const Macro = lazy(() => import('./paginas/Macro'))
const Laboratorio = lazy(() => import('./paginas/Laboratorio'))
const Metodo = lazy(() => import('./paginas/Metodo'))

function Telas() {
  const { pathname } = useLocation()
  // as telas voltam a renderizar quando o idioma muda
  const { idioma } = useI18n()
  return (
    <Protecao chave={pathname} idioma={idioma}>
      <Suspense fallback={<Carregando />}>
        <Routes>
          <Route path="/" element={<VisaoGeral />} />
          <Route path="/mercado" element={<Mercado />} />
          <Route path="/ativo/:ticker" element={<Ativo />} />
          <Route path="/comparar" element={<Comparador />} />
          <Route path="/carteira" element={<Carteira />} />
          <Route path="/wealth" element={<Wealth />} />
          <Route path="/assessores" element={<Assessores />} />
          <Route path="/macro" element={<Macro />} />
          <Route path="/laboratorio" element={<Laboratorio />} />
          <Route path="/metodo" element={<Metodo />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Protecao>
  )
}

export default function App() {
  return (
    <ProvedorI18n>
      <HashRouter>
        <Layout>
          <Telas />
        </Layout>
      </HashRouter>
    </ProvedorI18n>
  )
}
