import Route from '@ember/routing/route'
import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import { setupKolay } from 'kolay/setup'
import type { Manifest } from 'kolay'
import { CODE_THEMES, highlighter } from '../highlight.ts'

export default class ApplicationRoute extends Route {
  async model(): Promise<{ manifest: Manifest }> {
    const shiki = await highlighter()

    const manifest = await setupKolay(this, {
      modules: {
        '@harnessed-ts/core': () => import('@harnessed-ts/core'),
      },
      rehypePlugins: [[rehypeShikiFromHighlighter, shiki, CODE_THEMES]],
    })

    return { manifest }
  }
}
