import js from '@eslint/js'
// Resolved through the workspace link, so this lints against the built plugin.
import harnessed from '@harnessed-ts/eslint-plugin'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/*.d.ts',
      '**/.features-gen/**',
      // Agent worktrees: whole separate checkouts that CI never sees.
      '.claude/**',
      // Shipped templates, not source: they reference modules a consumer supplies.
      'packages/claude/assets/**',
      // Each runner's app brings its own tooling and TypeScript project.
      'test-apps/**',
      // Standalone StackBlitz projects, installed from npm rather than the workspace.
      'examples/**',
      // The guide app, like a test-app: Ember tooling and its own `typecheck`.
      'docs-app/**',
      // The Ember Workbench footer kit: a copy, checked by scripts/workbench-footer.test.mjs.
      'scripts/workbench-footer/**',
      // The Ember Workbench release kit: a copy, checked by scripts/release-kit.test.mjs.
      'scripts/release-kit/**',
      // skillsaw pages: the skillsaw CLI writes them and docs/prd/_assets/.
      'docs/prd/**',
      // The copy CLI's registry: build output, copies of package sources linted where they live.
      'packages/cli/registry/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Augmenting Playwright's matchers means declaring into its global
      // namespace; there is no module-syntax equivalent.
      '@typescript-eslint/no-namespace': ['error', { allowDeclarations: true }],
    },
  },
  {
    // Build tooling and rule tests are outside the publishable projects on
    // purpose, so type-aware linting is pointed at a project that includes them.
    files: [
      '*.config.ts',
      'eslint.config.js',
      'packages/*/tsup.config.ts',
      'packages/*/vitest.config.ts',
      'packages/*/tests/**/*.ts',
      'packages/conformance/runners/**/*.ts',
      'scripts/*.mjs',
    ],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: './tsconfig.tools.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // A node script, not browser or library code: it runs under node with the
    // node globals available, and js.configs.recommended's no-undef does not
    // know that on its own.
    files: ['scripts/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', fetch: 'readonly', process: 'readonly' },
    },
  },
  {
    // The copy CLI (packages/cli): plain node ESM in no TypeScript project. Its lib/ and
    // tests/copy-engine.test.mjs are the shared copy engine, the same in each Workbench repo.
    files: ['packages/cli/**/*.mjs'],
    languageOptions: {
      parserOptions: { projectService: false, project: null },
      globals: { console: 'readonly', process: 'readonly' },
    },
  },
  {
    files: ['packages/gherkin/src/playwright-bdd.ts'],
    rules: {
      // Playwright reads a fixture's destructured parameter names to work out its
      // dependencies and rejects a plain parameter, so an empty pattern is the
      // only way to declare a fixture that depends on nothing.
      'no-empty-pattern': 'off',
    },
  },
  // Dogfooding: the plugin's own rules run over the conformance harnesses, which
  // are the closest thing this repo has to a consumer.
  harnessed.configs.strict,
  {
    files: ['packages/conformance/**'],
    settings: {},
    rules: {
      'harnessed/no-page-or-screen-in-harness': ['error', { harnessDirs: ['harnesses'] }],
      'harnessed/require-host': ['error', { harnessDirs: ['harnesses'] }],
      'harnessed/require-wait-for-ready': ['error', { harnessDirs: ['harnesses'] }],
      'harnessed/no-runner-import-in-harness': ['error', { harnessDirs: ['harnesses'] }],
      'harnessed/harness-public-surface': ['error', { harnessDirs: ['harnesses'] }],
      // The fixture harnesses exist to exercise every Query member under every
      // driver, so methods like hoverSubmit() and pressInEmail() name the
      // mechanic on purpose: renaming them for intent would hide what each spec
      // proves. The rule flags 7 of the fixture's 89 public members, every one a
      // deliberate mechanic.
      'harnessed/behavioural-method-names': 'off',
      // The conformance runners construct harnesses and drive the page directly —
      // that is their job, and there is no harness to route through.
      'harnessed/no-raw-locator-in-test': 'off',
    },
  },
  {
    // The drivers are where each runner's own interception belongs: they build
    // `mock(env)` on it. `packages/cypress` would otherwise read as a test dir.
    files: ['packages/*/src/**'],
    rules: { 'harnessed/no-raw-intercept': 'off' },
  },
  {
    // errorQuery and lastMissing hand out a Query on purpose: the matcher specs
    // assert against a target directly, and last() on an empty set is a
    // guarantee of its own. A consumer's harness has no such reason.
    files: ['packages/conformance/fixture/harnesses/LoginForm.harness.ts'],
    rules: { 'harnessed/harness-public-surface': 'off' },
  },
)
