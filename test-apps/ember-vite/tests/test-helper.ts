import Application from 'test-app-ember-vite/app'
import config from 'test-app-ember-vite/config/environment'
import * as QUnit from 'qunit'
import { render, setApplication } from '@ember/test-helpers'
import { useEmberRender } from '@harnessed-ts/ember'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'

export function start() {
  setApplication(Application.create(config.APP))

  install(QUnit)
  // `Harness.render(<template>…</template>)` renders with this app's own copy.
  useEmberRender(render)
  setupEmberOnerrorValidation()

  qunitStart()
}
