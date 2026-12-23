// Checagens do i18n: paridade entre os dicionários e varredura de texto fixo nas telas.
// Roda com `npm run test:i18n` (node --test; o Node remove os tipos sozinho).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseAst } from 'vite'
import { categoriasEn } from '../src/i18n/categorias.ts'
import { en } from '../src/i18n/en.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

// I18N_SRC aponta a varredura para outra pasta (útil para conferir que ela acusa texto fixo)
const SRC = process.env.I18N_SRC ?? fileURLToPath(new URL('../src/', import.meta.url))

// ------------------------------------------------------------- paridade

type Problema = string

function comparar(pt: unknown, outro: unknown, caminho: string, erros: Problema[]) {
  if (typeof pt === 'function') {
    if (typeof outro !== 'function') return void erros.push(`${caminho}: deveria ser função`)
    if (pt.length !== outro.length) erros.push(`${caminho}: aridade ${pt.length} contra ${outro.length}`)
    const args = Array.from({ length: pt.length }, (_, i) => `x${i}`)
    for (const [nome, f] of [['pt-BR', pt], ['en', outro]] as const) {
      const r = (f as (...a: string[]) => unknown)(...args)
      if (typeof r !== 'string' || !r.trim()) erros.push(`${caminho} (${nome}): função devolve texto vazio`)
    }
    return
  }
  if (Array.isArray(pt)) {
    if (!Array.isArray(outro)) return void erros.push(`${caminho}: deveria ser lista`)
    if (pt.length !== outro.length) erros.push(`${caminho}: ${pt.length} itens contra ${outro.length}`)
    pt.forEach((v, i) => comparar(v, outro[i], `${caminho}[${i}]`, erros))
    return
  }
  if (pt && typeof pt === 'object') {
    if (!outro || typeof outro !== 'object') return void erros.push(`${caminho}: deveria ser objeto`)
    const a = Object.keys(pt), b = Object.keys(outro)
    for (const k of a) if (!(k in outro)) erros.push(`${caminho}.${k}: falta em en`)
    for (const k of b) if (!(k in pt)) erros.push(`${caminho}.${k}: sobra em en`)
    for (const k of a) if (k in outro) comparar((pt as Record<string, unknown>)[k], (outro as Record<string, unknown>)[k], `${caminho}.${k}`, erros)
    return
  }
  if (typeof pt === 'string') {
    if (typeof outro !== 'string') return void erros.push(`${caminho}: deveria ser texto`)
    if (!pt.trim()) erros.push(`${caminho}: vazio em pt-BR`)
    if (!outro.trim()) erros.push(`${caminho}: vazio em en`)
  }
}

/** todos os textos de um dicionário, com as funções chamadas com argumentos de exemplo */
function textos(v: unknown, caminho = ''): [string, string][] {
  if (typeof v === 'string') return [[caminho, v]]
  if (typeof v === 'function') return [[caminho, String(v(...Array.from({ length: v.length }, () => '1')))]]
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => textos(x, `${caminho}.${k}`))
  return []
}

test('pt-BR e en têm as mesmas chaves, sem valores vazios', () => {
  const erros: Problema[] = []
  comparar(ptBR, en, 'dic', erros)
  assert.deepEqual(erros, [])
})

test('mapa de categorias dos dados não tem valores vazios', () => {
  const vazios = Object.entries(categoriasEn).filter(([k, v]) => !k.trim() || !v.trim())
  assert.deepEqual(vazios, [])
})

test('textos em inglês sem travessão nem emoji', () => {
  const ruins = [...textos(en), ...Object.entries(categoriasEn)].filter(([, s]) => /[\u2013\u2014]|\p{Extended_Pictographic}/u.test(s))
  assert.deepEqual(ruins, [])
})

// ---------------------------------------------------- texto fixo nas telas

// atributos e propriedades que viram texto na tela
const ATRIBUTOS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label', 'rotulo', 'titulo', 'sub', 'nota', 'descricao', 'detalhe', 'dica', 'texto', 'rotuloX', 'rotuloY', 'nome'])
const PROPRIEDADES = new Set(['title', 'placeholder', 'label', 'rotulo', 'titulo', 'sub', 'nota', 'descricao', 'detalhe', 'dica', 'texto', 'nome'])
const CHAMADAS = new Set(['alert', 'confirm', 'prompt', 'setErro', 'setAviso', 'Error'])
// nomes próprios e termos técnicos que ficam iguais nos dois idiomas
const PERMITIDAS = new Set([
  'Lastro', 'Ibovespa', 'Selic', 'Yahoo', 'Finance', 'Sharpe', 'Sortino', 'Calmar', 'Kupiec', 'Christoffersen', 'Carhart', 'Ctrl',
  'Equity', 'desk', 'Wealth', 'management', 'Advisor', 'BI', 'Investment', 'Intelligence', 'TradingView',
])
// pistas de português em qualquer texto, mesmo fora das posições acima
const PORTUGUES = /[áàâãéêíóôõúç]|\b(de|da|do|das|dos|em|para|com|sem|por|não|mais|menos|ou|um|uma)\b/i
// chaves, classes CSS e outros identificadores: código, não texto
const IDENTIFICADOR = /^[a-z][a-z0-9_]*(-[a-z0-9_]+)*$/
const portugues = (s: string) => PORTUGUES.test(s) && !IDENTIFICADOR.test(s) && !permitido(s)

function permitido(s: string) {
  const palavras = s.match(/\p{L}+/gu) ?? []
  return palavras.every((p) => p.length === 1 || PERMITIDAS.has(p) || p === p.toUpperCase())
}

type No = { type: string; start: number; end: number; [k: string]: unknown }

function arquivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return e.name === 'i18n' ? [] : arquivos(p)
    return /\.tsx$/.test(e.name) ? [p] : []
  })
}

function varrer(arquivo: string) {
  const codigo = readFileSync(arquivo, 'utf8')
  const linhas = codigo.split(/\r?\n/)
  const inicioLinha: number[] = [0]
  for (let i = 0; i < codigo.length; i++) if (codigo[i] === '\n') inicioLinha.push(i + 1)
  const linhaDe = (pos: number) => {
    let a = 0, b = inicioLinha.length - 1
    while (a < b) {
      const m = (a + b + 1) >> 1
      if (inicioLinha[m] <= pos) a = m
      else b = m - 1
    }
    return a
  }
  const ignorado = (pos: number) => {
    const l = linhaDe(pos)
    return /i18n-ignore/.test(linhas[l]) || (l > 0 && /^\s*\/\/.*i18n-ignore/.test(linhas[l - 1]))
  }
  const achados: string[] = []
  const vistos = new Set<number>()
  const marcar = (no: No, texto: string, motivo: string) => {
    if (vistos.has(no.start) || ignorado(no.start)) return
    vistos.add(no.start)
    achados.push(`${relative(SRC, arquivo)}:${linhaDe(no.start) + 1} ${motivo}: ${JSON.stringify(texto.trim().slice(0, 80))}`)
  }

  /** textos literais que aparecem como resultado de uma expressão */
  const folhas = (e: No | null | undefined): { no: No; texto: string }[] => {
    if (!e) return []
    if (e.type === 'Literal' && typeof e.value === 'string') return [{ no: e, texto: e.value }]
    if (e.type === 'TemplateLiteral') return (e.quasis as No[]).map((q) => ({ no: q, texto: (q.value as { cooked: string }).cooked ?? '' }))
    if (e.type === 'ConditionalExpression') return [...folhas(e.consequent as No), ...folhas(e.alternate as No)]
    if (e.type === 'LogicalExpression') return folhas(e.right as No)
    if (e.type === 'BinaryExpression' && e.operator === '+') return [...folhas(e.left as No), ...folhas(e.right as No)]
    if (e.type === 'JSXExpressionContainer') return folhas(e.expression as No)
    if (e.type === 'TSAsExpression' || e.type === 'ParenthesizedExpression') return folhas(e.expression as No)
    return []
  }
  const checar = (e: No | null | undefined, motivo: string) => {
    for (const f of folhas(e)) if (/\p{L}/u.test(f.texto) && !permitido(f.texto)) marcar(f.no, f.texto, motivo)
  }

  const nomeAtributo = (n: No) => {
    const nm = n.name as No
    return nm.type === 'JSXIdentifier' ? (nm.name as string) : ''
  }
  const nomeChave = (k: No) => (k.type === 'Identifier' ? (k.name as string) : k.type === 'Literal' ? String(k.value) : '')

  // posições que não são texto de tela: imports, comparações, chaves de objeto
  const fora = new Set<No>()

  const andar = (n: unknown, pai: No | null) => {
    if (Array.isArray(n)) return n.forEach((x) => andar(x, pai))
    if (!n || typeof n !== 'object' || typeof (n as No).type !== 'string') return
    const no = n as No
    switch (no.type) {
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
        if (no.source) fora.add(no.source as No)
        break
      case 'BinaryExpression':
        if (['===', '!==', '==', '!=', 'in'].includes(no.operator as string)) {
          fora.add(no.left as No)
          fora.add(no.right as No)
        }
        break
      case 'SwitchCase':
        if (no.test) fora.add(no.test as No)
        break
      case 'Property':
        fora.add(no.key as No)
        if (PROPRIEDADES.has(nomeChave(no.key as No))) checar(no.value as No, `propriedade ${nomeChave(no.key as No)}`)
        break
      case 'MemberExpression':
        if (no.computed) fora.add(no.property as No)
        break
      case 'JSXText':
        if (/\p{L}/u.test(no.value as string) && !permitido(no.value as string)) marcar(no, no.value as string, 'texto JSX')
        break
      case 'JSXAttribute':
        if (ATRIBUTOS.has(nomeAtributo(no))) checar(no.value as No, `atributo ${nomeAtributo(no)}`)
        break
      case 'JSXExpressionContainer':
        if (pai && (pai.type === 'JSXElement' || pai.type === 'JSXFragment')) checar(no.expression as No, 'texto JSX')
        break
      case 'CallExpression':
      case 'NewExpression': {
        const c = no.callee as No
        const nome = c.type === 'Identifier' ? (c.name as string) : c.type === 'MemberExpression' ? nomeChave(c.property as No) : ''
        if (CHAMADAS.has(nome)) (no.arguments as No[]).forEach((a) => checar(a, `${nome}()`))
        break
      }
      case 'Literal':
        if (typeof no.value === 'string' && !fora.has(no) && portugues(no.value)) marcar(no, no.value, 'texto em português')
        break
      case 'TemplateElement': {
        const s = (no.value as { cooked: string }).cooked ?? ''
        if (portugues(s)) marcar(no, s, 'texto em português')
        break
      }
    }
    for (const [k, v] of Object.entries(no)) if (k !== 'type' && v && typeof v === 'object') andar(v, no)
  }

  andar(parseAst(codigo, { lang: 'tsx' }), null)
  return achados
}

test('telas sem texto fixo fora do dicionário', () => {
  const lista = arquivos(SRC)
  assert.ok(lista.length > 10, 'nenhum .tsx encontrado')
  const achados = lista.flatMap(varrer)
  assert.deepEqual(achados, [], `\n${achados.join('\n')}`)
})
