const FAKES = {
  '@zos/ui': 'zos-ui.js',
  '@zos/router': 'zos-router.js',
  '@zos/storage': 'zos-storage.js',
  '@zos/i18n': 'zos-i18n.js',
  '@zos/device': 'zos-device.js',
  '@zos/utils': 'zos-utils.js',
  '@zeppos/zml/base-app': 'zml.js',
  '@zeppos/zml/base-page': 'zml.js',
  '@zeppos/zml/base-side': 'zml.js',
  i18n: 'setting-i18n.js',
}

// The lowered ZML base classes (lib/vendor/, written by scripts/prepare-zml.mjs) are generated files: the tests use
// the fake whether or not they exist.
const VENDOR = /(^|\/)lib\/vendor\/zml-(app|page)\.js$/

export async function resolve(specifier, context, nextResolve) {
  if (VENDOR.test(specifier)) {
    return { url: new URL('./zml.js', import.meta.url).href, shortCircuit: true }
  }
  if (Object.prototype.hasOwnProperty.call(FAKES, specifier)) {
    return { url: new URL('./' + FAKES[specifier], import.meta.url).href, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
