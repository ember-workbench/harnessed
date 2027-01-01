import { RuleTester } from 'eslint'
import emberParser from 'ember-eslint-parser'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'
import noComponentHarnessInTest from '../src/rules/no-component-harness-in-test'
import noPageOrScreenInHarness from '../src/rules/no-page-or-screen-in-harness'
import noRawLocatorInTest from '../src/rules/no-raw-locator-in-test'
import noRawIntercept from '../src/rules/no-raw-intercept'
import awaitMockInstall from '../src/rules/await-mock-install'
import awaitShould from '../src/rules/await-should'
import noReachThroughCast from '../src/rules/no-reach-through-cast'
import requireHost from '../src/rules/require-host'
import requireWaitForReady from '../src/rules/require-wait-for-ready'
import { classifyConstructed, inAnyDir, matchesAnyGlob } from '../src/shared'

// RuleTester drives the rules through ESLint itself, so a rule that crashes on a
// shape it did not expect fails here rather than in a consumer's build.
RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  },
})

describe('no-page-or-screen-in-harness', () => {
  tester.run('no-page-or-screen-in-harness', noPageOrScreenInHarness, {
    valid: [
      {
        name: 'this.page inside waitForReady is the one sanctioned use',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R { async waitForReady() { await this.page.waitForSelector('[data-testid="stage"]') } }`,
      },
      {
        name: "a file outside a harness directory is not this rule's business",
        filename: '/repo/src/app.ts',
        code: `const x = screen.getByRole('button')`,
      },
      {
        name: 'a runner query inside waitForReady is the one sanctioned use',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R { async waitForReady() { await browser.$('[data-testid="stage"]').waitForExist() } }`,
      },
      {
        name: 'elementBy is the supported escape hatch',
        filename: '/repo/harness/components/Grid.harness.ts',
        code: `class H { cell(i) { return this.elementBy({ type: 'testId', testId: 'c' + i }) } }`,
      },
      {
        name: 'a bare page query inside waitForReady is the one sanctioned use',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R { async waitForReady() { await page.waitForSelector('.stage') } }`,
      },
      {
        name: 'a page method that is not a query',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R { async open() { await page.goto('/checkout') } }`,
      },
    ],
    invalid: [
      {
        name: "Vitest browser mode's page inside a harness",
        filename: '/repo/harness/components/Form.harness.ts',
        code: `import { page } from 'vitest/browser'\nclass H { title() { return page.getByRole('heading') } }`,
        errors: [{ messageId: 'noPage', data: { name: 'page.getByRole' } }],
      },
      {
        name: "jest-puppeteer's global page inside a harness",
        filename: '/repo/harness/components/Form.harness.ts',
        code: `class H { async title() { await page.$('h1'); return page.$$eval('li', n => n.length) } }`,
        errors: [
          { messageId: 'noPage', data: { name: 'page.$' } },
          { messageId: 'noPage', data: { name: 'page.$$eval' } },
        ],
      },
      {
        name: 'an aliased WebdriverIO import is reported as written',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `import { $ as w$ } from '@wdio/globals'\nclass H { title() { return w$('h1') } }`,
        errors: [{ messageId: 'noPage', data: { name: 'w$' } }],
      },
      {
        name: 'this.page in an ordinary method',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R { async price() { return this.page.textContent('.price') } }`,
        errors: [{ messageId: 'noPage' }],
      },
      {
        name: 'the testing-library screen global',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `class H { async title() { return screen.getByRole('heading').textContent } }`,
        errors: [{ messageId: 'noPage' }],
      },
      {
        name: 'Cypress commands inside a harness',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `class H { title() { return cy.get('h1') } }`,
        errors: [{ messageId: 'noPage', data: { name: 'cy.get' } }],
      },
      {
        name: 'Ember test-helpers queries inside a harness',
        filename: '/repo/tests/harness/form.harness.ts',
        code: `import { find } from '@ember/test-helpers'\nclass H { title() { return find('h1') } }`,
        errors: [{ messageId: 'noPage' }],
      },
      {
        name: 'WebdriverIO and TestCafe queries inside a harness',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `import { Selector } from 'testcafe'\nclass H { a() { return browser.$('h1') } b() { return Selector('h1') } }`,
        errors: [{ messageId: 'noPage' }, { messageId: 'noPage' }],
      },
    ],
  })
})

describe('require-host', () => {
  tester.run('require-host', requireHost, {
    valid: [
      {
        name: 'decorated concrete harness',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `@Harness({ host: testId('form') }) class FormHarness extends ComponentHarness {}`,
      },
      {
        name: 'a decorator through a namespace import',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `@core.Harness({ host: core.testId('form') }) class FormHarness extends core.ComponentHarness {}`,
      },
      {
        name: 'an abstract base may leave the host to its subclasses',
        filename: '/repo/harness/components/Base.harness.ts',
        code: `abstract class BaseHarness extends ComponentHarness { async heading() { return '' } }`,
      },
      {
        name: 'a class that is not a harness',
        filename: '/repo/harness/util.ts',
        code: `class Helper extends Object {}`,
      },
      {
        name: 'an API harness answers requests and has no host',
        filename: '/repo/harness/apis/users.api.ts',
        code: `@Api({ base: '/api/users' }) class UsersApi extends ApiHarness {}`,
      },
      {
        name: 'an abstract page base may leave the host to its subclasses',
        filename: '/repo/harness/pages/app.page.ts',
        code: `abstract class AppPage extends PageHarness { async heading() { return '' } }`,
      },
      {
        name: 'a decorated concrete page',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `@Harness({ host: testId('page-checkout') }) class CheckoutPage extends PageHarness {}`,
      },
    ],
    invalid: [
      {
        name: 'a concrete page with no decorator',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class CheckoutPage extends PageHarness {}`,
        errors: [{ messageId: 'missing' }],
      },
      {
        name: 'a subclass of a page base (name ending in Page) with no decorator',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class CheckoutPage extends AppPage {}`,
        errors: [{ messageId: 'missing' }],
      },
      {
        name: 'concrete harness with no decorator',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `class FormHarness extends ComponentHarness {}`,
        errors: [{ messageId: 'missing' }],
      },
      {
        name: 'another decorator, or @Harness without its host, gives no host',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `@Other() class AHarness extends ComponentHarness {} @Harness class BHarness extends ComponentHarness {}`,
        errors: [{ messageId: 'missing' }, { messageId: 'missing' }],
      },
      {
        name: 'a mixin-style base is still a harness',
        filename: '/repo/harness/components/Form.harness.ts',
        code: `class FormHarness extends ComponentHarness(Base) {}`,
        errors: [{ messageId: 'missing' }],
      },
    ],
  })
})

describe('require-wait-for-ready', () => {
  tester.run('require-wait-for-ready', requireWaitForReady, {
    valid: [
      {
        name: 'a non-empty implementation',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R extends RouteHarness { async waitForReady() { await this.page.waitForSelector('x') } }`,
      },
      {
        name: 'a generic RouteHarness base is still recognised',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R extends RouteHarness<{ token: string }> { async waitForReady() { await this.page.waitForSelector('x') } }`,
      },
      {
        name: 'a page with a non-empty implementation',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class P extends PageHarness { async waitForReady() { await this.self.waitFor('visible') } }`,
      },
      {
        name: 'a generic PageHarness base is recognised',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class P extends PageHarness<{ token: string }> { async waitForReady() { await this.self.waitFor('visible') } }`,
      },
      {
        name: 'an abstract page base may leave waitForReady to its subclasses',
        filename: '/repo/harness/pages/app.page.ts',
        code: `abstract class AppPage extends PageHarness { }`,
      },
    ],
    invalid: [
      {
        name: 'an abstract page base with an empty waitForReady removes the wait from every subclass',
        filename: '/repo/harness/pages/app.page.ts',
        code: `abstract class AppPage extends PageHarness { async waitForReady() {} }`,
        errors: [{ messageId: 'empty' }],
      },
      {
        name: 'a page missing waitForReady entirely',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class P extends PageHarness { }`,
        errors: [{ messageId: 'missing' }],
      },
      {
        name: 'a page without a path still needs the wait',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class P extends PageHarness { async waitForReady() {} }`,
        errors: [{ messageId: 'empty' }],
      },
      {
        name: 'a namespaced page base is still a page',
        filename: '/repo/harness/pages/checkout.page.ts',
        code: `class P extends ns.PageHarness { }`,
        errors: [{ messageId: 'missing' }],
      },
      {
        name: 'missing entirely',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R extends RouteHarness { get path() { return '/' } }`,
        errors: [{ messageId: 'missing' }],
      },
      {
        name: 'present but empty, which removes the wait',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R extends RouteHarness { async waitForReady() {} }`,
        errors: [{ messageId: 'empty' }],
      },
      {
        // The two rules used to recognise different subsets of superclass
        // syntax, so a namespaced base was policed by one and skipped by the
        // other. One predicate now backs both.
        name: 'a namespaced base is still a route',
        filename: '/repo/harness/routes/checkout.route.ts',
        code: `class R extends ns.RouteHarness { get path() { return '/' } }`,
        errors: [{ messageId: 'missing' }],
      },
    ],
  })
})

describe('no-reach-through-cast', () => {
  tester.run('no-reach-through-cast', noReachThroughCast, {
    valid: [
      { name: 'an ordinary cast narrows a type', code: `const p = value as HTMLElement` },
      { name: 'a single cast to unknown', code: `const p = value as unknown` },
      {
        name: 'bridging to a real named type is not breaking encapsulation',
        code: `const n = node as unknown as Rule.Node`,
      },
      {
        name: 'a named type that is then read from is still fine',
        code: `const p = (node as unknown as Rule.Node).parent`,
      },
      {
        name: 'an invented shape that is never read from',
        code: `const p = harness as unknown as { page: Page }`,
      },
    ],
    invalid: [
      {
        name: 'the double cast used to reach protected members',
        code: `const p = (harness as unknown as { page: Page }).page`,
        errors: [{ messageId: 'noCast' }],
      },
    ],
  })
})

describe('no-raw-locator-in-test', () => {
  tester.run('no-raw-locator-in-test', noRawLocatorInTest, {
    valid: [
      {
        name: 'a harness method',
        filename: '/repo/tests/checkout.test.ts',
        code: `const price = await quote.estimate.price()`,
      },
      {
        name: 'raw locators outside a test directory',
        filename: '/repo/src/app.ts',
        code: `page.getByRole('button')`,
      },
      {
        name: 'a same-named method on something that is not page or screen',
        filename: '/repo/tests/checkout.test.ts',
        code: `myThing.locator('x')`,
      },
      {
        name: 'Storybook: a play function that drives its harness',
        filename: '/repo/src/components/LoginForm.stories.tsx',
        code: `export const Filled = { play: async ({ harness }) => { await harness.fillIn({ email: 'a' }) } }`,
      },
      {
        name: 'Storybook: canvas is only a query subject inside a stories file',
        filename: '/repo/src/components/chart.ts',
        code: `canvas.getByRole('img')`,
      },
      {
        name: 'Storybook: a same-named within from somewhere else',
        filename: '/repo/src/components/LoginForm.stories.tsx',
        code: `import { within } from './geometry'\nwithin(box, point)`,
      },
      {
        name: 'Cypress: cy.harness is the supported way in',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: `cy.harness(CheckoutPage, page => page.pay())`,
      },
      {
        name: 'Ember: a test-helpers action handed an element is a harness concern, not a raw query',
        filename: '/repo/tests/acceptance/checkout-test.ts',
        code: `import { click } from '@ember/test-helpers'\nawait click(element)`,
      },
      {
        name: 'Ember: a same-named function from somewhere else',
        filename: '/repo/tests/acceptance/checkout-test.ts',
        code: `import { find } from 'lodash'\nfind(items, 'x')`,
      },
      {
        name: 'jQuery $ is not WebdriverIO',
        filename: '/repo/tests/legacy.test.ts',
        code: `import $ from 'jquery'\n$('.price')`,
      },
      {
        name: 'Nightwatch: a selector command handed an element is not a raw query',
        filename: '/repo/nightwatch/checkout.ts',
        code: `await browser.click(element); await browser.url('/')`,
      },
      {
        name: 'a find on something @vue/test-utils did not mount',
        filename: '/repo/tests/Cart.test.ts',
        code: `import { mount } from '@vue/test-utils'\nconst items = new Map(); items.get('x'); mount(Cart)`,
      },
      {
        name: 'Angular: a By from somewhere else',
        filename: '/repo/tests/app.component.spec.ts',
        code: `import { By } from './by'\nBy.css('x')`,
      },
      {
        name: 'TestCafe: Selector from somewhere else',
        filename: '/repo/tests/x.test.ts',
        code: `import { Selector } from './selectors'\nSelector('x')`,
      },
      {
        name: "a harness under tests/harness/ is the harness rule's business, and its waitForReady may wait",
        filename: '/repo/tests/harness/x.page.ts',
        code: `import { waitFor } from '@ember/test-helpers'\nclass X { async waitForReady() { await waitFor('[data-test-checkout]') } }`,
      },
      {
        name: 'Cypress: cy.get on an alias reads the alias, not the DOM',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: `cy.get('@order').its('total')`,
      },
      {
        name: 'Cypress: support files are plumbing, not tests',
        filename: '/repo/cypress/support/commands.ts',
        code: `Cypress.Commands.add('pay', () => cy.get('[data-testid="pay"]').click())`,
      },
      {
        name: 'a local $ is not WebdriverIO, even beside a browser',
        filename: '/repo/test/scrape.test.ts',
        code: `import puppeteer from 'puppeteer'\nimport cheerio from 'cheerio'\nconst browser = await puppeteer.launch()\nconst $ = cheerio.load(html)\n$('.price'); await browser.close()`,
      },
      {
        name: 'a CommonJS jQuery $ is not WebdriverIO',
        filename: '/repo/test/legacy.test.ts',
        code: `const $ = require('jquery')\nawait browser.url('/'); $('.price')`,
      },
      {
        name: 'a $ destructured from a CommonJS require of anything but WebdriverIO is left alone',
        filename: '/repo/test/legacy.test.ts',
        code: `const { $ } = require('./dom')\n$('.price')`,
      },
      {
        name: 'Cypress: cy.get on an alias built in a template literal reads the alias',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: "cy.get(`@${alias}`).its('total')",
      },
      {
        name: "jQuery's $ inside jest-puppeteer's page.evaluate is not WebdriverIO",
        filename: '/repo/tests/checkout.test.ts',
        code: `const tab = await browser.newPage(); await page.goto('/'); await page.evaluate(() => $('.price').text())`,
      },
      {
        name: 'a comment mentioning browser.url does not make the file WebdriverIO',
        filename: '/repo/tests/checkout.test.ts',
        code: `// open it with browser.url first\n$('.price')`,
      },
      {
        name: 'Puppeteer: page methods that are not queries',
        filename: '/repo/tests/checkout.test.ts',
        code: `await page.goto('/'); await page.click('#pay'); await page.evaluate(() => 1)`,
      },
      {
        name: 'Vitest browser mode: page methods that are not queries',
        filename: '/repo/tests/form.browser.test.tsx',
        code: `import { page } from 'vitest/browser'\nawait page.viewport(400, 800); await page.screenshot()`,
      },
      {
        name: 'a test that constructs an env and a page, then calls only its methods',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `const checkout = new CheckoutPage(pw(page)); await checkout.goto(); await checkout.placeOrder()`,
      },
      {
        name: 'runner calls that are not queries',
        filename: '/repo/e2e/checkout.cy.ts',
        code: `cy.visit('/checkout'); cy.wrap(checkout); browser.url('/x'); await t.wait(10)`,
      },
      {
        name: 'a same-named member on something that is not the runner global',
        filename: '/repo/tests/checkout.test.ts',
        code: `myThing.$('x'); world.screen.size; repo.get('x'); selector('x')`,
      },
      {
        // Only Testing Library's screen is the runner's helper. A test that
        // calls its page "screen" is doing exactly what this rule asks.
        name: 'a local binding named screen, within, or fireEvent',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `const screen = new CheckoutPage(env); await screen.placeOrder()
        const within = n => n; const fireEvent = { click() {} }; within(1); fireEvent.click()`,
      },
      {
        name: 'a screen imported from somewhere other than Testing Library',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `import { screen } from '../harness/screens'\nawait screen.placeOrder()`,
      },
      {
        // Subjects are looked up by identifier, so an Object.prototype key must
        // not resolve to something that looks like a subject.
        name: 'an identifier named like an Object.prototype member',
        filename: '/repo/tests/checkout.test.ts',
        code: `toString.call(x); constructor.name; world.hasOwnProperty.get`,
      },
      {
        name: 'a member of document that is no query',
        filename: '/repo/tests/report.test.ts',
        code: `document.title; document.addEventListener('x', f)`,
      },
      {
        name: 'another export of testcafe or WebdriverIO',
        filename: '/repo/tests/x.test.ts',
        code: `import { ClientFunction } from 'testcafe'\nimport { expect as e } from '@wdio/globals'\nClientFunction('x'); e('x')`,
      },
      {
        name: 'the other names of a CommonJS require of WebdriverIO',
        filename: '/repo/test/legacy.test.js',
        code: `const { $: one, browser: b, ['$$']: c, d: { e }, ...rest } = require('@wdio/globals')\nb('x'); c('x'); e('x'); rest('x')`,
      },
      {
        name: 'a $ from a require that is not destructured, or not a string',
        filename: '/repo/test/legacy.test.js',
        code: `const $ = require('@wdio/globals'); const { $$ } = require(name); const { a } = load('webdriverio')\n$('x'); $$('x'); a('x')`,
      },
      {
        // Resolved through scope, like every other bare name: only the global
        // document is the DOM.
        name: 'a local binding named document is not the DOM',
        filename: '/repo/tests/report.test.ts',
        code: `const document = parse(html); document.querySelector('.price')`,
      },
    ],
    invalid: [
      {
        name: 'an import after other statements',
        filename: '/repo/tests/acceptance/checkout-test.ts',
        code: `const id = 1\nimport { find } from '@ember/test-helpers'\nfind('h1')`,
        errors: [{ messageId: 'raw', data: { call: 'find' } }],
      },
      {
        name: 'the $ and document that the lint config declares',
        filename: '/repo/test/checkout.test.js',
        languageOptions: { globals: { $: 'readonly', browser: 'readonly', document: 'readonly' } },
        code: `await browser.url('/'); await $('.price').click(); document.querySelector('a')`,
        errors: [
          { messageId: 'raw', data: { call: '$' } },
          { messageId: 'raw', data: { call: 'document.querySelector' } },
        ],
      },
      ...[
        ['cy', 'get', `cy.get('[data-testid=pay]').click()`],
        ['cy', 'contains', `cy.contains('Pay').click()`],
        ['cy', 'findByRole', `cy.findByRole('button')`],
        ['cy', 'xpath', `cy.xpath('//button')`],
        ['browser', '$', `await browser.$('#pay').click()`],
        ['browser', '$$', `const rows = await browser.$$('.row')`],
        ['page', '$', `await page.$('#pay')`],
        ['page', '$$', `await page.$$('.row')`],
        ['page', 'getByTestId', `await page.getByTestId('pay').click()`],
        ['screen', 'debug', `screen.debug()`],
        ['screen', 'queryAllByRole', `screen.queryAllByRole('row')`],
        ['document', 'querySelector', `document.querySelector('.price')`],
        ['document', 'getElementById', `document.getElementById('price')`],
      ].map(([subject, method, code]) => ({
        name: `${subject}.${method} in a test`,
        filename: '/repo/e2e/checkout.spec.ts',
        code: code!,
        errors: [{ messageId: 'raw', data: { call: `${subject}.${method}` } }],
      })),
      {
        name: "Storybook: the play context's canvas queries",
        filename: '/repo/src/components/LoginForm.stories.tsx',
        code: `export const Filled = { play: async ({ canvas }) => { await canvas.getByRole('button') } }`,
        errors: [{ messageId: 'raw', data: { call: 'canvas.getByRole' } }],
      },
      {
        name: 'Storybook: within(canvasElement) from storybook/test',
        filename: '/repo/src/components/LoginForm.stories.tsx',
        code: `import { within } from 'storybook/test'\nconst canvas = within(canvasElement)`,
        errors: [{ messageId: 'raw', data: { call: 'within' } }],
      },
      {
        name: 'Storybook: fireEvent from the pre-9 @storybook/test',
        filename: '/repo/src/components/LoginForm.stories.ts',
        code: `import { fireEvent } from '@storybook/test'\nfireEvent.click(button)`,
        errors: [{ messageId: 'raw', data: { call: 'fireEvent.click' } }],
      },
      {
        name: "Storybook: the canvas element's own DOM queries",
        filename: '/repo/src/components/LoginForm.stories.tsx',
        code: `export const Filled = { play: async ({ canvasElement }) => { canvasElement.querySelector('input') } }`,
        errors: [{ messageId: 'raw', data: { call: 'canvasElement.querySelector' } }],
      },
      {
        name: "Testing Library's screen, imported",
        filename: '/repo/tests/Form.test.tsx',
        code: `import { screen } from '@testing-library/react'\nscreen.debug()`,
        errors: [{ messageId: 'raw', data: { call: 'screen.debug' } }],
      },
      {
        name: 'Testing Library within and fireEvent, global or imported',
        filename: '/repo/tests/Form.test.tsx',
        code: `import { fireEvent } from '@testing-library/dom'
        within(row).getByText('x'); fireEvent.click(button)`,
        errors: [
          { messageId: 'raw', data: { call: 'within' } },
          { messageId: 'raw', data: { call: 'fireEvent.click' } },
        ],
      },
      {
        name: 'Cypress: cy.get',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: `cy.get('[data-testid="pay"]').click()`,
        errors: [{ messageId: 'raw', data: { call: 'cy.get' } }],
      },
      {
        name: 'Cypress: a component spec under the cypress/ default directory',
        filename: '/repo/cypress/component/Form.cy.tsx',
        code: `cy.get('form')`,
        errors: [{ messageId: 'raw', data: { call: 'cy.get' } }],
      },
      {
        name: 'Cypress: cy.findAllByRole',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: `cy.findAllByRole('row')`,
        errors: [{ messageId: 'raw', data: { call: 'cy.findAllByRole' } }],
      },
      {
        name: 'Testing Library: the All, query and display-value variants',
        filename: '/repo/tests/components/Form.test.tsx',
        code: `screen.getAllByRole('row'); screen.queryAllByText('x'); screen.findAllByTestId('y'); screen.queryByLabelText('Email'); screen.getByDisplayValue('a')`,
        errors: [
          { messageId: 'raw', data: { call: 'screen.getAllByRole' } },
          { messageId: 'raw', data: { call: 'screen.queryAllByText' } },
          { messageId: 'raw', data: { call: 'screen.findAllByTestId' } },
          { messageId: 'raw', data: { call: 'screen.queryByLabelText' } },
          { messageId: 'raw', data: { call: 'screen.getByDisplayValue' } },
        ],
      },
      {
        name: 'Playwright: page.getByAltText and page.getByTitle',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `page.getByAltText('logo'); page.getByTitle('Close')`,
        errors: [
          { messageId: 'raw', data: { call: 'page.getByAltText' } },
          { messageId: 'raw', data: { call: 'page.getByTitle' } },
        ],
      },
      {
        name: 'Ember: messages name the call as written',
        filename: '/repo/tests/acceptance/checkout-test.ts',
        code: `import { find, click as tap } from '@ember/test-helpers'\nfind('.price'); tap('.pay')`,
        errors: [
          { messageId: 'raw', data: { call: 'find' } },
          { messageId: 'raw', data: { call: 'tap' } },
        ],
      },
      {
        name: 'Ember: this.element.querySelectorAll',
        filename: '/repo/tests/integration/form-test.gts',
        code: `this.element.querySelectorAll('li')`,
        errors: [{ messageId: 'raw', data: { call: 'this.element.querySelectorAll' } }],
      },
      {
        name: 'qunit-dom: the message names assert.dom',
        filename: '/repo/tests/integration/form-test.gts',
        code: `assert.dom('.price').exists()`,
        errors: [{ messageId: 'raw', data: { call: 'assert.dom' } }],
      },
      {
        name: 'WebdriverIO: $$ from the testrunner globals, reported as written',
        filename: '/repo/test/specs/checkout.e2e.ts',
        code: `await browser.url('/'); await $$('li')`,
        errors: [{ messageId: 'raw', data: { call: '$$' } }],
      },
      {
        name: 'WebdriverIO: $ and $$ destructured from a CommonJS require, under any name',
        filename: '/repo/test/specs/checkout.e2e.ts',
        code: `const { $, $$: all } = require('@wdio/globals')\n$('#pay'); all('li')`,
        errors: [
          { messageId: 'raw', data: { call: '$' } },
          { messageId: 'raw', data: { call: 'all' } },
        ],
      },
      {
        name: "WebdriverIO: $ destructured from require('webdriverio')",
        filename: '/repo/test/specs/checkout.e2e.ts',
        code: `const { $ } = require('webdriverio')\n$('#pay')`,
        errors: [{ messageId: 'raw', data: { call: '$' } }],
      },
      {
        name: 'Cypress: cy.get on a template literal that is not an alias',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: 'cy.get(`[data-row=${id}]`)',
        errors: [{ messageId: 'raw', data: { call: 'cy.get' } }],
      },
      {
        name: 'a query chained over several lines is named on one line',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `page\n  .getByRole('button')\n  .click()`,
        errors: [{ messageId: 'raw', data: { call: 'page.getByRole' } }],
      },
      {
        name: 'WebdriverIO: an aliased import',
        filename: '/repo/test/specs/checkout.e2e.ts',
        code: `import { $ as w$ } from 'webdriverio'\nw$('#pay')`,
        errors: [{ messageId: 'raw', data: { call: 'w$' } }],
      },
      {
        name: 'Cypress: cy.contains and cy.findByRole',
        filename: '/repo/cypress/e2e/checkout.cy.ts',
        code: `cy.contains('Pay'); cy.findByRole('button')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'Ember: find and findAll from @ember/test-helpers',
        filename: '/repo/tests/acceptance/checkout-test.ts',
        code: `import { find, findAll } from '@ember/test-helpers'\nfind('.price'); findAll('li')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'Ember: a test-helpers action handed a selector string',
        filename: '/repo/tests/acceptance/checkout-test.ts',
        code: `import { click as tap, fillIn } from '@ember/test-helpers'\nawait tap('.pay'); await fillIn('#email', 'a')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'Ember: this.element.querySelector and assert.dom on a selector',
        filename: '/repo/tests/integration/form-test.gts',
        code: `this.element.querySelector('.x'); assert.dom('.price').hasText('$1')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'WebdriverIO: $ and $$ from @wdio/globals, and browser.$',
        filename: '/repo/test/specs/checkout.e2e.ts',
        code: `import { $, $$, browser } from '@wdio/globals'\n$('#pay'); $$('li'); browser.$('x')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'WebdriverIO: the testrunner globals, with no import',
        filename: '/repo/test/specs/checkout.e2e.ts',
        code: `await browser.url('/'); await $('#pay').click()`,
        errors: [{ messageId: 'raw' }],
      },
      {
        name: 'Puppeteer: page.$, page.$$eval and page.waitForSelector',
        filename: '/repo/tests/checkout.test.ts',
        code: `await page.$('#pay'); await page.$$eval('li', n => n.length); await page.waitForSelector('.x')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'TestCafe: Selector from testcafe',
        filename: '/repo/tests/checkout.test.ts',
        code: `import { Selector } from 'testcafe'\nawait t.click(Selector('#pay'))`,
        errors: [{ messageId: 'raw', data: { call: 'Selector' } }],
      },
      {
        name: 'Nightwatch: browser.element, browser.element.find and a selector command',
        filename: '/repo/nightwatch/checkout.ts',
        code: `browser.element('#pay'); browser.element.findByRole('button'); await browser.click('#pay')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: 'Angular: nativeElement.querySelector and By.css',
        filename: '/repo/tests/app.component.spec.ts',
        code: `import { By } from '@angular/platform-browser'\nfixture.nativeElement.querySelector('.x'); fixture.debugElement.query(By.css('.y'))`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: '@vue/test-utils: find and get on a mounted wrapper',
        filename: '/repo/tests/Cart.test.ts',
        code: `import { mount } from '@vue/test-utils'\nconst wrapper = mount(Cart); wrapper.find('.total'); wrapper.get('button')`,
        errors: [{ messageId: 'raw' }, { messageId: 'raw' }],
      },
      {
        name: '@vue/test-utils: a wrapper from an awaited shallowMount()',
        filename: '/repo/tests/Cart.test.ts',
        code: `import { shallowMount } from '@vue/test-utils'\nconst wrapper = await shallowMount(Cart); wrapper.findAll('li')`,
        errors: [{ messageId: 'raw' }],
      },
      {
        name: 'Vitest browser mode: page.getByRole from vitest/browser',
        filename: '/repo/tests/form.browser.test.tsx',
        code: `import { page } from 'vitest/browser'\npage.getByRole('button')`,
        errors: [{ messageId: 'raw' }],
      },
      {
        name: 'page.getByRole in a test',
        filename: '/repo/e2e/steps/checkout.steps.ts',
        code: `await page.getByRole('button', { name: 'Pay' }).click()`,
        errors: [{ messageId: 'raw' }],
      },
      {
        name: 'screen.getByText in a component test',
        filename: '/repo/tests/components/Form.test.tsx',
        code: `screen.getByText('Sign in')`,
        errors: [{ messageId: 'raw' }],
      },
    ],
  })
})

// Ember stories with <template> tags, parsed as an Ember app's ESLint config parses them.
const emberTester = new RuleTester({
  languageOptions: {
    parser: emberParser,
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  },
})

describe('no-raw-locator-in-test, Ember .gjs and .gts stories', () => {
  const meta = `import Greeting from './greeting'\nexport default {\n  title: 'Greeting',\n  render: () => <template><Greeting @name="Ada" /></template>,\n}\n`
  emberTester.run('no-raw-locator-in-test', noRawLocatorInTest, {
    valid: [
      {
        name: 'a .gts play function that drives its harness',
        filename: '/repo/stories/Greeting.stories.gts',
        code: `${meta}export const Greeted = { play: async ({ harness }) => { await harness.greet('Ada') } }`,
      },
    ],
    invalid: [
      {
        name: "a .gts play function's canvas queries",
        filename: '/repo/stories/Greeting.stories.gts',
        code: `${meta}export const Greeted = { play: async ({ canvas }) => { await canvas.getByRole('button') } }`,
        errors: [{ messageId: 'raw', data: { call: 'canvas.getByRole' } }],
      },
      {
        name: 'a .gjs play function reaching into the canvas element',
        filename: '/repo/stories/Greeting.stories.gjs',
        code: `${meta}export const Greeted = { play: async ({ canvasElement }) => { canvasElement.querySelector('input') } }`,
        errors: [{ messageId: 'raw', data: { call: 'canvasElement.querySelector' } }],
      },
    ],
  })
})

describe('no-component-harness-in-test', () => {
  tester.run('no-component-harness-in-test', noComponentHarnessInTest, {
    valid: [
      {
        name: 'a test enters through a page',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `const checkout = new CheckoutPage(pw(page)); await checkout.goto()`,
      },
      {
        name: 'a route (the deprecated page) is still a page',
        filename: '/repo/e2e/checkout.spec.ts',
        code: `const checkout = new CheckoutRoute(pw(page))`,
      },
      {
        name: 'a test that renders the component itself may construct its harness',
        filename: '/repo/src/Form.test.tsx',
        code: `render(<Form />); const form = new FormHarness(dom({ user }))`,
      },
      {
        name: 'render after the construction still exempts the file',
        filename: '/repo/src/Form.test.tsx',
        code: `const form = new FormHarness(dom({ user })); render(<Form />)`,
      },
      {
        name: 'a namespaced render call counts',
        filename: '/repo/src/Form.test.tsx',
        code: `rtl.render(<Form />); const form = new FormHarness(dom({ user }))`,
      },
      {
        name: 'a Cypress component test mounts the component',
        filename: '/repo/src/Form.cy.tsx',
        code: `cy.mount(<Form />); const form = new FormHarness(env)`,
      },
      {
        name: "a file that is not a test is not this rule's business",
        filename: '/repo/src/app.ts',
        code: `const cart = new CartHarness(env)`,
      },
      {
        name: 'an anonymous class expression is not a named component harness',
        filename: '/repo/e2e/probe.spec.ts',
        code: `const probe = new (class extends ComponentHarness {})(env)`,
      },
      {
        name: 'custom testFiles globs replace the default',
        filename: '/repo/src/Form.test.ts',
        code: `const form = new FormHarness(env)`,
        options: [{ testFiles: ['e2e/**'] }],
      },
      {
        name: 'custom renderCallees replace the default',
        filename: '/repo/src/Form.test.tsx',
        code: `renderWithProviders(<Form />); const form = new FormHarness(env)`,
        options: [{ renderCallees: ['renderWithProviders'] }],
      },
    ],
    invalid: [
      {
        name: 'a component harness constructed in a step file',
        filename: '/repo/e2e/steps/cart.steps.ts',
        code: `world.cart = new CartHarness(pw(page))`,
        errors: [{ messageId: 'enterThroughPage', data: { name: 'CartHarness' } }],
      },
      {
        name: 'a file under a steps directory with no suffix',
        filename: '/repo/features/steps/cart.ts',
        code: `const cart = new CartHarness(pw(page))`,
        errors: [{ messageId: 'enterThroughPage' }],
      },
      {
        name: 'a namespaced component harness in a spec',
        filename: '/repo/tests/cards.spec.ts',
        code: `const grid = new harnesses.CardGridHarness(env)`,
        errors: [{ messageId: 'enterThroughPage', data: { name: 'CardGridHarness' } }],
      },
      {
        name: 'a unit test that constructs a harness without rendering anything',
        filename: '/repo/src/form.test.tsx',
        code: `const form = new FormHarness(env)`,
        errors: [{ messageId: 'enterThroughPage' }],
      },
      {
        name: 'render only mentioned in a string or comment does not exempt',
        filename: '/repo/src/form.test.tsx',
        code: `// render(<Form />)\nconst note = 'render'; const form = new FormHarness(env)`,
        errors: [{ messageId: 'enterThroughPage' }],
      },
      {
        name: 'every construction is reported, not just the first',
        filename: '/repo/e2e/cart.spec.ts',
        code: `const a = new CartHarness(env); const b = new FormHarness(env)`,
        errors: [{ messageId: 'enterThroughPage' }, { messageId: 'enterThroughPage' }],
      },
    ],
  })
})

describe('shared helpers', () => {
  const DEFAULTS = ['**/*.spec.*', '**/*.test.*', '**/*.cy.*', '**/*.steps.*', '**/steps/**']

  it('matchesAnyGlob covers the default test-file shapes', () => {
    expect(matchesAnyGlob('/repo/e2e/foo.spec.ts', DEFAULTS)).toBe(true)
    expect(matchesAnyGlob('/repo/src/foo.test.tsx', DEFAULTS)).toBe(true)
    expect(matchesAnyGlob('/repo/src/foo.cy.tsx', DEFAULTS)).toBe(true)
    expect(matchesAnyGlob('/repo/features/foo.steps.ts', DEFAULTS)).toBe(true)
    expect(matchesAnyGlob('/repo/features/steps/foo.ts', DEFAULTS)).toBe(true)
    expect(matchesAnyGlob('foo.spec.ts', DEFAULTS)).toBe(true)
    expect(matchesAnyGlob('C:\\repo\\e2e\\foo.spec.ts', DEFAULTS)).toBe(true)
  })

  it('matchesAnyGlob leaves ordinary source alone', () => {
    expect(matchesAnyGlob('/repo/src/app.ts', DEFAULTS)).toBe(false)
    expect(matchesAnyGlob('/repo/src/specs.ts', DEFAULTS)).toBe(false)
    expect(matchesAnyGlob('/repo/src/stepsHelper.ts', DEFAULTS)).toBe(false)
  })

  it('matchesAnyGlob honours a single-level star and braces', () => {
    expect(matchesAnyGlob('/repo/e2e/foo.ts', ['e2e/*.ts'])).toBe(true)
    expect(matchesAnyGlob('/repo/e2e/nested/foo.ts', ['e2e/*.ts'])).toBe(false)
    expect(matchesAnyGlob('/repo/e2e/foo.spec.js', ['**/*.{spec,test}.{js,ts}'])).toBe(true)
  })

  it('matchesAnyGlob takes a wildcard inside braces', () => {
    const globs = ['**/{*.e2e,?_*}.ts']
    expect(matchesAnyGlob('/repo/src/pay.e2e.ts', globs)).toBe(true)
    expect(matchesAnyGlob('/repo/src/a_pay.ts', globs)).toBe(true)
    expect(matchesAnyGlob('/repo/src/pay.ts', globs)).toBe(false)
  })

  it('matchesAnyGlob takes every other character as itself', () => {
    expect(matchesAnyGlob('/repo/a+(b)/x{y.ts', ['**/a+(b)/x{?.ts'])).toBe(true)
    expect(matchesAnyGlob('/repo/ab/xy.ts', ['**/a+(b)/x{?.ts'])).toBe(false)
    expect(matchesAnyGlob('/repo/src/deep/file', ['/repo/**'])).toBe(true)
    expect(matchesAnyGlob('/other/repo/file', ['/repo/**'])).toBe(false)
    expect(matchesAnyGlob('/repo/a/b.ts', ['**/a/{b.ts,c}'])).toBe(true)
    expect(matchesAnyGlob('/repo/a/bxts', ['**/a/{b.ts,c}'])).toBe(false)
  })

  it('inAnyDir takes a directory with a leading ./ or a trailing /', () => {
    for (const dir of ['tests/harness', './tests/harness', 'tests/harness/', './tests/harness//']) {
      expect(inAnyDir('/repo/tests/harness/Form.harness.ts', [dir]), dir).toBe(true)
      expect(inAnyDir('tests/harness/Form.harness.ts', [dir]), dir).toBe(true)
      expect(inAnyDir('/repo/tests/harnesses/Form.ts', [dir]), dir).toBe(false)
    }
    expect(inAnyDir('C:\\repo\\tests\\harness\\Form.ts', ['tests\\harness'])).toBe(true)
  })

  it('classifyConstructed tells pages from component harnesses', () => {
    expect(classifyConstructed('CheckoutPage')).toBe('page')
    expect(classifyConstructed('CheckoutRoute')).toBe('page')
    expect(classifyConstructed('PageHarness')).toBe('page')
    expect(classifyConstructed('RouteHarness')).toBe('page')
    expect(classifyConstructed('CartHarness')).toBe('component')
    expect(classifyConstructed('Helper')).toBeUndefined()
  })
})

describe('no-raw-intercept', () => {
  tester.run('no-raw-intercept', noRawIntercept, {
    valid: [
      {
        name: "harnessed's mock",
        filename: '/repo/tests/checkout.spec.ts',
        code: `await mock(pw(page)).get('/api/cart').reply(json([]))`,
      },
      {
        name: "cy.mock is harnessed's own command",
        filename: '/repo/cypress/e2e/cart.cy.ts',
        code: `cy.mock(api => api.get('/api/cart').reply([]))`,
      },
      {
        name: 'a Cypress support file is runner plumbing',
        filename: '/repo/cypress/support/e2e.ts',
        code: `cy.intercept('**', () => {})`,
      },
      {
        name: "app code is not this rule's business",
        filename: '/repo/src/router.ts',
        code: `router.route('/x')`,
      },
      {
        name: 'route on something that is not a page',
        filename: '/repo/tests/app.test.ts',
        code: `app.route('/x')`,
      },
    ],
    invalid: [
      {
        name: "Playwright's page.route",
        filename: '/repo/e2e/cart.spec.ts',
        code: `await page.route('**/api/**', route => route.fulfill({ json: [] }))`,
        errors: [{ messageId: 'raw', data: { call: 'page.route' } }],
      },
      {
        name: 'a browser context, and WebSockets',
        filename: '/repo/e2e/live.spec.ts',
        code: `await context.routeWebSocket('/ws', () => {}); await this.page.routeFromHAR('x.har')`,
        errors: [
          { messageId: 'raw', data: { call: 'context.routeWebSocket' } },
          { messageId: 'raw', data: { call: 'page.routeFromHAR' } },
        ],
      },
      {
        name: 'cy.intercept in a spec',
        filename: '/repo/cypress/e2e/cart.cy.ts',
        code: `cy.intercept('GET', '/api/cart', [])`,
        errors: [{ messageId: 'raw', data: { call: 'cy.intercept' } }],
      },
      {
        name: 'Puppeteer, WebdriverIO, TestCafe and MSW',
        filename: '/repo/test/all.test.ts',
        code: `await page.setRequestInterception(true); await browser.mock('**/api'); RequestMock(); setupServer()`,
        errors: [
          { messageId: 'raw', data: { call: 'page.setRequestInterception' } },
          { messageId: 'raw', data: { call: 'browser.mock' } },
          { messageId: 'raw', data: { call: 'RequestMock' } },
          { messageId: 'raw', data: { call: 'setupServer' } },
        ],
      },
      {
        name: 'a Storybook play function',
        filename: '/repo/src/Cart.stories.tsx',
        code: `export const S = { play: async () => { setupWorker() } }`,
        errors: [{ messageId: 'raw', data: { call: 'setupWorker' } }],
      },
    ],
  })
})

describe('await-mock-install', () => {
  tester.run('await-mock-install', awaitMockInstall, {
    valid: [
      { name: 'awaited', code: `await mock(env).get('/api/x').once().reply(json([]))` },
      {
        name: 'awaited through a variable',
        code: `const api = mock(env); await api.post('/api/x').reply(created())`,
      },
      {
        name: 'a query on another member of a mock',
        code: `mocks.state.query('Q')`,
      },
      {
        name: 'a variable with no initial value',
        code: `let app; beforeEach(() => { app = express(); app.use(json()); app.get('/').reply(1) })`,
      },
      {
        name: 'variables that are initialised from each other are not a mock',
        code: `var api = api; api.use(users); var a = b; var b = a; a.ready()`,
      },
      { name: 'returned from a callback', code: `cy.mock(api => api.get('/x').reply([]))` },
      {
        name: 'kept in a variable',
        code: `const api = mock(env); const route = api.get('/x').reply([])`,
      },
      { name: 'nock is synchronous, and not ours', code: `nock('http://x').get('/a').reply(200)` },
      { name: 'an unrelated use()', code: `app.use(cors())` },
      { name: 'voided on purpose', code: `void mock(env).ready()` },
    ],
    invalid: [
      {
        name: 'a mock that was awaited into a variable',
        code: `const api = await mock(env); api.use(users)`,
        errors: [{ messageId: 'floating', data: { call: '.use()' } }],
      },
      {
        name: 'a floating reply on mock(env)',
        code: `mock(env).get('/api/x').reply(json([]))`,
        errors: [{ messageId: 'floating', data: { call: '.reply()' } }],
      },
      {
        name: 'through a variable, with modifiers in the chain',
        code: `const api = mock(env, { scope: '/api/**' }); api.post('/api/orders').once().delay(10).reply(created())`,
        errors: [{ messageId: 'floating', data: { call: '.reply()' } }],
      },
      {
        name: "a world's or fixture's mocks",
        code: `this.mocks.get('/a').reply([]); mocks.graphql.query('Q', gqlData({}))`,
        errors: [
          { messageId: 'floating', data: { call: '.reply()' } },
          { messageId: 'floating', data: { call: '.query()' } },
        ],
      },
      {
        name: 'use() and fromHar() on the mock',
        code: `const api = mock(env); api.use(UsersApi); api.fromHar(har)`,
        errors: [
          { messageId: 'floating', data: { call: '.use()' } },
          { messageId: 'floating', data: { call: '.fromHar()' } },
        ],
      },
    ],
  })
})

describe('await-should', () => {
  tester.run('await-should', awaitShould, {
    valid: [
      { name: 'awaited', code: `await form.error.should.be.null()` },
      { name: 'awaited, on a called method', code: `await form.cell(2, 'name').should.equal('x')` },
      { name: 'awaited on a query', code: `await form.submitButton.should.not.be.absent()` },
      { name: 'returned', code: `const check = () => form.error.should.be.null()` },
      { name: 'kept in a variable', code: `const pending = form.attempts.should.equal(3)` },
      { name: 'voided on purpose', code: `void form.error.should.be.null()` },
      {
        name: "Cypress's own should is a call, not a chain",
        code: `cy.get('[data-testid="x"]').should('be.visible').and('contain', 'Hi')`,
      },
      { name: 'a should that is not chained further', code: `checks.should()` },
      {
        name: "Chai's property style, which @harnessed-ts/chai makes a promise",
        code: `await banner.should.be.absent\nawait banner.should.not.be.selected`,
      },
      { name: 'a chain kept in a variable', code: `const pending = form.error.should.not` },
      { name: 'an awaited word that is not on a should', code: `await list.at\nawait items[be]` },
    ],
    invalid: [
      ...['should', 'should.be', 'should.not', 'should.deep', 'should.to.have'].map(chain => ({
        name: `an awaited chain with no assertion, .${chain}`,
        code: `await form.error.${chain}`,
        errors: [{ messageId: 'noAssertion', data: { word: `.${chain.split('.').at(-1)}` } }],
      })),
      {
        name: 'an awaited chain with no assertion, on the harness and on a called method',
        code: `async function t() { await form.should.not; const x = await grid.labelAt(1).should.be }`,
        errors: [{ messageId: 'noAssertion' }, { messageId: 'noAssertion' }],
      },
      {
        name: 'a chain with no assertion and no await',
        code: `form.error.should.not.be`,
        errors: [{ messageId: 'noAssertion', data: { word: '.be' } }],
      },
      {
        name: 'a floating terminal',
        code: `form.error.should.be.null()`,
        errors: [{ messageId: 'floating', data: { call: '.null()' } }],
      },
      {
        name: 'a floating assertion on a called method',
        code: `async function t() { grid.labelAt(1).should.equal('Medium') }`,
        errors: [{ messageId: 'floating', data: { call: '.equal()' } }],
      },
      {
        name: 'a floating query assertion',
        code: `login.form.errorQuery.should.readAs(/credentials/)`,
        errors: [{ messageId: 'floating', data: { call: '.readAs()' } }],
      },
    ],
  })
})
