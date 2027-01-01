import { reviveStrictViolation } from '@harnessed-ts/core'

/** A TestCafe error is a plain object; `errMsg` is the page's own error, stringified. */
interface TestCafeError {
  code?: string
  errMsg?: string
  /** A JavaScript error the page itself raised. */
  errStack?: string
  /** TestCafe's own explanation, which some codes carry (why a node is invisible). */
  reason?: string
}

/**
 * What the TestCafe codes an action most often fails with mean, in a sentence.
 * TestCafe renders these only in its own reporter, so without this a failure
 * reads as nothing but a code.
 */
const REASONS: Record<string, string> = {
  E24: 'nothing matches it',
  E26: 'it is not visible',
  E27: 'it is not an element',
  E31: 'it is not editable',
  E36: 'TestCafe has no such key',
  E39: "the iframe's content did not load",
  E40: 'it is not an <iframe>',
  E42: "the iframe's content did not load",
  E43: 'the iframe it is in no longer exists',
  E44: 'the iframe it is in is no longer visible',
  E49: 'the page unloaded while TestCafe was reading it',
  E84: 'it timed out',
  E101: 'another element covers it',
}

export function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  const { errMsg } = (error ?? {}) as TestCafeError
  return typeof errMsg === 'string' ? errMsg : ''
}

/**
 * TestCafe rejects with plain objects. The specs, the page package and any
 * `catch` in a test expect an `Error` whose message is the cause — for an error
 * thrown in the page that is the resolver's own wording, so a strict-mode
 * violation reads the same here as under every other driver, and comes back as
 * core's `StrictModeViolation`.
 *
 * `context` says what was being attempted, as a verb phrase: `act on testId(x)`.
 */
export function toError(error: unknown, context?: string): Error {
  if (error instanceof Error) return error
  const { errMsg } = (error ?? {}) as TestCafeError
  if (typeof errMsg === 'string') {
    return reviveStrictViolation(
      new Error(errMsg.replace(/^[A-Za-z]*Error: /, ''), { cause: error }),
    )
  }
  return new Error(`harnessed: ${describeFailure(error, context)}.`, { cause: error })
}

/** What a TestCafe code means, with TestCafe's own explanation when it has one. */
function meaningOf({ code, reason }: TestCafeError): string {
  const known = code === undefined ? undefined : REASONS[code]
  if (known === undefined) return ''
  const detail = typeof reason === 'string' && reason.trim() !== '' ? `: ${reason.trim()}` : ''
  return `: ${known}${detail}`
}

/**
 * TestCafe's own failure, which it renders from a code: say what the code
 * means, and keep the code so its report stays reachable.
 */
function describeFailure(error: unknown, context?: string): string {
  const failure = (error ?? {}) as TestCafeError
  const { code, errStack } = failure
  const what = context === undefined ? 'TestCafe failed' : `TestCafe could not ${context}`
  const which = code === undefined ? '' : ` (TestCafe error ${code})`
  const page = typeof errStack === 'string' ? `: the page raised ${errStack.split('\n')[0]}` : ''
  return `${what}${meaningOf(failure)}${which}${page}`
}
