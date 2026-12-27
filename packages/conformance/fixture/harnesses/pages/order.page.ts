import { ChildHarness, Harness, testId } from '@harnessed-ts/core'
import { PageHarness } from '@harnessed-ts/page'
import { OrderCardHarness } from '../OrderCard.harness'

/** `/design/order.html`: the app screen of the design specs, a plain HTML page. */
@Harness({ host: testId('page-order') })
export class OrderPage extends PageHarness {
  override get path(): string {
    return '/design/order.html'
  }

  @ChildHarness(OrderCardHarness) accessor card!: OrderCardHarness

  protected async waitForReady(): Promise<void> {
    await this.self.waitFor('visible')
  }
}
