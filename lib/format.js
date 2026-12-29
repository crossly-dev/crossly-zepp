// Display helpers for the watch: money, counts, marketplace names, ages and dates.
// The watch's JS engine has no Intl, so everything here is done by hand. `t` is a lookup of an i18n key.

/** What a missing number looks like (a scope the token was not given, or a call that failed). */
export const UNKNOWN = '--'

const SYMBOLS = { USD: '$', CAD: 'CA$', AUD: 'A$', NZD: 'NZ$', MXN: 'MX$', EUR: '€', GBP: '£', JPY: '¥' }
const ZERO_DECIMAL = ['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'HUF']

/** 1234567 -> "1,234,567" */
export function groupDigits(whole) {
  const digits = String(Math.abs(Math.trunc(whole)))
  let out = ''
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ','
    out += digits[i]
  }
  return out
}

/** 123450 -> "$1,234.50". A currency that is null or unknown to the table is shown by its code: "CHF 12.00". */
export function formatMoney(cents, currency) {
  if (typeof cents !== 'number' || !isFinite(cents)) return UNKNOWN
  const code = typeof currency === 'string' && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : 'USD'
  const rounded = Math.round(cents)
  const negative = rounded < 0
  const absolute = Math.abs(rounded)
  let amount
  if (ZERO_DECIMAL.indexOf(code) !== -1) {
    amount = groupDigits(Math.round(absolute / 100))
  } else {
    const fraction = absolute % 100
    amount = groupDigits(Math.floor(absolute / 100)) + '.' + (fraction < 10 ? '0' : '') + fraction
  }
  const symbol = SYMBOLS[code]
  return (negative ? '-' : '') + (symbol ? symbol + amount : code + ' ' + amount)
}

/** 1234 -> "1,234"; null -> "--" */
export function formatCount(count) {
  if (typeof count !== 'number' || !isFinite(count)) return UNKNOWN
  return groupDigits(Math.max(0, count))
}

const PLATFORM_NAMES = {
  ebay: 'eBay',
  etsy: 'Etsy',
  shopify: 'Shopify',
  woocommerce: 'WooCommerce',
  stockx: 'StockX',
  tiktok_shop: 'TikTok Shop',
  instagram_shop: 'Instagram Shop',
  reverb: 'Reverb',
  bonanza: 'Bonanza',
  bigcommerce: 'BigCommerce',
  wix: 'Wix Stores',
  discogs: 'Discogs',
  tcgplayer: 'TCGplayer',
  square: 'Square',
  squarespace: 'Squarespace',
  amazon: 'Amazon',
  walmart: 'Walmart',
  poshmark: 'Poshmark',
  mercari: 'Mercari',
  facebook: 'Facebook',
  depop: 'Depop',
  grailed: 'Grailed',
  vinted: 'Vinted',
  whatnot: 'Whatnot',
  vestiaire: 'Vestiaire',
  offerup: 'OfferUp',
  curtsy: 'Curtsy',
  crossly: 'Crossly',
}

/** A marketplace id as its display name. An id not in the table still reads sensibly: "new_place" -> "New place". */
export function platformName(id) {
  if (typeof id !== 'string' || id === '') return ''
  if (PLATFORM_NAMES[id]) return PLATFORM_NAMES[id]
  const spaced = id.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** The i18n key of a status the watch lists; null for any other, which is then shown as the api wrote it. */
export function statusKey(status) {
  if (status === 'needs_fulfillment') return 'status_needs_fulfillment'
  if (status === 'label_purchased') return 'status_label_purchased'
  if (status === 'late_shipment') return 'status_late_shipment'
  return null
}

export function statusLabel(status, t) {
  const key = statusKey(status)
  if (key) return t(key)
  if (typeof status !== 'string' || status === '') return ''
  const spaced = status.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** "Hello {name}" with { name: "x" } -> "Hello x". Unknown placeholders are left alone. */
export function fill(template, values) {
  return String(template).replace(/\{(\w+)\}/g, (match, name) =>
    values && values[name] !== undefined && values[name] !== null ? String(values[name]) : match,
  )
}

/** How long ago, in the largest sensible unit: "Just now", "5 min ago", "3 h ago", "2 d ago". */
export function formatAge(seconds, t) {
  if (typeof seconds !== 'number' || !isFinite(seconds)) return ''
  const age = Math.max(0, Math.floor(seconds))
  if (age < 60) return t('age_now')
  if (age < 3600) return fill(t('age_minutes'), { n: Math.floor(age / 60) })
  if (age < 86400) return fill(t('age_hours'), { n: Math.floor(age / 3600) })
  return fill(t('age_days'), { n: Math.floor(age / 86400) })
}

const MONTH_KEYS = ['mon_jan', 'mon_feb', 'mon_mar', 'mon_apr', 'mon_may', 'mon_jun', 'mon_jul', 'mon_aug', 'mon_sep', 'mon_oct', 'mon_nov', 'mon_dec']

/** "Dec 28, 5:00 PM" in the watch's own time zone, for a time in epoch seconds; "" when unreadable. */
export function formatDateTime(epochSeconds, t) {
  if (typeof epochSeconds !== 'number' || !isFinite(epochSeconds)) return ''
  const date = new Date(epochSeconds * 1000)
  if (isNaN(date.getTime())) return ''
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const hour12 = hours % 12 === 0 ? 12 : hours % 12
  return (
    t(MONTH_KEYS[date.getMonth()]) +
    ' ' +
    date.getDate() +
    ', ' +
    hour12 +
    ':' +
    (minutes < 10 ? '0' : '') +
    minutes +
    ' ' +
    t(hours < 12 ? 'time_am' : 'time_pm')
  )
}

/** A text cut to `max` characters with "..." so it fits one line of a button. */
export function ellipsize(text, max) {
  if (typeof text !== 'string') return ''
  if (text.length <= max) return text
  return text.slice(0, Math.max(1, max - 3)).replace(/\s+$/, '') + '...'
}

/** What an order is called in the list: its title, else its SKU, else "Order 1234", else "Order". */
export function orderName(order, t) {
  if (order.title) return order.title
  if (order.sku) return order.sku
  if (order.reference) return fill(t('order_untitled'), { ref: order.reference })
  return t('order_untitled_no_ref')
}

/** "$25.00 · eBay · buyer" : the second line of an order in the list. Parts that are unknown are left out. */
export function orderMeta(order, t) {
  const parts = []
  parts.push(typeof order.priceCents === 'number' ? formatMoney(order.priceCents, order.currency) : t('order_price_pending'))
  const platform = platformName(order.platform)
  if (platform) parts.push(platform)
  if (order.buyer) parts.push(order.buyer)
  return parts.join(' · ')
}

/** The label and value pairs of the order detail screen, in display order. Unknown facts are left out. */
export function orderFacts(order, t) {
  const facts = []
  const add = (key, value) => {
    if (value !== null && value !== undefined && value !== '') facts.push({ label: t(key), value: String(value) })
  }
  add('detail_price', typeof order.priceCents === 'number' ? formatMoney(order.priceCents, order.currency) : t('order_price_pending'))
  add('detail_marketplace', platformName(order.platform))
  add('detail_buyer', order.buyer)
  add('detail_ship_to', order.shipTo)
  if (order.quantity > 1) add('detail_quantity', order.quantity)
  if (order.title && order.sku) add('detail_sku', order.sku)
  add('detail_order_number', order.reference)
  add('detail_status', statusLabel(order.status, t))
  add('detail_ship_by', formatDateTime(order.shipByAt, t))
  add('detail_sold', formatDateTime(order.createdAt, t))
  return facts
}
