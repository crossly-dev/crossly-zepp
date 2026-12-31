// Today: revenue of the last 30 days, orders to ship, unread messages. Read-only.

import { BasePage } from '../../lib/vendor/zml-page.js'

import { CACHE_KEYS, METHODS, REQUEST_TIMEOUT } from '../../lib/constants.js'
import { formatCount, formatMoney } from '../../lib/format.js'
import { dataPage, drawNotes } from '../ui/data-page.js'
import { COLORS, PAGES, goTo, t } from '../ui/zos.js'

Page(
  BasePage(
    dataPage({
      method: METHODS.today,
      cacheKey: CACHE_KEYS.today,
      timeout: REQUEST_TIMEOUT.today,
      titleKey: 'today_title',
      draw(screen, view, page) {
        const data = view.data
        screen.label(t('today_revenue_label'))
        screen.value(formatMoney(data.rev, 'USD'), COLORS.accent)
        screen.label(t('today_to_ship_label'))
        screen.value(formatCount(data.ship))
        screen.label(t('today_unread_label'))
        screen.value(formatCount(data.unread))
        drawNotes(screen, view)
        screen.space()
        screen.button(t('today_open_orders'), () => goTo(PAGES.orders))
        screen.button(t('action_refresh'), () => page.load(), true)
      },
    }),
  ),
)
