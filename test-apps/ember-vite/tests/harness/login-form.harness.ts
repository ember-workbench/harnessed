import { ByLabel, ByRole, ByTestId, ComponentHarness, Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'

/** The fixture's login form, driven by what a person does with it. */
@Harness({ host: testId('login-form') })
export class LoginFormHarness extends ComponentHarness {
  @ByLabel('Email') private accessor email!: Query
  @ByRole('button', { name: /sign/i }) private accessor submit!: Query
  @ByTestId('login-error') private accessor errorLine!: Query

  get button(): Query {
    return this.submit
  }

  get error(): Query {
    return this.errorLine
  }

  async signInAs(email: string): Promise<void> {
    await this.email.fill(email)
    await this.submit.click()
  }
}
