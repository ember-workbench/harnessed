// The landing page links back to the Ember Workbench page, which lists all of Joe's Ember tools.
// Run with `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const html = readFileSync(new URL('../docs/site/index.html', import.meta.url), 'utf8')
const footer = html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? ''

describe('docs/site Ember Workbench badge', () => {
  it('links the footer to the Workbench page with an absolute URL', () => {
    assert.match(
      footer,
      /<a href="https:\/\/ember-workbench\.dev\/"[\s\S]*?Part of Ember Workbench<\/a/,
    )
  })

  it('shows the Workbench logo as decoration only', () => {
    assert.match(footer, /<img\s+src="https:\/\/ember-workbench\.dev\/images\/logo\.svg"\s+alt=""/)
  })
})
