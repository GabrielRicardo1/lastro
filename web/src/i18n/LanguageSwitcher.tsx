import { useI18n } from './context.ts'
import type { Language } from './state.ts'

export function LanguageSwitcher() {
  const { idioma, t, setIdioma } = useI18n()
  const options: { valor: Language; rotulo: string; nome: string }[] = [
    { valor: 'pt-BR', rotulo: 'PT-BR', nome: t.idioma.pt },
    { valor: 'en', rotulo: 'EN', nome: t.idioma.en },
  ]
  return (
    <div className="idioma" role="group" aria-label={t.idioma.grupo}>
      {options.map((o, i) => (
        <span key={o.valor} className="idioma-item">
          {i > 0 && <span className="idioma-sep" aria-hidden="true">|</span>}
          <button
            type="button"
            lang={o.valor}
            aria-label={o.nome}
            aria-pressed={idioma === o.valor}
            className={idioma === o.valor ? 'ativo' : ''}
            onClick={() => setIdioma(o.valor)}
          >
            {o.rotulo}
          </button>
        </span>
      ))}
    </div>
  )
}
