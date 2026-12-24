# Design matching

A test can compare a screen with its design. The design is an HTML page: a mock-up that uses the
CSS and the fonts of the app. Playwright renders the design and the screen at the same size. Then
it compares them region by region.

```ts
import '@harnessed-ts/playwright/design'

await card.placeOrder()
await expect(card).toMatchDesign('ui/checkout.html#pay=declined')
await card.should.matchDesign('ui/checkout.html#pay=declined', { mask: ['orderNumber'] })
```

Only the Playwright driver can do this, because it takes screenshots.

## Regions

Put `data-region="<name>"` on each part of the design that the test must check. For each region,
the screen must:

1. have the region in the host of the harness, by `data-region`, or by the `regions` option,
2. show it in the same place, relative to the host, to 2 px,
3. show it at the same size, to 2 px,
4. show the same text, with the spaces collapsed,
5. differ in at most 1% of its pixels.

A failure names each region and each problem:

```text
the screen does not match the design ui/checkout.html#pay=declined:
  region "retry" moved 14 px right
  region "retry" differs in 3.1% of its pixels (limit 1%)
```

A design with no regions is one region: the whole screen.

The app does not need `data-region`. Give the harness query of a region instead:

```ts
await expect(card).toMatchDesign('ui/checkout.html#pay=declined', {
  regions: { notice: card.notice },
})
```

## Masks

Some text changes in each run: an order number, a date, an avatar. Mask the region. The test
still checks its place and size, but not its text or its pixels.

```ts
await expect(card).toMatchDesign(ref, { mask: ['orderNumber', 'date'] })
```

A design can mark a region with `data-mask` too.

## The design page

The design page finds its root with `[data-design-root]`, else `body`. The `root` option gives
another selector. A ref with a hash opens the design in a state: `#pay=declined`. The design page
reads the hash, so that one page can show each state.

A relative ref resolves against the page under test. Set a folder once to use repo paths:

```ts
import { configureDesigns } from '@harnessed-ts/playwright/design'

configureDesigns({ base: 'docs/designs', threshold: 0.01, tolerance: 2 })
```

| Option      | Default                       | What it does                                     |
| ----------- | ----------------------------- | ------------------------------------------------ |
| `threshold` | `0.01`                        | The part of each region's pixels that may differ |
| `tolerance` | `2`                           | How far a region may move or change size, in px  |
| `mask`      | none                          | The regions without text and pixel checks        |
| `regions`   | `data-region` in the host     | A harness or a query for each region             |
| `root`      | `[data-design-root]`, `body`  | The part of the design page to compare           |
| `viewport`  | the viewport of the test page | The size of the design page                      |
| `theme`     | the default                   | `light` or `dark` for the design page            |

## The report

Each comparison adds four attachments to the Playwright test: `design: <ref>`, `actual: <ref>`,
`diff: <ref>` (the screen in grey, each pixel that differs in magenta) and `design-match: <ref>`, a
JSON record with each region. A tool that reads the JSON reporter can show them.

`compareDesign(harness, ref, options)` returns the same record and does not throw.

## The state of a machine

A machine in the app can put its state on its element: `data-machine="payment"` and
`data-state="declined"`. Switchyard does this in test builds.

```ts
await expect(card).toBeInState('declined')
await card.should.be.inState('declined', 'payment')
expect(await machineState(card)).toBe('declined')
```

A parallel machine lists one leaf state for each region, with spaces between them:
`data-state="payment.refund.failed fulfilment.delivered"`. `toBeInState` passes for one leaf, or
for a parent of a leaf. `payment.refund` and `fulfilment.delivered` both pass.

## Gherkin

The shared steps give each repo the same words:

```gherkin
Then the "order card" matches the design "ui/checkout.html#pay=declined"
And the "order card" is in the state "declined"
```

```ts
import { defineDesignSteps } from '@harnessed-ts/playwright/design'

const { Then } = createBdd(test)
defineDesignSteps(Then, ({ world }, name) => world.screens[name])
```
