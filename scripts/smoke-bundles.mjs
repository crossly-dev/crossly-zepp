// Runs the two phone bundles out of the built .zab (the real output of `zeus build`, with the real ZML inside)
// in a bare JavaScript context with stand-ins for the Zepp app's globals. Zero dependencies.
//
// It proves that the built settings page renders its English text and stores a pasted token, and that the built
// side service answers a watch request by calling crossly.net with the Bearer token. It is not the Zepp app:
// Bluetooth and the real settings renderer are not involved.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

import { innerText, unzip } from './zip.mjs'

const TOKEN = 'crossly_pat_smoke0000000000000000wxyz'

function fail(message, detail) {
  console.error('FAILED: ' + message)
  if (detail) console.error(detail)
  process.exit(1)
}

function memoryStorage(initial) {
  const data = Object.assign({}, initial)
  const listeners = []
  const emit = (key, newValue, oldValue) => listeners.slice().forEach((listener) => listener({ key, newValue, oldValue }))
  return {
    data,
    getItem: (key) => (key in data ? data[key] : undefined),
    setItem(key, value) {
      const old = data[key]
      data[key] = String(value)
      emit(key, data[key], old)
    },
    removeItem(key) {
      const old = data[key]
      delete data[key]
      emit(key, undefined, old)
    },
    clear() {
      for (const key of Object.keys(data)) delete data[key]
      emit(null)
    },
    toObject: () => Object.assign({}, data),
    addListener: (event, listener) => listeners.push(listener),
    removeListener(event, listener) {
      const index = listeners.indexOf(listener)
      if (index !== -1) listeners.splice(index, 1)
    },
  }
}

const logged = []
const quietConsole = {}
function printable(arg) {
  if (typeof arg === 'string') return arg
  if (arg && typeof arg === 'object' && typeof arg.stack === 'string') return arg.stack
  try {
    return JSON.stringify(arg)
  } catch (e) {
    return String(arg)
  }
}
for (const level of ['log', 'info', 'debug', 'warn', 'error', 'trace']) {
  quietConsole[level] = (...args) => logged.push(level + ': ' + args.map(printable).join(' '))
}

// A host global this script does not model: any property, any call, and it reads as "en-US" when used as text.
const anything = new Proxy(function () {}, {
  get: (target, property) => {
    if (property === Symbol.toPrimitive) return () => 'en-US'
    if (property === 'then') return undefined
    return anything
  },
  apply: () => anything,
})
const stubbed = []

// zeus compiles every i18n/*.po into the bundle and looks strings up through HmUtils.gettextFactory.
const HmUtils = new Proxy(
  {
    gettextFactory(tables) {
      const strings = (tables && (tables['en-US'] || tables[Object.keys(tables)[0]])) || {}
      return (key) => (key in strings ? strings[key] : key)
    },
    getLanguage: () => 'en-US',
  },
  { get: (target, property) => (property in target ? target[property] : anything) },
)

function baseSandbox(extra) {
  return Object.assign(
    { console: quietConsole, setTimeout, clearTimeout, setInterval, clearInterval, Promise, URL, TextEncoder, TextDecoder, Buffer, HmUtils },
    extra,
  )
}

/** The name in "ReferenceError: X is not defined", or null. */
function missingGlobal(text) {
  const match = /ReferenceError: ([A-Za-z_$][\w$]*) is not defined/.exec(String(text))
  return match ? match[1] : null
}

/**
 * Loads a bundle, then calls `start` (if given). zeus wraps every bundle in try/catch and logs the error, so a
 * host global that is missing shows up as a logged ReferenceError: it is then replaced by `anything` and the
 * bundle is loaded again. The names end up in the output, so the list of unmodelled globals is visible.
 */
function run(name, code, sandbox, start) {
  sandbox.globalThis = sandbox
  for (let attempt = 0; attempt < 12; attempt++) {
    const mark = logged.length
    let problem = null
    try {
      vm.runInNewContext(code, sandbox, { filename: name })
      problem = logged.slice(mark).find((line) => missingGlobal(line)) || null
      if (problem === null && start) start()
    } catch (error) {
      problem = String(error && error.stack ? error.stack : error)
    }
    if (problem === null) return
    const missing = missingGlobal(problem)
    if (missing === null || missing in sandbox) fail(name + ' failed', problem)
    sandbox[missing] = anything
    stubbed.push(name + ': ' + missing)
  }
  fail(name + ' needs too many unknown host globals', stubbed.join(', '))
}

async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
}

const dist = 'dist'
const zabName = readdirSync(dist).find((name) => name.endsWith('.zab'))
if (!zabName) fail('no .zab in dist/')
const zpk = unzip(readFileSync(join(dist, zabName))).find((entry) => entry.name.endsWith('.zpk'))
const zpkBuffer = zpk.read()
const settingCode = innerText(zpkBuffer, 'app-side.zip', 'setting.js')
const sideCode = innerText(zpkBuffer, 'app-side.zip', 'app-side.js')
if (!settingCode || !sideCode) fail('the package has no phone bundles')

// ---- the built settings page ----

function element(type) {
  return (props, children) => ({
    type,
    props: props || {},
    children: children === undefined ? [] : Array.isArray(children) ? children : [children],
  })
}

function flatten(node, out) {
  const list = out || []
  if (node && typeof node === 'object') {
    list.push(node)
    for (const child of node.children || []) flatten(child, list)
  }
  return list
}

let settingsPage = null
const settingSandbox = baseSandbox({
  AppSettingsPage: (options) => {
    settingsPage = options
  },
})
for (const type of ['Section', 'View', 'Text', 'TextInput', 'Button', 'Link', 'Toast', 'Toggle', 'Select', 'Image', 'Slider', 'Auth', 'TextImageRow']) {
  settingSandbox[type] = element(type)
}
run('setting.js', settingCode, settingSandbox)
if (!settingsPage || typeof settingsPage.build !== 'function') {
  fail(
    'setting.js did not register a settings page',
    ['--- what the bundle logged ---', logged.join('\n'), '--- start of setting.js ---', settingCode.slice(0, 300), '--- end of setting.js ---', settingCode.slice(-300)].join('\n'),
  )
}

const phoneStorage = memoryStorage({})
function renderSettings() {
  let tree
  try {
    tree = settingsPage.build({ settingsStorage: phoneStorage })
  } catch (error) {
    const at = settingCode.indexOf('gettext')
    fail('the built settings page threw in build()', String(error && error.stack) + '\n--- setting.js near gettext ---\n' + settingCode.slice(Math.max(0, at - 300), at + 500))
  }
  const nodes = flatten(tree)
  return {
    nodes,
    text: nodes.filter((node) => node.type === 'Text' || node.type === 'Link').map((node) => node.children.join('')),
    input: nodes.find((node) => node.type === 'TextInput'),
    labels: nodes.filter((node) => node.type === 'Button').map((node) => node.props.label),
  }
}

function expect(condition, message, detail) {
  console.log((condition ? '  ok    ' : '  FAIL  ') + message)
  if (!condition) fail(message, detail)
}

console.log('Built settings page (setting.js, ' + settingCode.length + ' chars):')
let view = renderSettings()
expect(view.text.includes('Not connected. Paste a Crossly Personal Access Token below.'), 'shows the not connected text in English', JSON.stringify(view.text))
expect(view.input && view.input.props.label === 'Personal Access Token', 'has the token field', JSON.stringify(view.input && view.input.props))
expect(view.text.some((text) => text.includes('analytics:read, orders:read, inbox:read, listings:read')), 'lists the four scopes')
view.input.props.onChange('  ' + TOKEN + ' ')
expect(phoneStorage.data['crossly.token'] === TOKEN, 'stores the pasted token, trimmed')
view = renderSettings()
expect(view.text.includes('Connected with token crossly_pat_....wxyz'), 'shows the token masked', JSON.stringify(view.text))
expect(view.input.props.value === '' && !JSON.stringify(view.nodes).includes(TOKEN), 'never shows the full token again')
expect(JSON.stringify(view.labels) === JSON.stringify(['Test connection', 'Disconnect']), 'has Test connection and Disconnect', JSON.stringify(view.labels))

// ---- the built side service (with the real ZML) ----

const requests = []
const routes = {
  'analytics/summary': { netSalesCents: 123450 },
  'orders/counts': { all: 9, needs_fulfillment: 2, late_shipment: 1 },
  'inbox/counts': { unread: { conversations: 3, offers: 1, total: 4 } },
  listings: { data: [] },
}
function fakeFetch(options) {
  requests.push(options)
  const path = String(options.url).replace('https://crossly.net/api/v1/', '').split('?')[0]
  if (path in routes) return Promise.resolve({ status: 200, statusText: 'OK', headers: {}, body: JSON.stringify(routes[path]) })
  return Promise.resolve({ status: 404, statusText: 'Not Found', headers: {}, body: '{"error":{"code":"not_found","message":"x"}}' })
}

const socketListeners = []
let sideService = null
const sideSandbox = baseSandbox({
  AppSideService: (options) => {
    sideService = options
  },
  settings: { settingsStorage: phoneStorage },
  fetch: fakeFetch,
  messaging: {
    peerSocket: {
      addListener: (event, listener) => socketListeners.push(listener),
      removeListener() {},
      send() {},
    },
  },
  Logger: { getLogger: () => Object.assign({}, quietConsole) },
  sideService: { appInfo: { app: { appName: 'Crossly', appId: 1 } } },
  getApp: () => ({}),
})
run('app-side.js', sideCode, sideSandbox, () => {
  if (!sideService) fail('app-side.js did not register a side service', '--- what the bundle logged ---\n' + logged.join('\n'))
  // ZML's BaseSideService returns the object the Zepp app drives: start it the way the app does.
  sideService.onInit()
})

console.log('Built side service (app-side.js, ' + sideCode.length + ' chars):')
await settle()

// The settings page asked for a connection test when the token was pasted: the service runs it on start.
const testResult = phoneStorage.data['crossly.test.result'] ? JSON.parse(phoneStorage.data['crossly.test.result']) : null
expect(testResult !== null && testResult.status === 'ok', 'ran the pending connection test and stored "ok"', JSON.stringify(testResult) + '\n' + logged.join('\n'))

const replies = []
try {
  sideService.onRequest({ method: 'crossly.today' }, (error, data) => replies.push({ error, data }))
} catch (error) {
  fail('the built side service threw in onRequest()', String(error && error.stack))
}
await settle()
const reply = replies.length === 1 ? replies[0].data : null
expect(reply && reply.ok === 1 && reply.rev === 123450 && reply.ship === 3 && reply.unread === 4, 'answers crossly.today with the three numbers', JSON.stringify(replies) + '\n' + logged.join('\n'))
expect(requests.length >= 7 && requests.every((request) => request.method === 'GET' && String(request.url).startsWith('https://crossly.net/api/v1/')), 'only sends GET requests to crossly.net/api/v1', JSON.stringify(requests.map((request) => request.method + ' ' + request.url)))
expect(requests.every((request) => request.headers && request.headers.Authorization === 'Bearer ' + TOKEN), 'sends the token as a Bearer header')
expect(!JSON.stringify(replies).includes('crossly_pat_'), 'keeps the token out of the reply to the watch')

// Disconnect from the settings page: the next request is refused without touching the network.
view = renderSettings()
const disconnect = view.nodes.find((node) => node.type === 'Button' && node.props.label === 'Disconnect')
disconnect.props.onClick()
await settle()
const before = requests.length
const after = []
sideService.onRequest({ method: 'crossly.today' }, (error, data) => after.push(data))
await settle()
expect(after.length === 1 && after[0].ok === 0 && after[0].err === 'auth' && requests.length === before, 'after Disconnect answers "auth" and makes no request', JSON.stringify(after))
expect(!logged.some((line) => line.includes(TOKEN)), 'never wrote the token to a log', logged.filter((line) => line.includes(TOKEN)).length + ' log lines contain it')

if (logged.length > 0) console.log('\n(' + logged.length + ' log lines from the bundles, none with the token)')
if (stubbed.length > 0) console.log('Host globals this script does not model (replaced by a stand-in): ' + stubbed.join(', '))
console.log('\nOK: the built phone bundles work end to end against a fake Crossly api')
process.exit(0)
