import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Loading } from './components/base'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useI18n } from './i18n/context'
import { I18nProvider } from './i18n/Provider'

// each screen in its own bundle chunk
const Overview = lazy(() => import('./pages/Overview'))
const Market = lazy(() => import('./pages/Market'))
const Asset = lazy(() => import('./pages/Asset'))
const Compare = lazy(() => import('./pages/Compare'))
const Portfolio = lazy(() => import('./pages/Portfolio'))
const Wealth = lazy(() => import('./pages/Wealth'))
const Advisors = lazy(() => import('./pages/Advisors'))
const Macro = lazy(() => import('./pages/Macro'))
const Lab = lazy(() => import('./pages/Lab'))
const Method = lazy(() => import('./pages/Method'))

function Screens() {
  const { pathname } = useLocation()
  // screens render again when the language changes
  const { idioma } = useI18n()
  return (
    <ErrorBoundary chave={pathname} idioma={idioma}>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/mercado" element={<Market />} />
          <Route path="/ativo/:ticker" element={<Asset />} />
          <Route path="/comparar" element={<Compare />} />
          <Route path="/carteira" element={<Portfolio />} />
          <Route path="/wealth" element={<Wealth />} />
          <Route path="/assessores" element={<Advisors />} />
          <Route path="/macro" element={<Macro />} />
          <Route path="/laboratorio" element={<Lab />} />
          <Route path="/metodo" element={<Method />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <HashRouter>
        <Layout>
          <Screens />
        </Layout>
      </HashRouter>
    </I18nProvider>
  )
}
