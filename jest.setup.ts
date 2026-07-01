import '@testing-library/jest-dom'
import { TextEncoder, TextDecoder } from 'node:util'

// jsdom doesn't provide TextEncoder/TextDecoder, which react-router (and
// other deps) expect on the global scope. Needed by any test that renders
// through <MemoryRouter>/<Routes>.
if (typeof globalThis.TextEncoder === 'undefined') {
  globalThis.TextEncoder = TextEncoder as unknown as typeof globalThis.TextEncoder
}
if (typeof globalThis.TextDecoder === 'undefined') {
  globalThis.TextDecoder = TextDecoder as unknown as typeof globalThis.TextDecoder
}
