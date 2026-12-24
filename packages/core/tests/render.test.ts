import { afterEach, describe, expect, it } from 'vitest'
import {
  ComponentHarness,
  Harness,
  registerDriver,
  registeredRenderers,
  registerRenderer,
  resetRenderers,
  testId,
} from '../src/index'
import type { EnvConfig, Query, Renderer } from '../src/index'

class Form extends ComponentHarness {
  get env(): EnvConfig {
    return this._env
  }
}
// Applied by hand: these tests run without a decorator transform.
Harness({ host: testId('form') })(Form, {} as ClassDecoratorContext)

/** How many hosts the fake driver reports, and how often it was asked. */
const screen = { hosts: 1, asked: 0 }

registerDriver('fake', () => {
  return {
    async count() {
      screen.asked += 1
      return screen.hosts
    },
  } as unknown as Query
})

interface FakeEnv extends EnvConfig {
  readonly rendered: unknown
  readonly options: unknown
}

function fakeRenderer(id: string, calls: unknown[] = []): Renderer<unknown, unknown, FakeEnv> {
  return {
    id,
    async render(target, options) {
      calls.push(target)
      return { env: { driver: 'fake', rendered: target, options } }
    },
  }
}

afterEach(() => {
  resetRenderers()
  screen.hosts = 1
  screen.asked = 0
})

describe('ComponentHarness.render', () => {
  it('renders with the only registered renderer and binds the harness to its env', async () => {
    const calls: unknown[] = []
    registerRenderer(fakeRenderer('only', calls))
    const target = { template: true }

    const form = await Form.render(target, { renderOptions: { owner: 'x' } })

    expect(form).toBeInstanceOf(Form)
    expect(calls).toEqual([target])
    expect(form.env).toEqual({ driver: 'fake', rendered: target, options: { owner: 'x' } })
  })

  it('refuses with setup advice when no renderer is registered', async () => {
    const refusal = Form.render({})
    await expect(refusal).rejects.toThrow(/found no renderer.*goto\(\)/s)
    await expect(refusal).rejects.toThrow(/useEmberRender\(render\).*useTestingLibrary\(render\)/s)
    await expect(refusal).rejects.not.toThrow(/when imported/)
  })

  it('asks for a name when more than one renderer is registered', async () => {
    registerRenderer(fakeRenderer('react'))
    registerRenderer(fakeRenderer('vue'))
    await expect(Form.render({})).rejects.toThrow(/more than one renderer \(react, vue\)/)
  })

  it('uses the renderer the call names', async () => {
    const vue: unknown[] = []
    registerRenderer(fakeRenderer('react'))
    registerRenderer(fakeRenderer('vue', vue))
    await Form.render('t', { renderer: 'vue' })
    expect(vue).toEqual(['t'])
  })

  it('uses the default renderer when the call names none', async () => {
    const react: unknown[] = []
    registerRenderer(fakeRenderer('react', react), { default: true })
    registerRenderer(fakeRenderer('vue'))
    await Form.render('t')
    expect(react).toEqual(['t'])
  })

  it('names the registered renderers when the named one is missing', async () => {
    registerRenderer(fakeRenderer('ember'))
    await expect(Form.render({}, { renderer: 'react' })).rejects.toThrow(
      /no renderer registered as "react". Registered renderers: ember/,
    )
  })

  it('replaces a renderer registered twice under one id', () => {
    registerRenderer(fakeRenderer('ember'))
    registerRenderer(fakeRenderer('ember'))
    expect(registeredRenderers()).toEqual(['ember'])
  })

  it('waits for the host to appear', async () => {
    registerRenderer(fakeRenderer('only'))
    screen.hosts = 0
    setTimeout(() => (screen.hosts = 1), 50)
    await Form.render({}, { timeout: 1_000 })
    expect(screen.asked).toBeGreaterThan(1)
  })

  it('fails, naming the host, when the host does not appear', async () => {
    registerRenderer(fakeRenderer('only'))
    screen.hosts = 0
    await expect(Form.render({}, { timeout: 60 })).rejects.toThrow(
      /Form.render\(\).*host \(.*form.*\) did not appear within 60ms/s,
    )
  })

  it('does not wait when told not to', async () => {
    registerRenderer(fakeRenderer('only'))
    screen.hosts = 0
    await Form.render({}, { waitForHost: false })
    expect(screen.asked).toBe(0)
  })
})
