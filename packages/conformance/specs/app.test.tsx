import { act, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from '../fixture/App'

/** What `App` puts on screen for a URL, as the HTML of its stage. */
function stageAt(url: string): Element {
  window.history.pushState({}, '', url)
  return render(<App />).container.querySelector('[data-testid="stage"]')!
}

const page = (stage: Element): string | null | undefined =>
  stage.firstElementChild?.getAttribute('data-testid')

describe('the React fixture app', () => {
  it.each(['login', 'cards', 'dialog', 'frame', 'data', 'wizard'])(
    'renders the view "%s" as the only section of the stage',
    view => {
      const stage = stageAt(`/?view=${view}`)
      expect(stage.childNodes).toHaveLength(1)
      expect(page(stage)).toBe(`page-${view}`)
    },
  )

  it('renders the wizard with no view in the URL', () => {
    expect(page(stageAt('/'))).toBe('page-wizard')
  })

  it.each(['', 'nope', 'constructor'])('renders an empty stage for the view "%s"', view => {
    expect(stageAt(`/?view=${view}`).innerHTML).toBe('')
  })

  it('passes the error of the URL to the login form', () => {
    expect(stageAt('/?view=login&error=No').innerHTML).toContain('data-testid="login-error">No<')
    expect(stageAt('/?view=login').innerHTML).not.toContain('login-error')
  })

  it('goes from step one to step two in the page', () => {
    const stage = stageAt('/?view=wizard')
    expect(stage.innerHTML).toContain('Step one')
    act(() => stage.querySelector('button')!.click())
    expect(stage.innerHTML).toContain('data-testid="step-two-token">in-page<')
    expect(stage.innerHTML).not.toContain('Step one')
  })

  it('reads the token of the URL on /step-two', () => {
    expect(stageAt('/step-two?token=abc').innerHTML).toContain('step-two-token">abc<')
    expect(stageAt('/step-two').innerHTML).toContain('step-two-expired')
    expect(page(stageAt('/step-two?view=cards'))).toBe('page-cards')
  })
})
