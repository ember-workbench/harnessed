/**
 * The built-in runtime settings. Lives here rather than in `config.ts` so the
 * shared slot can be initialised without importing it at runtime.
 */
export const DEFAULT_RUNTIME_CONFIG: Readonly<RuntimeConfig> = Object.freeze({
  testIdAttribute: 'data-testid',
  defaultTimeout: 5_000,
  retryAssertions: false,
})

/**
 * State that must be shared by every copy of this module in a process.
 *
 * The packages are published as both ESM and CJS. A consumer whose graph pulls in
 * both formats gets two module instances, and anything held in module scope would
 * silently exist twice — a driver registered through the ESM copy would be
 * invisible to a harness constructed through the CJS one. `Symbol.for` keys a
 * single record on `globalThis` instead, so both copies see the same state.
 */

import type { RuntimeConfig } from './config'
import type { HarnessOptions } from './host-meta'
import type { BeforeNavigate, Navigation, QueryFactory } from './registry'
import type { Renderer } from './render'
import type { AssertionReporter, HarnessWrapper, ShouldFactory } from './should'

const SLOT = Symbol.for('harnessed.globals.v1')

export interface HarnessedGlobals {
  drivers: Map<string, QueryFactory>
  navigations: Map<string, Navigation>
  /** Run, in order, before a page navigates. See `registerBeforeNavigate`. */
  beforeNavigate: Map<string, BeforeNavigate>
  /** Render adapters, by id. See `registerRenderer`. */
  renderers: Map<string, Renderer>
  /** The renderer `Harness.render()` uses when the call names none. */
  defaultRenderer?: string | undefined
  hostMeta: WeakMap<object, HarnessOptions>
  /** Overrides applied by `configure()`, and the merged view readers get. */
  overrides: Partial<RuntimeConfig>
  merged: Readonly<RuntimeConfig>
  /** What every `.should` getter builds its chain with. See `registerShould`. */
  should?: ShouldFactory | undefined
  /** What every harness constructor returns instead of itself. See `registerHarnessWrapper`. */
  wrapHarness?: HarnessWrapper | undefined
  /** Gets each `.should` check that passes. See `registerAssertionReporter`. */
  reportAssertion?: AssertionReporter | undefined
}

interface GlobalCarrier {
  [SLOT]?: HarnessedGlobals
}

export function globals(): HarnessedGlobals {
  const carrier = globalThis as GlobalCarrier
  let slot = carrier[SLOT]
  if (slot === undefined) {
    slot = {
      drivers: new Map(),
      navigations: new Map(),
      beforeNavigate: new Map(),
      renderers: new Map(),
      hostMeta: new WeakMap(),
      overrides: {},
      merged: DEFAULT_RUNTIME_CONFIG,
    }
    carrier[SLOT] = slot
  }
  // An older copy of this module may have created the slot before this field
  // existed; sharing state across copies is the slot's whole job, so tolerate it.
  slot.navigations ??= new Map()
  slot.beforeNavigate ??= new Map()
  slot.renderers ??= new Map()
  return slot
}
