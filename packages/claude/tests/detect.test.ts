import { afterEach, describe, expect, it } from 'vitest'
import {
  detectEmberUnderVitest,
  detectGherkinAdapters,
  detectRunners,
  detectTestIdAttribute,
  parseRunners,
  toRunners,
} from '../src/detect'
import { pkg, removeRepos, repo } from './repo'

afterEach(removeRepos)

describe('detectRunners: which manifest fields count', () => {
  it('reads dependencies as well as devDependencies', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app', dependencies: { cypress: '^16.0.0' } }),
    })
    expect(detectRunners(root)).toEqual(['cypress'])
  })

  it('reads peer and optional dependencies too', () => {
    const root = repo({
      'package.json': JSON.stringify({
        name: 'app',
        peerDependencies: { '@playwright/test': '^1.62.0' },
        optionalDependencies: { puppeteer: '^25.0.0' },
      }),
    })
    expect(detectRunners(root)).toEqual(['puppeteer', 'playwright'])
  })

  it('falls back to config files when there is no manifest', () => {
    expect(detectRunners(repo({ 'cypress.config.ts': '' }))).toEqual(['cypress'])
  })

  it('falls back to config files when the manifest is not valid JSON', () => {
    const root = repo({ 'package.json': '{ not json', 'wdio.conf.ts': '' })
    expect(detectRunners(root)).toEqual(['webdriverio'])
  })

  it('recognises every Testing Library flavour', () => {
    for (const flavour of ['angular', 'preact', 'ember', 'react', 'vue', 'svelte', 'dom']) {
      const root = repo({ 'package.json': pkg({ [`@testing-library/${flavour}`]: '*' }) })
      expect(detectRunners(root), flavour).toEqual(['testing-library'])
    }
  })
})

describe('detectRunners: monorepos', () => {
  it('reads the packages an npm/yarn `workspaces` array names', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'root', private: true, workspaces: ['apps/*'] }),
      'apps/web/package.json': pkg({ cypress: '^16.0.0' }),
      'apps/admin/package.json': pkg({ '@playwright/test': '^1.62.0' }),
    })
    expect(detectRunners(root)).toEqual(['cypress', 'playwright'])
  })

  it('reads the object form of `workspaces`', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'root', workspaces: { packages: ['packages/**'] } }),
      'packages/ui/deep/package.json': pkg({ '@vitest/browser': '5.0.0' }),
    })
    expect(detectRunners(root)).toEqual(['vitest-browser'])
  })

  it('reads the packages pnpm-workspace.yaml names', () => {
    const root = repo({
      'package.json': pkg({ prettier: '^3.0.0' }),
      'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - \"tools/e2e\"\n  - '!apps/legacy'\n",
      'apps/web/package.json': pkg({ cypress: '^16.0.0' }),
      'apps/legacy/package.json': pkg({ testcafe: '^3.0.0' }),
      'tools/e2e/package.json': pkg({ puppeteer: '^25.0.0' }),
    })
    expect(detectRunners(root)).toEqual(['cypress', 'puppeteer'])
  })

  it('reads a pnpm-workspace.yaml whose list items start at column 0', () => {
    const root = repo({
      'package.json': pkg({ prettier: '^3.0.0' }),
      'pnpm-workspace.yaml':
        "packages:\n- 'apps/*'\n- tools/e2e # the e2e suite\n- '!apps/legacy'\nonlyBuiltDependencies:\n- esbuild\n",
      'apps/web/package.json': pkg({ cypress: '^16.0.0' }),
      'apps/legacy/package.json': pkg({ testcafe: '^3.0.0' }),
      'tools/e2e/package.json': pkg({ puppeteer: '^25.0.0' }),
      'esbuild/package.json': pkg({ playwright: '^1.0.0' }),
    })
    expect(detectRunners(root)).toEqual(['cypress', 'puppeteer'])
  })

  it('reads past comments, blank lines and other keys of a pnpm-workspace.yaml', () => {
    const root = repo({
      'package.json': pkg({}),
      'pnpm-workspace.yaml':
        'catalog:\r\n  - before\r\npackages :\r\n# all\r\n\r\n  # apps\r\n  - web\r\n    note\r\n  - ui\r\nafter: 1\r\n  - last\r\n',
      'before/package.json': pkg({ testcafe: '*' }),
      'web/package.json': pkg({ cypress: '*' }),
      'ui/package.json': pkg({ puppeteer: '*' }),
      'last/package.json': pkg({ nightwatch: '*' }),
    })
    expect(detectRunners(root)).toEqual(['cypress', 'puppeteer'])
  })

  it('reads a pnpm-workspace.yaml whose list is on one line', () => {
    const root = repo({
      'package.json': pkg({ prettier: '^3.0.0' }),
      'pnpm-workspace.yaml': "packages: ['apps/*/client', \"tools\", '!old'] # all\n",
      'apps/web/client/package.json': pkg({ cypress: '^16.0.0' }),
      'tools/package.json': pkg({ puppeteer: '^25.0.0' }),
      'other/package.json': pkg({ testcafe: '^3.0.0' }),
    })
    expect(detectRunners(root)).toEqual(['cypress', 'puppeteer'])
  })

  it.each([
    ['a bracket in the comment after it', "packages: ['apps/*'] # [old]", ['cypress']],
    ['a bracket in an item', "packages: ['apps/[ab]*', 'libs/*']", ['puppeteer']],
    ['no item, and a bracket in the comment', 'packages: [] # [old]', 'all'],
    ['a comment before its end', "packages: ['apps/*', # [old]\n  'libs/*']", 'all'],
    ['one item to a line', "packages: [\n  'apps/*', # old\n  'libs/*',\n]", 'all'],
  ])('reads a list in brackets with %s', (_, list, runners) => {
    const root = repo({
      'package.json': pkg({ prettier: '^3.0.0' }),
      'pnpm-workspace.yaml': `${list}\n`,
      'apps/web/package.json': pkg({ cypress: '^16.0.0' }),
      'libs/ui/package.json': pkg({ puppeteer: '^25.0.0' }),
      'other/x/package.json': pkg({ testcafe: '^3.0.0' }),
    })
    // A list that the reader does not know is no list: then it scans two folder levels.
    const all = ['cypress', 'testcafe', 'puppeteer']
    expect(detectRunners(root)).toEqual(runners === 'all' ? all : runners)
  })

  it('without a workspace config, scans packages one and two levels down', () => {
    const root = repo({
      'package.json': pkg({ prettier: '^3.0.0' }),
      'web/package.json': pkg({ cypress: '^16.0.0' }),
      'apps/admin/package.json': pkg({ 'ember-source': '^7.3.0' }),
    })
    expect(detectRunners(root)).toEqual(['ember', 'cypress'])
  })

  it('never reads installed packages under node_modules', () => {
    const root = repo({
      'package.json': pkg({}),
      'node_modules/cypress/package.json': pkg({ cypress: '^16.0.0' }),
      'node_modules/@scope/thing/package.json': pkg({ testcafe: '^3.0.0' }),
    })
    expect(detectRunners(root)).toEqual([])
  })

  it("recognises a runner's config file inside a workspace package", () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'root', workspaces: ['apps/*'] }),
      'apps/web/package.json': pkg({}),
      'apps/web/cypress.config.ts': '',
    })
    expect(detectRunners(root)).toEqual(['cypress'])
  })
})

describe('parseRunners', () => {
  it('takes a comma-separated list of known runners', () => {
    expect(parseRunners('ember, cypress,gherkin')).toEqual(['ember', 'cypress', 'gherkin'])
  })

  it('takes an empty list as none', () => {
    expect(parseRunners('')).toEqual([])
  })

  it('names an unknown runner and lists the known ones', () => {
    expect(() => parseRunners('ember,mocha')).toThrow(/unknown runner "mocha".*known: ember,/)
  })

  it('names each runner once, however often it is given', () => {
    expect(parseRunners('ember,ember, cypress,ember')).toEqual(['ember', 'cypress'])
    expect(toRunners(['cypress', 'cypress'])).toEqual(['cypress'])
  })
})

describe('detectGherkinAdapters', () => {
  it('maps each Gherkin package to its @harnessed-ts/gherkin entry point', () => {
    const root = repo({
      'package.json': pkg({
        'playwright-bdd': '*',
        '@cucumber/cucumber': '*',
        '@badeball/cypress-cucumber-preprocessor': '*',
        'ember-cli-yadda': '*',
      }),
    })
    expect(detectGherkinAdapters(root)).toEqual(['playwright-bdd', 'cucumber', 'cypress', 'yadda'])
  })

  it("takes cucumber-js beside Nightwatch for Nightwatch's Cucumber runner", () => {
    const both = repo({ 'package.json': pkg({ '@cucumber/cucumber': '*', nightwatch: '*' }) })
    expect(detectGherkinAdapters(both)).toEqual(['nightwatch'])
    const nightwatchOnly = repo({ 'package.json': pkg({ nightwatch: '*' }) })
    expect(detectGherkinAdapters(nightwatchOnly)).toEqual([])
  })

  it('finds only the one in use', () => {
    const root = repo({ 'package.json': pkg({ 'ember-cli-yadda': '*' }) })
    expect(detectGherkinAdapters(root)).toEqual(['yadda'])
  })
})

describe('detectEmberUnderVitest', () => {
  it('is true when an Ember package has vitest or ember-vitest', () => {
    const withVitest = (runner: string) =>
      repo({ 'package.json': pkg({ 'ember-source': '*', [runner]: '*' }) })
    expect(detectEmberUnderVitest(withVitest('ember-vitest'))).toBe(true)
    expect(detectEmberUnderVitest(withVitest('vitest'))).toBe(true)
  })

  it('is false for a QUnit-only repo', () => {
    expect(
      detectEmberUnderVitest(
        repo({ 'package.json': pkg({ 'ember-source': '*', 'ember-qunit': '*' }) }),
      ),
    ).toBe(false)
  })

  it('is false for vitest with no Ember beside it', () => {
    expect(detectEmberUnderVitest(repo({ 'package.json': pkg({ vitest: '*' }) }))).toBe(false)
  })

  it('needs Ember and Vitest in the same package of a monorepo', () => {
    const files = {
      'package.json': pkg({ prettier: '^3.0.0' }),
      'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
      'apps/web/package.json': pkg({ 'ember-source': '*', 'ember-qunit': '*' }),
      'packages/utils/package.json': pkg({ vitest: '*' }),
    }
    expect(detectEmberUnderVitest(repo(files))).toBe(false)
    expect(
      detectEmberUnderVitest(
        repo({ ...files, 'apps/web/package.json': pkg({ 'ember-source': '*', vitest: '*' }) }),
      ),
    ).toBe(true)
  })
})

describe('detectTestIdAttribute', () => {
  it('reads ember-test-selectors presence attributes as the data-test-* pattern', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'app/components/count.gts': '<template><span data-test-productions-count>1</span></template>',
    })
    expect(detectTestIdAttribute(root)).toBe('data-test-*')
  })

  it('finds them in classic .hbs templates too', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'app/templates/index.hbs': '<h1 data-test-title>Hi</h1>',
    })
    expect(detectTestIdAttribute(root)).toBe('data-test-*')
  })

  it('keeps a value-matched attribute a plain name', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'src/App.tsx': 'export const App = () => <div data-testid="app" />',
    })
    expect(detectTestIdAttribute(root)).toBe('data-testid')
  })

  it('searches nested folders, skips node_modules and dot folders, and ignores other file types', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'src/.hidden/b.ts': 'data-testid',
      'src/notes.md': 'data-testid',
      'src/a/b/c/page.vue': '<div data-test-id="x" />',
    })
    expect(detectTestIdAttribute(root)).toBe('data-test-id')
  })

  it('does not look deeper than three folders below the root', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'src/a/b/c/d/deep.ts': 'data-test-id',
    })
    expect(detectTestIdAttribute(root)).toBe('data-testid')
  })

  it('reads the plain data-test attribute', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'src/x.jsx': '<div data-test="x" />',
    })
    expect(detectTestIdAttribute(root)).toBe('data-test')
  })

  it('skips node_modules', () => {
    const root = repo({
      'package.json': JSON.stringify({ name: 'app' }),
      'src/node_modules/x/a.ts': 'data-test-id',
    })
    expect(detectTestIdAttribute(root)).toBe('data-testid')
  })
})
