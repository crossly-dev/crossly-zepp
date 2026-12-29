// Runs an async function over a list with a small concurrency limit.

/**
 * @param {Array} items
 * @param {number} limit how many run at once (at least 1)
 * @param {(item: any, index: number, stop: () => void) => Promise<any>} worker call `stop()` to start no more items
 * @returns {Promise<Array>} results in input order; items never started are `undefined`
 */
export function mapLimit(items, limit, worker) {
  const results = new Array(items.length).fill(undefined)
  const width = Math.max(1, Math.min(limit, items.length))
  let next = 0
  let stopped = false
  const stop = () => {
    stopped = true
  }

  async function run() {
    while (!stopped && next < items.length) {
      const index = next++
      try {
        results[index] = await worker(items[index], index, stop)
      } catch (e) {
        results[index] = undefined
      }
    }
  }

  const runners = []
  for (let i = 0; i < width; i++) runners.push(run())
  return Promise.all(runners).then(() => results)
}
