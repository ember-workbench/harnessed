// The pages of the site (docs/site) highlight their code blocks with Prism. Prism colours a block
// only when the page loads the grammar of the block's `language-*` class. This test finds a block
// with no language, and a language whose grammar the page does not load.
// Run with `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const site = new URL('../docs/site/', import.meta.url).pathname
// The hand-written pages. pages.yml adds the generated folders.
const PAGES = ['index.html']
// Prism's core has these grammars. A component script adds each other one.
const CORE = ['markup', 'html', 'css', 'clike', 'javascript', 'plaintext', 'text']

for (const page of PAGES) {
  test(`${page} loads a Prism grammar for the language of each code block`, () => {
    const html = readFileSync(join(site, page), 'utf8')
    const loaded = new Set([
      ...CORE,
      ...[...html.matchAll(/prism-([\w-]+)\.min\.js/g)].map(m => m[1]),
    ])
    // Prism's typescript grammar also answers to `ts`.
    if (loaded.has('typescript')) loaded.add('ts')
    const blocks = [...html.matchAll(/<pre\b[^>]*>\s*<code\b([^>]*)>/g)]
    assert.ok(blocks.length > 0)
    const problems = blocks.flatMap(([, attrs]) => {
      const lang = attrs.match(/class="language-([\w-]+)"/)?.[1]
      if (!lang) return [`a code block names no language: <code${attrs}>`]
      return loaded.has(lang) ? [] : [`no Prism grammar loads for language-${lang}`]
    })
    assert.deepEqual(problems, [])
  })
}
