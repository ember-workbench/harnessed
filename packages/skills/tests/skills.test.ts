import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { install } from '../src/index.js'

const SCOPE = '@harnessed-ts'
const GUIDE = 'https://ember-workbench.dev/harnessed/guide/'
const root = fileURLToPath(new URL('../../..', import.meta.url))
const assets = fileURLToPath(new URL('../assets', import.meta.url))

/** True when the guide has the page of a link (`writing-harnesses/should-assertions`). */
const guidePage = (page: string) => existsSync(join(root, 'docs-app/app/templates', `${page}.md`))

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  )
const skills = readdirSync(join(assets, 'skills'))
const read = (skill: string) => readFileSync(join(assets, 'skills', skill, 'SKILL.md'), 'utf8')
const all = files(assets)
  .map(f => readFileSync(f, 'utf8'))
  .join('\n')

/** The directory of each package of the repo, by its name. */
const packages = new Map(
  readdirSync(join(root, 'packages')).map(dir => {
    const pkg = JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8')) as {
      name: string
    }
    return [pkg.name, dir]
  }),
)

/** The source files of a package, as one text. */
const source = (dir: string) =>
  files(join(root, 'packages', dir, 'src'))
    .filter(f => /\.g?[jt]s$/.test(f))
    .map(f => readFileSync(f, 'utf8'))
    .join('\n')

/** True when the source has an export that names `name`. */
const exported = (text: string, name: string) =>
  new RegExp(
    `export\\s+(?:declare\\s+)?(?:default\\s+)?(?:abstract\\s+)?(?:async\\s+)?(?:function\\*?|class|const|let|interface|type|enum)\\s+${name}\\b`,
  ).test(text) || new RegExp(`export\\s+(?:type\\s+)?\\{[^}]*\\b${name}\\b[^}]*\\}`).test(text)

describe('install', () => {
  it('writes each shipped file into .claude, and reports what it wrote', () => {
    const repo = mkdtempSync(join(tmpdir(), 'skills-'))
    const written = install(repo).map(f => relative(repo, f))
    expect(written.sort()).toEqual(
      files(assets)
        .map(f => join('.claude', relative(assets, f)))
        .sort(),
    )
    for (const f of written) expect(existsSync(join(repo, f)), f).toBe(true)
  })

  it('--dry-run writes nothing', () => {
    const repo = mkdtempSync(join(tmpdir(), 'skills-'))
    expect(install(repo, { dryRun: true }).length).toBeGreaterThan(0)
    expect(existsSync(join(repo, '.claude'))).toBe(false)
  })
})

describe('each skill', () => {
  it.each(skills)('%s has valid front matter', skill => {
    const match = /^---\nname: ([^\n]+)\ndescription: ([^\n]+)\n---\n/.exec(read(skill))
    expect(match, skill).not.toBeNull()
    const [, name, description] = match!
    expect(name).toBe(skill)
    expect(description!.length).toBeLessThanOrEqual(1024)
    expect(description).toMatch(/\bUse when\b/)
  })
})

describe('the shipped text', () => {
  it('names only packages that exist', () => {
    const named = [...all.matchAll(new RegExp(`${SCOPE}/([a-z][a-z0-9-]*)`, 'g'))]
    expect(named.length).toBeGreaterThan(3)
    for (const [text] of named) expect(packages.has(text), text).toBe(true)
  })

  it('imports only names that the package exports', () => {
    const imports = [
      ...all.matchAll(
        new RegExp(`import\\s+(?:type\\s+)?\\{([^}]+)\\}\\s+from\\s+'(${SCOPE}/[\\w-]+)'`, 'g'),
      ),
    ]
    expect(imports.length).toBeGreaterThan(1)
    for (const [, names, name] of imports) {
      const text = source(packages.get(name!)!)
      for (const raw of names!.split(',')) {
        const id = raw.replace(/^\s*type\s+/, '').trim()
        if (id) expect(exported(text, id), `${id} from ${name}`).toBe(true)
      }
    }
  })

  it('links only to guide pages that exist', () => {
    expect(all).toContain(GUIDE)
    const pages = [
      ...all.matchAll(new RegExp(`${GUIDE.replace(/[.\\/]/g, '\\$&')}([\\w/-]+)`, 'g')),
    ]
    expect(pages.length).toBeGreaterThan(0)
    for (const [url, page] of pages) expect(guidePage(page!), url).toBe(true)
  })

  it('teaches the Workbench rules: harness tests with should, Joinery UI, Real Enums', () => {
    for (const text of ['.should.', '@harnessed-ts/should', '@ember-joinery/', '@real-enums/core'])
      expect(all, text).toContain(text)
  })

  it('has no assertion other than the matchers, and no suppression', () => {
    expect(all).not.toMatch(/\bassert\.|\bexpect\(|@ts-ignore|@ts-expect-error|eslint-disable/)
  })
})
