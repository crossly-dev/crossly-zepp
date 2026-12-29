// Drives the real entry files that only run inside the Zepp app: the settings page (setting/index.js), the side
// service (app-side/index.js) and the app entry (app.js), against fakes of their globals.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { KEYS, METHODS } from '../lib/constants.js'
import { TOKEN, fakeFetch, memoryStorage, ok } from './helpers.js'
import { reset, zepp } from './mocks/state.js'

let loads = 0

async function settle() {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve))
}

// ---- settings page ----

function element(type) {
  return (props, children) => ({
    type,
    props: props || {},
    children: children === undefined ? [] : Array.isArray(children) ? children : [children],
  })
}

async function loadSettings() {
  let registered = null
  globalThis.AppSettingsPage = (options) => {
    registered = options
  }
  for (const type of ['Section', 'View', 'Text', 'TextInput', 'Button', 'Link', 'Toast']) globalThis[type] = element(type)
  await import('../setting/index.js?load=' + ++loads)
  assert.ok(registered, 'setting/index.js did not call AppSettingsPage()')
  return registered
}

function flatten(node, out) {
  const list = out || []
  if (node && typeof node === 'object') {
    list.push(node)
    for (const child of node.children || []) flatten(child, list)
  }
  return list
}

function render(page, storage) {
  const nodes = flatten(page.build({ settingsStorage: storage }))
  return {
    nodes,
    text: nodes.filter((node) => node.type === 'Text' || node.type === 'Link').map((node) => node.children.join('')),
    input: nodes.find((node) => node.type === 'TextInput'),
    buttons: nodes.filter((node) => node.type === 'Button'),
    button: (label) => nodes.find((node) => node.type === 'Button' && node.props.label === label),
  }
}

test('settings: not connected shows the field and the how-to with every scope', async () => {
  const page = await loadSettings()
  const view = render(page, memoryStorage({}))
  assert.ok(view.text.includes('Not connected. Paste a Crossly Personal Access Token below.'))
  assert.equal(view.input.props.label, 'Personal Access Token')
  assert.equal(view.input.props.value, '')
  assert.deepEqual(view.buttons, [])
  const howto = view.text.join('\n')
  for (const scope of ['analytics:read', 'orders:read', 'inbox:read', 'listings:read']) assert.ok(howto.includes(scope), scope)
  assert.ok(howto.includes('sent only to crossly.net'))
  assert.ok(view.nodes.some((node) => node.type === 'Link' && node.props.source === 'https://crossly.net'))
})

test('settings: pasting a token saves it, empties the field, masks it and asks for a test', async () => {
  const page = await loadSettings()
  const storage = memoryStorage({})
  render(page, storage).input.props.onChange('  Bearer ' + TOKEN + '\n')
  assert.equal(storage.data[KEYS.token], TOKEN)
  assert.ok(storage.data[KEYS.testRequest])

  const view = render(page, storage)
  assert.equal(view.input.props.value, '')
  assert.equal(view.input.props.label, 'Replace token')
  assert.ok(view.text.includes('Connected with token crossly_pat_....abcd'))
  assert.ok(view.text.some((text) => text.startsWith('Checking the connection.')))
  assert.equal(JSON.stringify(view.nodes).includes(TOKEN), false, 'the full token is on the page')
  assert.deepEqual(view.buttons.map((button) => button.props.label), ['Test connection', 'Disconnect'])
})

test('settings: test results are shown in plain words', async () => {
  const page = await loadSettings()
  const storage = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r1' })
  const show = (result) => {
    storage.setItem(KEYS.testResult, JSON.stringify(Object.assign({ req: 'r1', at: 1 }, result)))
    return render(page, storage).text.join('\n')
  }
  assert.ok(show({ status: 'ok', scopes: {} }).includes('It works. All four read scopes are in place.'))
  assert.ok(show({ status: 'partial', scopes: { 'inbox:read': 'scope', 'orders:read': 'ok' } }).includes('the token is missing: inbox:read.'))
  assert.ok(show({ status: 'auth', scopes: {} }).includes('Crossly did not accept this token.'))
  assert.ok(show({ status: 'rate', scopes: {}, retry: 150 }).includes('Try again in 3 min.'))
  assert.ok(show({ status: 'offline', scopes: {} }).includes('Could not reach crossly.net.'))
  assert.ok(show({ status: 'server', scopes: {} }).includes('Crossly could not answer right now.'))
})

test('settings: Test connection asks for a new test', async () => {
  const page = await loadSettings()
  const storage = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'old', [KEYS.testResult]: JSON.stringify({ req: 'old', status: 'ok' }) })
  render(page, storage).button('Test connection').props.onClick()
  assert.notEqual(storage.data[KEYS.testRequest], 'old')
  assert.ok(render(page, storage).text.some((text) => text.startsWith('Checking the connection.')))
})

test('settings: something that is not a token is refused and nothing is stored', async () => {
  const page = await loadSettings()
  const storage = memoryStorage({})
  render(page, storage).input.props.onChange('my password')
  assert.equal(KEYS.token in storage.data, false)
  assert.ok(render(page, storage).text.some((text) => text.startsWith('That does not look like a Crossly token.')))
  // A good token afterwards clears the warning.
  render(page, storage).input.props.onChange(TOKEN)
  assert.equal(render(page, storage).text.some((text) => text.startsWith('That does not look like')), false)
})

test('settings: Disconnect removes the token and everything about it', async () => {
  const page = await loadSettings()
  const storage = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r1', [KEYS.testResult]: '{}', [KEYS.inputError]: '1', other: 'kept' })
  render(page, storage).button('Disconnect').props.onClick()
  assert.deepEqual(storage.data, { other: 'kept' })
  assert.ok(render(page, storage).text.includes('Not connected. Paste a Crossly Personal Access Token below.'))
})

// ---- side service ----

const ROUTES = {
  'analytics/summary': ok({ netSalesCents: 5000 }),
  'orders/counts': ok({ needs_fulfillment: 1 }),
  'inbox/counts': ok({ unread: { total: 2 } }),
  listings: ok({ data: [] }),
}

async function loadSide(initial, routes) {
  reset()
  let registered = null
  globalThis.AppSideService = (options) => {
    registered = options
  }
  const storage = memoryStorage(initial)
  globalThis.settings = { settingsStorage: storage }
  const fetchImpl = fakeFetch(routes || ROUTES)
  const realFetch = globalThis.fetch
  globalThis.fetch = fetchImpl
  await import('../app-side/index.js?load=' + ++loads)
  assert.ok(registered, 'app-side/index.js did not call AppSideService()')
  return { service: registered, storage, fetchImpl, restore: () => (globalThis.fetch = realFetch) }
}

test('side service: answers the watch with a compact reply', async () => {
  const side = await loadSide({ [KEYS.token]: TOKEN })
  try {
    side.service.onInit()
    const replies = []
    side.service.onRequest({ method: METHODS.today }, (error, data) => replies.push([error, data]))
    await settle()
    assert.equal(replies.length, 1)
    assert.equal(replies[0][0], null)
    assert.equal(replies[0][1].ok, 1)
    assert.equal(replies[0][1].rev, 5000)
    assert.equal(replies[0][1].ship, 1)
    assert.equal(replies[0][1].unread, 2)
    assert.ok(side.fetchImpl.calls.every((call) => call.headers.Authorization === 'Bearer ' + TOKEN))
    side.service.onDestroy()
  } finally {
    side.restore()
  }
})

test('side service: no token answers auth, and methods of other handlers get no reply from us', async () => {
  const side = await loadSide({})
  try {
    side.service.onInit()
    const replies = []
    side.service.onRequest({ method: METHODS.today }, (error, data) => replies.push(data))
    side.service.onRequest({ method: 'http.request', params: { url: 'https://example.com' } }, () => replies.push('wrong'))
    await settle()
    assert.deepEqual(replies, [{ ok: 0, err: 'auth' }])
    assert.equal(side.fetchImpl.calls.length, 0)
  } finally {
    side.restore()
  }
})

test('side service: a saved token notifies the watch and writes the test result', async () => {
  const side = await loadSide({})
  try {
    side.service.onInit()
    side.storage.setItem(KEYS.token, TOKEN)
    side.storage.setItem(KEYS.testRequest, 'r7')
    side.service.onSettingsChange({ key: KEYS.token, newValue: TOKEN })
    await settle()
    assert.deepEqual(zepp().calls, [{ method: METHODS.changed }])
    const result = JSON.parse(side.storage.data[KEYS.testResult])
    assert.equal(result.req, 'r7')
    assert.equal(result.status, 'ok')
  } finally {
    side.restore()
  }
})

test('side service: a request before onInit or after onDestroy does not throw', async () => {
  const side = await loadSide({ [KEYS.token]: TOKEN })
  try {
    side.service.onRequest({ method: METHODS.today }, () => {})
    side.service.onSettingsChange({ key: KEYS.token })
    side.service.onInit()
    side.service.onRun()
    side.service.onDestroy()
    side.service.onRequest({ method: METHODS.today }, () => {})
    await settle()
  } finally {
    side.restore()
  }
})

// ---- app entry ----

test('app.js registers the app', async () => {
  let registered = null
  globalThis.App = (options) => {
    registered = options
  }
  await import('../app.js?load=' + ++loads)
  assert.equal(typeof registered.onCreate, 'function')
  assert.equal(typeof registered.onDestroy, 'function')
  registered.onCreate()
  registered.onDestroy()
})
