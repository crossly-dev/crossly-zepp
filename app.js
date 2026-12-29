// Device App entry (runs on the watch). ZML's BaseApp sets up the Bluetooth messaging the pages use to reach the
// side service in the Zepp phone app.

import { BaseApp } from '@zeppos/zml/base-app'

App(
  BaseApp({
    globalData: {},
    onCreate() {},
    onDestroy() {},
  }),
)
