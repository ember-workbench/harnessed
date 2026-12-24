export { AssertionError } from './error'
export type { AssertionDetails } from './error'
export { addTargetChecks, addValueChecks } from './chain'
export type { Flags, Settled, TargetCheck, ValueCheck, Verdict } from './chain'
export { targetAssertions, valueAssertions } from './assertions'
export type { Member, TargetAssertion, Unchecked, ValueAssertion, Words } from './types'

/**
 * Terminals that other packages add to `harness.should` and `query.should`.
 * Augment this interface, not `TargetAssertion`: an augmentation reaches only
 * an interface that this entry point declares.
 *
 * ```ts
 * declare module '@harnessed-ts/should' {
 *   interface TargetExtensions {
 *     matchDesign(ref: string): Promise<void>
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- an extension point
export interface TargetExtensions {}
