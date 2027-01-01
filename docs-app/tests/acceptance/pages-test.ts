import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { getRootElement, visit } from '@ember/test-helpers'
import userEvent from '@testing-library/user-event'
import { dom } from '@harnessed-ts/dom'
import { GuidePageHarness } from '../harness/guide-page.harness.ts'

/** Every guide page, as `<folder>/<page>.md`; each must render without an error. */
const PAGES = [
  'getting-started/introduction.md',
  'getting-started/support-matrix.md',
  'getting-started/see-it-run.md',
  'getting-started/installation.md',
  'getting-started/copy.md',
  'writing-harnesses/selectors.md',
  'writing-harnesses/queries.md',
  'writing-harnesses/component-harnesses.md',
  'writing-harnesses/page-harnesses.md',
  'writing-harnesses/matchers.md',
  'writing-harnesses/should-assertions.md',
  'writing-harnesses/configuration.md',
  'writing-harnesses/cross-driver-guarantees.md',
  'mocking/mocking-apis.md',
  'mocking/create-api-stubs.md',
  'runners/testing-library.md',
  'runners/node-test.md',
  'runners/bun.md',
  'runners/playwright.md',
  'runners/cypress.md',
  'runners/webdriverio.md',
  'runners/vitest-browser.md',
  'runners/puppeteer.md',
  'runners/testcafe.md',
  'runners/nightwatch.md',
  'frameworks/react.md',
  'frameworks/ember.md',
  'frameworks/vue.md',
  'frameworks/solid.md',
  'frameworks/svelte.md',
  'frameworks/angular.md',
  'storybook-and-bdd/storybook.md',
  'storybook-and-bdd/gherkin.md',
  'tooling/eslint-plugin.md',
  'tooling/packages.md',
  'tooling/adding-a-driver.md',
  'tooling/requirements.md',
]

module('Acceptance | guide pages', function (hooks) {
  setupApplicationTest(hooks)

  function guidePage(): GuidePageHarness {
    return new GuidePageHarness(
      dom({ user: userEvent.setup(), container: getRootElement() as HTMLElement }),
    )
  }

  for (const page of PAGES) {
    test(`${page} renders`, async function (assert) {
      await visit(`/${page}`)
      const guide = guidePage()
      await guide.loaded()
      await guide.errorText.should.be.null()
      await guide.hasTitle.should.be.true()
      // Every code block's language has a grammar loaded in app/highlight.ts. Only Shiki's CSS
      // class marks a highlighted block, and no role or label shows a class.
      // eslint-disable-next-line harnessed/no-raw-locator-in-test -- a harness has no query for a class
      const plain = [...document.querySelectorAll('.guide-prose pre:not(.shiki) code')]
      assert.deepEqual(
        plain.map(code => code.className),
        [],
        'code blocks Shiki left unhighlighted',
      )
    })
  }

  test('a section link lands on a heading that links to itself', async function () {
    await visit('/getting-started/installation.md#required-setup')
    const guide = guidePage()
    await guide.loaded()
    await guide.sectionLink('Required setup').should.equal('#required-setup')
  })
})
