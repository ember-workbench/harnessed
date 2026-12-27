import { module, test } from 'qunit'

/**
 * The guide and the copy CLI (packages/cli) agree. The guide's `npx @harnessed-ts/cli add`
 * commands name only parts that the CLI's manifest has (packages/cli/registry, written by
 * `pnpm build`). The Copy the source page lists each part, and the Ember page offers the copy
 * command for the driver and the QUnit assertions.
 */
const pages = import.meta.glob<string>('../../app/templates/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const manifests = Object.values(
  import.meta.glob<{ items: Record<string, unknown> }>(
    '../../../packages/cli/registry/manifest.json',
    { import: 'default', eager: true },
  ),
)

const page = (name: string): string => pages[`../../app/templates/${name}`] ?? ''

/** The part names of each copy command on a page. */
const copyCommands = (source: string): string[][] =>
  [...source.matchAll(/npx @harnessed-ts\/cli(?:@[\w.-]+)? add ([^\n`]*)/g)].map(match =>
    match[1]!
      // A shell comment is not part of the command.
      .replace(/\s#.*$/, '')
      .split(/\s+/)
      // Flags, file names (`--diff ember-query.ts`) and placeholders (`[parts...]`) are not names.
      .filter(arg => /^[a-z][a-z-]*$/.test(arg)),
  )

module('Unit | copy commands', function () {
  test('the manifest of the CLI is built', function (assert) {
    assert.strictEqual(manifests.length, 1, 'run `pnpm build` to write packages/cli/registry')
  })

  test('each copy command names parts that the CLI has', function (assert) {
    const items = manifests[0]?.items ?? {}
    let names = 0
    for (const [path, source] of Object.entries(pages)) {
      for (const command of copyCommands(source)) {
        for (const name of command) {
          names++
          assert.true(name in items, `${path}: ${name}`)
        }
      }
    }
    assert.true(names > 3, `checked ${names} names`)
  })

  test('the Copy the source page lists each part', function (assert) {
    const copy = page('getting-started/copy.md')
    for (const name of Object.keys(manifests[0]?.items ?? {})) {
      assert.true(copy.includes(`| \`${name}\``), `getting-started/copy.md: ${name}`)
    }
  })

  test('the Ember page offers the copy command for the driver and the QUnit assertions', function (assert) {
    const names = copyCommands(page('frameworks/ember.md')).flat()
    assert.true(names.includes('ember'), 'frameworks/ember.md: add ember')
    assert.true(names.includes('qunit'), 'frameworks/ember.md: add qunit')
  })
})
