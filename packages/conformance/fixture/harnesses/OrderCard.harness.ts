import { ByTestId, ChildHarness, ComponentHarness, Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'

/** The notice of the card. The app gives it no `data-region`, so a spec maps the region to this harness. */
@Harness({ host: testId('order-notice') })
export class OrderNoticeHarness extends ComponentHarness {
  async message(): Promise<string> {
    return this.self.text()
  }
}

/** The order card of the design specs: a screen with a design to match. */
@Harness({ host: testId('order-card') })
export class OrderCardHarness extends ComponentHarness {
  @ByTestId('order-action') private accessor action!: Query
  @ChildHarness(OrderNoticeHarness) accessor notice!: OrderNoticeHarness

  async placeOrder(): Promise<void> {
    await this.action.click()
  }
}
