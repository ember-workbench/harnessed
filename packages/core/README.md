# @harnessed-ts/core

The driver-free core: `Query`, `Selector`, `ComponentHarness`, the decorators, the
driver and renderer registries, `Harness.render()`, `configure()`, the matcher implementations, and the Vite and
Babel plugins and Node and Bun loaders that lower standard decorators.

Depends on no driver. Install a driver alongside it —
[`@harnessed-ts/dom`](https://www.npmjs.com/package/@harnessed-ts/dom) or
[`@harnessed-ts/playwright`](https://www.npmjs.com/package/@harnessed-ts/playwright).

```jsonc
// tsconfig.json — the three options decorators need
{ "extends": "@harnessed-ts/core/tsconfig.json" }
```

```ts
// vite.config.ts / vitest.config.ts — the transform they need
import { harnessedDecorators } from '@harnessed-ts/core/vite'
export default defineConfig({ plugins: [harnessedDecorators(), react()] })
```

```js
// babel.config.cjs — an app whose own decorators are legacy (Ember)
plugins: [require.resolve('@harnessed-ts/core/babel') /* , …the app's plugins */]
```

```bash
# node:test — strips types, lowers decorators and compiles JSX with esbuild
node --test --import @harnessed-ts/core/register
```

```toml
# bunfig.toml — bun test, whatever experimentalDecorators the tsconfig sets
[test]
preload = ["@harnessed-ts/core/bun"]
```

```ts
// render and bind a harness in one call, once a runtime's renderer is registered
// (useEmberRender, useTestingLibrary, useVitestBrowserRender, useAngularRender)
const form = await LoginFormHarness.render(<template><LoginForm /></template>)
```

Full guide, the cross-driver guarantees, and the API: the
[harnessed README](https://github.com/ember-workbench/harnessed#readme).

MIT © Joe Gaudet, Jay Seo
