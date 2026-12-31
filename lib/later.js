// A value that arrives on a later task.
//
// Why it exists: a page that is redrawn in the very moment it is built shows nothing. Seen in the Zepp OS Simulator
// (Balance and Active, Zepp OS 4.0): when the data replaced "Loading" before the first frame, every widget was
// created without an error and none appeared. A reply from the phone always comes later, over Bluetooth, so only
// an answer that is ready at once (the demo build's sample data) needs this.

/**
 * @param {*} value
 * @param {(run: () => void, ms: number) => any} [timer] setTimeout unless given
 * @returns {Promise<*>} settles after the current task and its microtasks, never inside them
 */
export function later(value, timer) {
  const schedule = timer || setTimeout
  return new Promise((resolve) => {
    schedule(() => resolve(value), 0)
  })
}
