// The guide highlights the code of its pages with Shiki (docs-app/app/highlight.ts). A fence
// that names no language, or a language that Shiki does not load, shows no colour on the site.
// This test finds those fences: run with `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const app = new URL('../docs-app/app/', import.meta.url).pathname
const loaded = new Set(
  [...readFileSync(join(app, 'highlight.ts'), 'utf8').matchAll(/shiki\/langs\/([\w-]+)\.mjs/g)].map(
    match => match[1],
  ),
)
// The other names that Shiki gives a language. Shiki shows `text` with no colour, by design.
const ALIASES = {
  gjs: 'glimmer-js',
  gts: 'glimmer-ts',
  hbs: 'handlebars',
  js: 'javascript',
  py: 'python',
  rb: 'ruby',
  sh: 'bash',
  shell: 'bash',
  shellscript: 'bash',
  ts: 'typescript',
  yml: 'yaml',
  zsh: 'bash',
}
const PLAIN = new Set(['text', 'txt', 'plaintext'])

/** The problems of one Markdown page: each fence that names no language, or one not loaded. */
export function fenceProblems(markdown, name = 'page.md') {
  const problems = []
  let open
  for (const [index, line] of markdown.split('\n').entries()) {
    const fence = line.match(/^\s*(`{3,}|~{3,})\s*([^\s`]*)/)
    if (!fence) continue
    if (open) {
      if (fence[1].startsWith(open) && !fence[2]) open = undefined
      continue
    }
    open = fence[1]
    const lang = ALIASES[fence[2]] ?? fence[2]
    if (!lang) problems.push(`${name}:${index + 1}: the fence names no language`)
    else if (!PLAIN.has(lang) && !loaded.has(lang))
      problems.push(`${name}:${index + 1}: highlight.ts does not load ${lang}`)
  }
  return problems
}

test('the check finds a fence with no language and a language that is not loaded', () => {
  assert.equal(fenceProblems('```\nx\n```').length, 1)
  assert.equal(fenceProblems('```cobol\nx\n```').length, 1)
  assert.deepEqual(fenceProblems('```text\nx\n```\n\n```ts\nconst a = 1\n```'), [])
})

test('each code fence of the guide names a language that Shiki loads', () => {
  const pages = readdirSync(app, { recursive: true }).filter(file => file.endsWith('.md'))
  assert.ok(pages.length > 0)
  const problems = pages.flatMap(page =>
    fenceProblems(readFileSync(join(app, page), 'utf8'), `docs-app/app/${page}`),
  )
  assert.deepEqual(problems, [])
})
