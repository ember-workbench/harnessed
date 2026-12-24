# Storybook

```bash
npm i -D @harnessed-ts/core @harnessed-ts/storybook @harnessed-ts/should @testing-library/dom @testing-library/user-event
```

Storybook 9 or later. One line in the preview puts a harness in every play
function:

```ts
// .storybook/preview.ts
import { harnessed } from '@harnessed-ts/storybook'
import '@harnessed-ts/should/register'
export default { ...harnessed() } satisfies Preview
```

A story names its harness in `parameters`, and `play` receives it. The harness drives the canvas
through Storybook's own `userEvent`. So the Interactions panel shows each harness method as a step,
`LoginFormHarness.signInAs("ada@example.com", "•••")`. The panel nests the method's clicks and
keystrokes under the step.

The step label masks each argument whose parameter name looks like a secret. Examples are
`password`, `token`, `apiKey`, `pin`, `otp` and `auth`. A minified `storybook build` renames
parameters and classes. So in that build, the label masks only object keys that look like secrets.
Anyone who can open a published Storybook can see the step labels. So keep real credentials out of
stories.

The harness matchers work on `storybook/test`'s `expect`.

```tsx
const meta = {
  title: 'Forms/Login Form',
  component: LoginForm,
  parameters: { harness: LoginFormHarness },
} satisfies Meta<typeof LoginForm>
export default meta

type Story = WithHarness<StoryObj<typeof meta>, LoginFormHarness>

export const WrongPassword: Story = {
  play: async ({ harness }) => {
    await harness.signInAs('ada@example.com', 'guess')
    await harness.error.should.equal('Wrong password')
  },
}
```

Storybook's Vitest addon runs those play functions as tests. Portable stories (`composeStories`) run
them anywhere else, with no extra setup.

The `@harnessed-ts/should/register` import in the preview puts `.should` on each harness
method. See [Should assertions](../writing-harnesses/should-assertions.md).

**Stories as fixtures.** `StoryPage` (`@harnessed-ts/storybook/page`) opens a story by URL from any
runner that can navigate, for example Playwright, WebdriverIO or Puppeteer. So a browser suite
reuses the stories and does not build its own test pages:

```ts
import { StoryPage } from '@harnessed-ts/storybook/page'
import * as LoginStories from './LoginForm.stories'

const story = await StoryPage.goto(pw(page), LoginStories, 'WrongPassword', { play: false })
const form = story.harness(LoginFormHarness)
```

- The story id comes from the imported module, as Storybook derives it. It uses the meta's `title`
  (or `id`) and the export name. A meta with neither causes an error.
- **`play`** runs by default, as it does in Storybook. `goto` waits until it has finished.
  `play: false` opens the story before it plays. A play function that throws fails `goto` with its
  own error.
- **`args` and `globals`** get their types from the story, and use Storybook's URL syntax. Storybook
  applies only an arg that has an argType. It also applies only plain values (letters, digits,
  spaces, `_`, `-`, numbers, booleans). Here, any other value causes an error. Storybook would drop
  it with no warning.

The ESLint plugin treats `*.stories.*` files (Ember's `.gjs` and `.gts` too) as tests. It flags
`canvas.getBy*`, `within` from `storybook/test`, and `canvasElement.querySelector`. Use the harness
instead.

## Ember stories

```bash
npm i -D @harnessed-ts/core @harnessed-ts/storybook @storybook/html-vite content-tag @testing-library/dom @testing-library/user-event
```

`@harnessed-ts/storybook/ember` renders stories as Ember components. So an Embroider app gets
Storybook's Vite build, its Vitest addon and portable stories. `@storybook/ember` builds only with
webpack. This package uses `@storybook/html-vite` for the build and Ember's own `renderComponent`
for the canvas. This setup needs Ember 6.8 or later and Storybook 10.

```ts
// .storybook/main.ts
import { emberIndexer } from '@harnessed-ts/storybook/ember/node'
import { ember, extensions } from '@embroider/vite'
import { babel } from '@rollup/plugin-babel'
import type { StorybookConfig } from '@storybook/html-vite'

export default {
  framework: '@storybook/html-vite',
  stories: ['../app/**/*.stories.@(ts|gts)'],
  // Storybook's own indexer cannot parse <template> tags.
  experimental_indexers: existing => [emberIndexer, ...(existing ?? [])],
  viteFinal: config => ({
    ...config,
    plugins: [...(config.plugins ?? []), ember(), babel({ babelHelpers: 'runtime', extensions })],
  }),
} satisfies StorybookConfig
```

```ts
// .storybook/preview.ts
import { emberRenderer, harnessed } from '@harnessed-ts/storybook/ember'
export default { ...emberRenderer, ...harnessed() } satisfies Preview
```

`harnessed()` from `/ember` is the same preview, with one addition. Every interaction that a harness
makes resolves once Ember has settled, as it does under `@harnessed-ts/ember`. Ember has settled
when rendering is done and no run loop, timer or `@ember/test-waiters` waiter is pending. A story
renders its meta's `component` with the story's args, or whatever its `render` returns, `<template>`
included:

```gts
const meta = {
  title: 'Forms/Login Form',
  render: () => <template><LoginForm @onSubmit={{checkPassword}} /></template>,
  parameters: { harness: LoginFormHarness },
} satisfies Meta
```

- **Services.** `parameters.ember.owner` sets the owner that a story renders with. It can also be a
  function that returns the owner. Without it, components get Ember's default owner. That default is
  enough for components that look nothing up.
- **Args** remount the component when they change in the Controls panel.
- **Portable stories.** `composeStories` and `setProjectAnnotations` come from
  `@harnessed-ts/storybook/ember`, with the renderer built in.
- **`StoryPage`.** A Node runner cannot import a stories module that imports
  Ember. `storiesModule<typeof LoginStories>({ title: 'Forms/Login Form' })` from
  `@harnessed-ts/storybook/page` stands in for that module, typed as the module.
- **Vitest addon.** Await `storybookTest()` in `vitest.config.ts`. Embroider looks for Babel in the
  plugin list, to share it with Vite's dependency scan. It does not look inside a pending promise.

[`examples/storybook-ember`](https://github.com/ember-workbench/harnessed/blob/main/examples/storybook-ember) is a complete setup.

**Mocking:** use `harnessed()` from `@harnessed-ts/storybook/mock` in the preview. On a story, set
`parameters: { harnessed: { mocks: [UsersApi] } }`. See [Mocking APIs](../mocking/mocking-apis.md).
