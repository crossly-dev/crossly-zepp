// Orders: the most recent orders waiting to ship. Each row opens its detail screen. Read-only.

import { BasePage } from '../../lib/vendor/zml-page.js'

import { CACHE_KEYS, METHODS, REQUEST_TIMEOUT } from '../../lib/constants.js'
import { ellipsize, orderMeta, orderName } from '../../lib/format.js'
import { unpackOrders } from '../../lib/orders.js'
import { dataPage, drawNotes } from '../ui/data-page.js'
import { COLORS, PAGES, goTo, t } from '../ui/zos.js'

Page(
  BasePage(
    dataPage({
      method: METHODS.orders,
      cacheKey: CACHE_KEYS.orders,
      timeout: REQUEST_TIMEOUT.orders,
      titleKey: 'orders_title',
      draw(screen, view, page) {
        const orders = unpackOrders(view.data.o)
        if (orders.length === 0) {
          screen.body(t('orders_empty'), COLORS.muted)
        }
        for (let i = 0; i < orders.length; i++) {
          const order = orders[i]
          screen.button(
            ellipsize(orderName(order, t), screen.metrics.buttonChars),
            () => goTo(PAGES.order, order.id),
            true,
          )
          screen.note(orderMeta(order, t))
        }
        drawNotes(screen, view)
        screen.space()
        screen.button(t('action_refresh'), () => page.load())
      },
    }),
  ),
)
