import { module, test } from 'qunit'
import userEvent from '@testing-library/user-event'
import { dom } from '@harnessed-ts/dom'
import { linkHeadings } from 'docs-app/heading-anchors'
import { GuidePageHarness } from '../harness/guide-page.harness.ts'

/** A guide page's prose, in a `<main>` as the app renders it, and a harness on that page. */
function prose(): { element: HTMLElement; guide: GuidePageHarness } {
  const container = document.createElement('div')
  container.innerHTML =
    '<main><article><h1>Title</h1><h2 id="setup">Setup</h2><p>…</p><h3 id="more">More</h3><h2>No id</h2></article></main>'
  const element = container.querySelector('article')!
  return { element, guide: new GuidePageHarness(dom({ user: userEvent.setup(), container })) }
}

module('Unit | linkHeadings', function () {
  test('gives every h2 and h3 with an id a link to itself', async function () {
    const { element, guide } = prose()
    linkHeadings(element, '')
    await guide.sectionLink('Setup').should.equal('#setup')
    await guide.sectionLink('More').should.equal('#more')
    // Two links: the h1 and the h2 with no id get none.
    await guide.sectionLinkCount.should.equal(2)
  })

  test('scrolls to the heading the hash names', function (assert) {
    const { element } = prose()
    const scrolled: string[] = []
    element.querySelector('#more')!.scrollIntoView = () => scrolled.push('more')
    assert.true(linkHeadings(element, '#more'), 'it found the target')
    assert.deepEqual(scrolled, ['more'])
  })

  test('ignores a hash that names nothing, and running twice adds one link', async function (assert) {
    const { element, guide } = prose()
    assert.false(linkHeadings(element, '#nothing'), 'not there (yet)')
    linkHeadings(element, '')
    await guide.sectionLinkCount.should.equal(2)
  })
})
