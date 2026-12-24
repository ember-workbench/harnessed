import { describe, expect, it } from 'vitest'
import { userEventKeys } from '../src/keys'

describe('userEventKeys', () => {
  it('passes a character through', () => {
    expect(userEventKeys('a', 'Win32')).toBe('a')
  })

  it('wraps a named key', () => {
    expect(userEventKeys('Enter', 'Win32')).toBe('{Enter}')
  })

  it('holds the modifiers of a chord down around its last key', () => {
    expect(userEventKeys('Control+k', 'Win32')).toBe('{Control>}k{/Control}')
    expect(userEventKeys('Shift+ArrowRight', 'Win32')).toBe('{Shift>}{ArrowRight}{/Shift}')
    expect(userEventKeys('Control+Shift+Z', 'Win32')).toBe('{Control>}{Shift>}Z{/Shift}{/Control}')
  })

  it('reads + alone, and a trailing ++, as the plus key', () => {
    expect(userEventKeys('+', 'Win32')).toBe('+')
    expect(userEventKeys('Control++', 'Win32')).toBe('{Control>}+{/Control}')
  })

  it('doubles the characters that user-event reads as syntax', () => {
    expect(userEventKeys('{', 'Win32')).toBe('{{')
    expect(userEventKeys('Control+[', 'Win32')).toBe('{Control>}[[{/Control}')
  })

  it('maps ControlOrMeta to Meta on macOS and Control elsewhere', () => {
    expect(userEventKeys('ControlOrMeta+k', 'MacIntel')).toBe('{Meta>}k{/Meta}')
    expect(userEventKeys('ControlOrMeta+k', 'Linux x86_64')).toBe('{Control>}k{/Control}')
  })
})
