import { PageNav } from 'kolay/components'
import WorkbenchHeader from '../components/workbench-header.gts'
import WorkbenchFooter from '../components/workbench-footer.gts'
import GuidePalette from '../guide-palette.gts'

/** On phones the contents start collapsed, so the page isn't pushed below the fold. */
const WIDE = typeof matchMedia === 'function' && matchMedia('(min-width: 861px)').matches

const TITLES: Record<string, string> = {
  api: 'API reference',
  'testing library': 'Testing Library',
  'node test': 'node:test',
  'webdriverio': 'WebdriverIO',
  'testcafe': 'TestCafe',
  'vitest browser': 'Vitest browser mode',
  'mocking apis': 'Mocking APIs',
  'create api stubs': 'Migrating from createApiStubs',
  'eslint plugin': 'ESLint plugin',
  'cross driver guarantees': 'Cross-driver guarantees',
  'storybook and bdd': 'Storybook & BDD',
}

/** "custom-controls" → "Custom controls" */
function title(name: string): string {
  const key = name.replace(/\.md$/, '').replaceAll('-', ' ')
  if (TITLES[key]) return TITLES[key]
  const words = name.replace(/\.md$/, '').replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

<template>
  <WorkbenchHeader />
  <GuidePalette />

  <div class="guide-layout">
    <details class="guide-sidebar" open={{WIDE}}>
      <summary>Contents</summary>
      <PageNav>
        <:page as |x|>
          <x.Link>{{title x.page.name}}</x.Link>
        </:page>
        <:collection as |x|>
          {{title x.collection.name}}
        </:collection>
      </PageNav>
    </details>

    <main class="guide-main">
      {{outlet}}
    </main>
  </div>

  <WorkbenchFooter />
</template>
