// i18n checks: parity between the dictionaries and a scan for hard-coded text in the screens.
// Run with `npm run test:i18n` (node --test; Node strips the types by itself).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseAst } from 'vite'
import { categoriasEn } from '../src/i18n/categories.ts'
import { en } from '../src/i18n/en.ts'
import { ptBR } from '../src/i18n/pt-BR.ts'

// I18N_SRC points the scan at another folder (useful to check that it flags hard-coded text)
const SRC = process.env.I18N_SRC ?? fileURLToPath(new URL('../src/', import.meta.url))

// --------------------------------------------------------------- parity

type Problem = string

function compare(pt: unknown, other: unknown, path: string, erros: Problem[]) {
  if (typeof pt === 'function') {
    if (typeof other !== 'function') return void erros.push(`${path}: deveria ser função`)
    if (pt.length !== other.length) erros.push(`${path}: aridade ${pt.length} contra ${other.length}`)
    const args = Array.from({ length: pt.length }, (_, i) => `x${i}`)
    for (const [name, f] of [['pt-BR', pt], ['en', other]] as const) {
      const r = (f as (...a: string[]) => unknown)(...args)
      if (typeof r !== 'string' || !r.trim()) erros.push(`${path} (${name}): função devolve texto vazio`)
    }
    return
  }
  if (Array.isArray(pt)) {
    if (!Array.isArray(other)) return void erros.push(`${path}: deveria ser lista`)
    if (pt.length !== other.length) erros.push(`${path}: ${pt.length} itens contra ${other.length}`)
    pt.forEach((v, i) => compare(v, other[i], `${path}[${i}]`, erros))
    return
  }
  if (pt && typeof pt === 'object') {
    if (!other || typeof other !== 'object') return void erros.push(`${path}: deveria ser objeto`)
    const a = Object.keys(pt), b = Object.keys(other)
    for (const k of a) if (!(k in other)) erros.push(`${path}.${k}: falta em en`)
    for (const k of b) if (!(k in pt)) erros.push(`${path}.${k}: sobra em en`)
    for (const k of a) if (k in other) compare((pt as Record<string, unknown>)[k], (other as Record<string, unknown>)[k], `${path}.${k}`, erros)
    return
  }
  if (typeof pt === 'string') {
    if (typeof other !== 'string') return void erros.push(`${path}: deveria ser texto`)
    if (!pt.trim()) erros.push(`${path}: vazio em pt-BR`)
    if (!other.trim()) erros.push(`${path}: vazio em en`)
  }
}

/** every text in a dictionary, with functions called with sample arguments */
function texts(v: unknown, path = ''): [string, string][] {
  if (typeof v === 'string') return [[path, v]]
  if (typeof v === 'function') return [[path, String(v(...Array.from({ length: v.length }, () => '1')))]]
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => texts(x, `${path}.${k}`))
  return []
}

test('pt-BR e en têm as mesmas chaves, sem valores vazios', () => {
  const erros: Problem[] = []
  compare(ptBR, en, 'dic', erros)
  assert.deepEqual(erros, [])
})

test('mapa de categorias dos dados não tem valores vazios', () => {
  const empties = Object.entries(categoriasEn).filter(([k, v]) => !k.trim() || !v.trim())
  assert.deepEqual(empties, [])
})

test('textos em inglês sem travessão nem emoji', () => {
  const bad = [...texts(en), ...Object.entries(categoriasEn)].filter(([, s]) => /[\u2013\u2014]|\p{Extended_Pictographic}/u.test(s))
  assert.deepEqual(bad, [])
})

// ------------------------------------------------ hard-coded text in screens

// attributes and properties that become on-screen text
const ATTRIBUTES = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label', 'rotulo', 'titulo', 'sub', 'nota', 'descricao', 'detalhe', 'dica', 'texto', 'rotuloX', 'rotuloY', 'nome'])
const PROPERTIES = new Set(['title', 'placeholder', 'label', 'rotulo', 'titulo', 'sub', 'nota', 'descricao', 'detalhe', 'dica', 'texto', 'nome'])
const CALLS = new Set(['alert', 'confirm', 'prompt', 'setErro', 'setAviso', 'Error'])
// proper names and technical terms that are the same in both languages
const ALLOWED = new Set([
  'Lastro', 'Ibovespa', 'Selic', 'Yahoo', 'Finance', 'Sharpe', 'Sortino', 'Calmar', 'Kupiec', 'Christoffersen', 'Carhart', 'Ctrl',
  'Equity', 'desk', 'Wealth', 'management', 'Advisor', 'BI', 'Investment', 'Intelligence', 'TradingView',
])
// hints of Portuguese in any text, even outside the positions above
const PORTUGUESE = /[áàâãéêíóôõúç]|\b(de|da|do|das|dos|em|para|com|sem|por|não|mais|menos|ou|um|uma)\b/i
// keys, CSS classes and other identifiers: code, not text
const IDENTIFIER = /^[a-z][a-z0-9_]*(-[a-z0-9_]+)*$/
const portuguese = (s: string) => PORTUGUESE.test(s) && !IDENTIFIER.test(s) && !allowed(s)

function allowed(s: string) {
  const words = s.match(/\p{L}+/gu) ?? []
  return words.every((p) => p.length === 1 || ALLOWED.has(p) || p === p.toUpperCase())
}

type TreeNode = { type: string; start: number; end: number; [k: string]: unknown }

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return e.name === 'i18n' ? [] : files(p)
    return /\.tsx$/.test(e.name) ? [p] : []
  })
}

function scan(file: string) {
  const codigo = readFileSync(file, 'utf8')
  const linhas = codigo.split(/\r?\n/)
  const lineStarts: number[] = [0]
  for (let i = 0; i < codigo.length; i++) if (codigo[i] === '\n') lineStarts.push(i + 1)
  const lineOf = (pos: number) => {
    let a = 0, b = lineStarts.length - 1
    while (a < b) {
      const m = (a + b + 1) >> 1
      if (lineStarts[m] <= pos) a = m
      else b = m - 1
    }
    return a
  }
  const ignored = (pos: number) => {
    const l = lineOf(pos)
    return /i18n-ignore/.test(linhas[l]) || (l > 0 && /^\s*\/\/.*i18n-ignore/.test(linhas[l - 1]))
  }
  const findings: string[] = []
  const seen = new Set<number>()
  const mark = (node: TreeNode, texto: string, reason: string) => {
    if (seen.has(node.start) || ignored(node.start)) return
    seen.add(node.start)
    findings.push(`${relative(SRC, file)}:${lineOf(node.start) + 1} ${reason}: ${JSON.stringify(texto.trim().slice(0, 80))}`)
  }

  /** literal texts that appear as the result of an expression */
  const leaves = (e: TreeNode | null | undefined): { no: TreeNode; texto: string }[] => {
    if (!e) return []
    if (e.type === 'Literal' && typeof e.value === 'string') return [{ no: e, texto: e.value }]
    if (e.type === 'TemplateLiteral') return (e.quasis as TreeNode[]).map((q) => ({ no: q, texto: (q.value as { cooked: string }).cooked ?? '' }))
    if (e.type === 'ConditionalExpression') return [...leaves(e.consequent as TreeNode), ...leaves(e.alternate as TreeNode)]
    if (e.type === 'LogicalExpression') return leaves(e.right as TreeNode)
    if (e.type === 'BinaryExpression' && e.operator === '+') return [...leaves(e.left as TreeNode), ...leaves(e.right as TreeNode)]
    if (e.type === 'JSXExpressionContainer') return leaves(e.expression as TreeNode)
    if (e.type === 'TSAsExpression' || e.type === 'ParenthesizedExpression') return leaves(e.expression as TreeNode)
    return []
  }
  const check = (e: TreeNode | null | undefined, reason: string) => {
    for (const f of leaves(e)) if (/\p{L}/u.test(f.texto) && !allowed(f.texto)) mark(f.no, f.texto, reason)
  }

  const attributeName = (n: TreeNode) => {
    const nm = n.name as TreeNode
    return nm.type === 'JSXIdentifier' ? (nm.name as string) : ''
  }
  const keyName = (k: TreeNode) => (k.type === 'Identifier' ? (k.name as string) : k.type === 'Literal' ? String(k.value) : '')

  // positions that are not screen text: imports, comparisons, object keys
  const outside = new Set<TreeNode>()

  const walk = (n: unknown, parent: TreeNode | null) => {
    if (Array.isArray(n)) return n.forEach((x) => walk(x, parent))
    if (!n || typeof n !== 'object' || typeof (n as TreeNode).type !== 'string') return
    const node = n as TreeNode
    switch (node.type) {
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
        if (node.source) outside.add(node.source as TreeNode)
        break
      case 'BinaryExpression':
        if (['===', '!==', '==', '!=', 'in'].includes(node.operator as string)) {
          outside.add(node.left as TreeNode)
          outside.add(node.right as TreeNode)
        }
        break
      case 'SwitchCase':
        if (node.test) outside.add(node.test as TreeNode)
        break
      case 'Property':
        outside.add(node.key as TreeNode)
        if (PROPERTIES.has(keyName(node.key as TreeNode))) check(node.value as TreeNode, `propriedade ${keyName(node.key as TreeNode)}`)
        break
      case 'MemberExpression':
        if (node.computed) outside.add(node.property as TreeNode)
        break
      case 'JSXText':
        if (/\p{L}/u.test(node.value as string) && !allowed(node.value as string)) mark(node, node.value as string, 'texto JSX')
        break
      case 'JSXAttribute':
        if (ATTRIBUTES.has(attributeName(node))) check(node.value as TreeNode, `atributo ${attributeName(node)}`)
        break
      case 'JSXExpressionContainer':
        if (parent && (parent.type === 'JSXElement' || parent.type === 'JSXFragment')) check(node.expression as TreeNode, 'texto JSX')
        break
      case 'CallExpression':
      case 'NewExpression': {
        const c = node.callee as TreeNode
        const name = c.type === 'Identifier' ? (c.name as string) : c.type === 'MemberExpression' ? keyName(c.property as TreeNode) : ''
        if (CALLS.has(name)) (node.arguments as TreeNode[]).forEach((a) => check(a, `${name}()`))
        break
      }
      case 'Literal':
        if (typeof node.value === 'string' && !outside.has(node) && portuguese(node.value)) mark(node, node.value, 'texto em português')
        break
      case 'TemplateElement': {
        const s = (node.value as { cooked: string }).cooked ?? ''
        if (portuguese(s)) mark(node, s, 'texto em português')
        break
      }
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'type' && v && typeof v === 'object') walk(v, node)
  }

  walk(parseAst(codigo, { lang: 'tsx' }), null)
  return findings
}

test('telas sem texto fixo fora do dicionário', () => {
  const list = files(SRC)
  assert.ok(list.length > 10, 'nenhum .tsx encontrado')
  const findings = list.flatMap(scan)
  assert.deepEqual(findings, [], `\n${findings.join('\n')}`)
})
