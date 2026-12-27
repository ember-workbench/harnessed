import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import { configure, role } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { PaletteHarness, ScribeHarness } from '@scribe-ts/test-support'

/** Kolay loads the prose of a page after the route. */
const PAGE_TIMEOUT = 15000

module('Acceptance | guide palette', function (hooks) {
  setupApplicationTest(hooks)
  // The Scribe harnesses find `data-test-scribe-palette`. The other guide tests use `data-testid`.
  hooks.beforeEach(() => configure({ testIdAttribute: 'data-test-*' }))
  hooks.afterEach(() => configure({ testIdAttribute: 'data-testid' }))

  test('Mod+K opens the palette, and a hit opens its page', async function () {
    await visit('/')
    const palette = new PaletteHarness(ember())
    await palette.should.be.absent()

    await ScribeHarness.at(ember(), role('main')).self.press('ControlOrMeta+k')
    await palette.type('migrating from createApiStubs')
    await palette.labels.should.include('Migrating from createApiStubs')

    await palette.choose('Migrating from createApiStubs')
    await palette.should.be.absent()
    const title = ScribeHarness.at(ember(), role('heading', { level: 1 }))
    await title.self.waitFor('visible', { timeout: PAGE_TIMEOUT })
    await title.text.should.equal('Migrating from createApiStubs')
  })

  test('the search of the header opens the palette on a section of a page', async function () {
    await visit('/')
    await ScribeHarness.at(ember(), role('link', { name: /^Search this site/ })).self.click()
    const palette = new PaletteHarness(ember())
    await palette.type('reading the chain')
    await palette.labels.should.include('Should assertions › Reading the chain')
  })
})
