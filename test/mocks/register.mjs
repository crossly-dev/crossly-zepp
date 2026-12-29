// Loaded with `node --import` before the tests. Installs a resolve hook that points the Zepp OS modules
// (`@zos/*`, ZML, the settings page's `i18n`) at the small fakes in this folder, so the real page, side service
// and settings entry files can be imported and driven under plain Node.

import { register } from 'node:module'

register('./loader.mjs', import.meta.url)
