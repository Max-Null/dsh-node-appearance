/** Smoke-test the actual browser factory across a same-page plugin upgrade. */
import assert from 'node:assert/strict'

const styles = new Map()
globalThis.document = {
  createElement: () => ({ dataset: {}, textContent: '' }),
  querySelector: selector => styles.get(selector) ?? null,
  head: {
    appendChild(tag) {
      const key = `style[data-plugin-css=${JSON.stringify(tag.dataset.pluginCss)}]`
      assert(!styles.has(key), `Duplicate style: ${key}`)
      styles.set(key, tag)
    },
  },
}

let factory
globalThis.window = { __ModuleLoader__: { load: entry => { factory = entry.factory } } }
await import('../lib/client.js')
// Styling happens at factory load; no React components need to mount.
const load = () => factory(() => ({}))
load()
assert(styles.has('style[data-plugin-css="@max-null/dsh-node-appearance/ask-card.module.css"]'))
const expected = new Map()
for (const [key, tag] of styles) {
  assert(tag.textContent.length > 0, `Empty style: ${key}`)
  expected.set(key, tag.textContent)
  tag.textContent = '.old_hash { display: none }'
}
load()
load()
for (const [key, css] of expected) assert.equal(styles.get(key).textContent, css, `Stale style: ${key}`)
