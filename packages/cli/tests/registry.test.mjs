// The registry of this repo: copy.config.json gives the parts of Harnessed that an Ember app can
// own (the Ember driver, its mock transport, and the assertion bridges of the Ember runners), and
// a copy of each part has every file that it imports.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from '../lib/build-registry.mjs'
import { run } from '../lib/copy.mjs'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(pkg, '../..')
const outDir = mkdtempSync(join(tmpdir(), 'harnessed-registry-'))
const manifest = buildRegistry({ configFile: join(pkg, 'copy.config.json'), outDir })

test('the registry has the Ember driver, its mock, and the QUnit and Chai bridges', () => {
  assert.deepEqual(Object.keys(manifest.items).sort(), ['chai', 'ember', 'ember-mock', 'qunit'])
  // npx needs the scoped name: the npm package `harnessed` is a different package.
  assert.equal(manifest.command, 'npx @harnessed-ts/cli')
  assert.equal(manifest.config, 'harnessed.json')
  assert.equal(manifest.path, 'tests/harnessed')
  assert.equal(manifest.noun, 'part')
  assert.equal(
    manifest.version,
    JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version,
  )
})

test('each part copies the source of its package, and the files that the source imports', () => {
  assert.deepEqual(manifest.items.ember.files.toSorted(), [
    'ember/driver-id.ts',
    'ember/ember-query.ts',
    'ember/env.ts',
    'ember/index.ts',
    'ember/navigation.ts',
    'ember/render.ts',
  ])
  assert.deepEqual(manifest.items['ember-mock'].files.toSorted(), [
    'ember/driver-id.ts',
    'ember/mock.ts',
  ])
  assert.deepEqual(manifest.items.qunit.files, ['qunit/index.ts'])
  assert.deepEqual(manifest.items.chai.files, ['chai/index.ts'])
  for (const [name, item] of Object.entries(manifest.items)) {
    for (const file of item.files) {
      const [folder, ...rest] = file.split('/')
      assert.equal(
        readFileSync(join(outDir, 'files', file), 'utf8'),
        readFileSync(join(root, 'packages', folder, 'src', ...rest), 'utf8'),
        `${name}: ${file}`,
      )
    }
  }
})

test('each dependency of each part is in the manifest', () => {
  for (const [name, item] of Object.entries(manifest.items)) {
    for (const other of item.registryDependencies)
      assert.ok(manifest.items[other], `${name}: ${other}`)
    for (const dependency of item.dependencies) {
      assert.ok(manifest.dependencies[dependency], `${name}: ${dependency}`)
    }
  }
  assert.deepEqual(manifest.items.ember.dependencies, [
    '@harnessed-ts/core',
    '@harnessed-ts/resolve',
    '@testing-library/dom',
  ])
})

test('the copies install the Harnessed packages at the version of this release', () => {
  for (const name of ['@harnessed-ts/core', '@harnessed-ts/mock', '@harnessed-ts/resolve']) {
    assert.equal(manifest.dependencies[name], `^${manifest.version}`, name)
  }
})

test('add ember qunit copies the driver and the QUnit bridge into tests/harnessed', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'harnessed-app-'))
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'my-app', devDependencies: { typescript: '^5.9.0' } }),
  )
  writeFileSync(join(cwd, 'pnpm-lock.yaml'), '')
  const installs = []
  const out = []
  const code = await run(['add', 'ember', 'qunit'], {
    cwd,
    registryDir: outDir,
    isTTY: false,
    stdout: text => out.push(text),
    stderr: () => {},
    install: (pm, specs) => installs.push({ pm, specs }),
  })
  assert.equal(code, 0)
  for (const file of ['ember/index.ts', 'ember/ember-query.ts', 'qunit/index.ts']) {
    assert.equal(
      readFileSync(join(cwd, 'tests/harnessed', file), 'utf8'),
      readFileSync(join(outDir, 'files', file), 'utf8'),
      file,
    )
  }
  assert.ok(!existsSync(join(cwd, 'tests/harnessed/ember/mock.ts')))
  assert.ok(existsSync(join(cwd, 'harnessed.json')))
  assert.equal(installs[0].pm, 'pnpm')
  assert.deepEqual(installs[0].specs, [
    `@harnessed-ts/core@^${manifest.version}`,
    `@harnessed-ts/mock@^${manifest.version}`,
    `@harnessed-ts/resolve@^${manifest.version}`,
    `@testing-library/dom@${manifest.dependencies['@testing-library/dom']}`,
  ])
  assert.match(out.join(''), /in place of its @harnessed-ts package/)
})
