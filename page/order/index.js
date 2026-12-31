// Order detail: the facts of one order, read from the list the Orders page already loaded. No network call.

import { BasePage } from '../../lib/vendor/zml-page.js'

import { CACHE_KEYS } from '../../lib/constants.js'
import { orderFacts, orderName } from '../../lib/format.js'
import { unpackOrders } from '../../lib/orders.js'
import { COLORS, cache, createScreen, t } from '../ui/zos.js'

Page(
  BasePage({
    state: {
      orderId: '',
    },

    onInit(params) {
      this.state.orderId = typeof params === 'string' ? params : ''
    },

    build() {
      const screen = createScreen()
      const saved = cache().load(CACHE_KEYS.orders)
      const orders = unpackOrders(saved ? saved.o : [])
      let order = null
      for (let i = 0; i < orders.length; i++) {
        if (orders[i].id === this.state.orderId) order = orders[i]
      }

      if (order === null) {
        screen.title(t('order_title'))
        screen.body(t('detail_missing'), COLORS.muted)
        screen.end()
        return
      }

      screen.title(orderName(order, t))
      const facts = orderFacts(order, t)
      for (let i = 0; i < facts.length; i++) {
        screen.label(facts[i].label)
        screen.fact(facts[i].value)
      }
      screen.end()
    },
  }),
)
