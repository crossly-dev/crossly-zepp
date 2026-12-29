// Settings App: the page the Zepp phone app shows for Crossly. The seller pastes a Personal Access Token here.
// The field is emptied after saving and only the last four characters are ever shown again.
//
// This page cannot reach the network. "Test connection" writes a request id into settings storage; the side
// service sees the change, calls Crossly, and writes the result back, which redraws this page.

import { gettext } from 'i18n'

import { KEYS, SCOPES } from '../lib/constants.js'
import { fill } from '../lib/format.js'
import { TEST, acceptToken, settingsModel, testRequestId } from '../lib/settings-view.js'
import { retryMinutes } from '../lib/view.js'

const GREEN = '#0E8A5F'
const RED = '#B3261E'
const AMBER = '#8A5A00'
const GREY = '#5F6368'

function paragraph(text, color) {
  return Text({ paragraph: true, style: { color: color || '#202124', fontSize: '14px', lineHeight: '20px', margin: '6px 0' } }, [text])
}

function testLine(model) {
  if (model.test === TEST.checking) return paragraph(gettext('test_checking'), GREY)
  if (model.test === TEST.ok) return paragraph(gettext('test_ok'), GREEN)
  if (model.test === TEST.partial) return paragraph(fill(gettext('test_partial'), { scopes: model.missing.join(', ') }), AMBER)
  if (model.test === TEST.auth) return paragraph(gettext('test_auth'), RED)
  if (model.test === TEST.rate) return paragraph(fill(gettext('test_rate'), { min: retryMinutes(model.retry) }), AMBER)
  if (model.test === TEST.offline) return paragraph(gettext('test_offline'), AMBER)
  if (model.test === TEST.server) return paragraph(gettext('test_server'), AMBER)
  return paragraph(gettext('test_none'), GREY)
}

AppSettingsPage({
  build(props) {
    const storage = props.settingsStorage
    const model = settingsModel(storage)

    const startTest = () => storage.setItem(KEYS.testRequest, testRequestId(Date.now()))

    const tokenField = TextInput({
      label: gettext(model.connected ? 'token_replace' : 'token_label'),
      placeholder: 'crossly_pat_...',
      // Always empty: the saved token is never put back into the field.
      value: '',
      subStyle: { color: GREY, fontSize: '14px' },
      onChange: (value) => {
        const accepted = acceptToken(value)
        if (!accepted.ok) {
          storage.setItem(KEYS.inputError, '1')
          return
        }
        storage.removeItem(KEYS.inputError)
        storage.setItem(KEYS.token, accepted.token)
        startTest()
      },
    })

    const status = []
    if (model.connected) {
      status.push(paragraph(fill(gettext('status_connected'), { token: model.masked }), GREEN))
      status.push(testLine(model))
    } else {
      status.push(paragraph(gettext('status_not_connected'), GREY))
    }
    if (model.inputError) status.push(paragraph(gettext('token_invalid'), RED))

    const actions = []
    if (model.connected) {
      actions.push(
        Button({
          label: gettext('action_test'),
          color: 'primary',
          style: { margin: '6px 0' },
          onClick: startTest,
        }),
      )
      actions.push(
        Button({
          label: gettext('action_disconnect'),
          color: 'secondary',
          style: { margin: '6px 0' },
          onClick: () => {
            storage.removeItem(KEYS.token)
            storage.removeItem(KEYS.testRequest)
            storage.removeItem(KEYS.testResult)
            storage.removeItem(KEYS.inputError)
          },
        }),
      )
    }

    return View({ style: { padding: '12px 16px' } }, [
      Section({ title: gettext('section_connection') }, [...status, tokenField, ...actions]),
      Section({ title: gettext('section_howto') }, [
        paragraph(gettext('howto_1')),
        paragraph(gettext('howto_2')),
        paragraph(fill(gettext('howto_3'), { scopes: SCOPES.join(', ') })),
        paragraph(gettext('howto_4')),
        paragraph(gettext('howto_5')),
        Link({ source: 'https://crossly.net' }, [gettext('link_crossly')]),
      ]),
      Section({ title: gettext('section_privacy') }, [
        paragraph(gettext('privacy_1'), GREY),
        paragraph(gettext('privacy_2'), GREY),
      ]),
    ])
  },
})
