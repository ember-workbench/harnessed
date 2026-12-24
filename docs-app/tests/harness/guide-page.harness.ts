import { ByRole, ComponentHarness, Harness, role } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'

/** A guide page: the prose of one Markdown file, or the error that the page shows. */
@Harness({ host: role('main') })
export class GuidePageHarness extends ComponentHarness {
  @ByRole('alert') private accessor error!: Query
  @ByRole('heading', { level: 1 }) private accessor title!: Query

  /** Waits until the page shows its prose or its error. A page compiles its Markdown after `visit`. */
  async loaded(): Promise<void> {
    const timeout = 15000
    await Promise.any([
      this.title.waitFor('visible', { timeout }),
      this.error.waitFor('visible', { timeout }),
    ])
  }

  async errorText(): Promise<string | null> {
    return (await this.error.count()) === 0 ? null : this.error.text()
  }

  async hasTitle(): Promise<boolean> {
    return (await this.title.count()) === 1
  }

  /** The `href` of the link that a section heading has to itself. */
  async sectionLink(heading: string): Promise<string | null> {
    return this.elementBy(role('link', { name: `Link to “${heading}”` })).attribute('href')
  }

  async sectionLinkCount(): Promise<number> {
    return this.elementBy(role('link', { name: /^Link to “/ })).count()
  }
}
