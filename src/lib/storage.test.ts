import { jest } from '@jest/globals'

const createInstanceMock = jest.fn(() => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}))

jest.unstable_mockModule('localforage', () => ({
  __esModule: true,
  default: { createInstance: createInstanceMock },
}))

// Importing the module triggers the module-level createInstance calls.
const { SYNC_QUEUE_KEY } = await import('./storage')

describe('storage module', () => {
  it('creates the user store instance', () => {
    expect(createInstanceMock).toHaveBeenCalledWith({ name: 'coinai_user' })
  })

  it('creates the movements store instance', () => {
    expect(createInstanceMock).toHaveBeenCalledWith({ name: 'coinai_movements' })
  })

  it('creates the tags store instance', () => {
    expect(createInstanceMock).toHaveBeenCalledWith({ name: 'coinai_tags' })
  })

  it('creates the recurring store instance', () => {
    expect(createInstanceMock).toHaveBeenCalledWith({ name: 'coinai_recurring' })
  })

  it('creates the sync store instance', () => {
    expect(createInstanceMock).toHaveBeenCalledWith({ name: 'coinai_sync' })
  })

  it('creates exactly the five expected stores', () => {
    expect(createInstanceMock).toHaveBeenCalledTimes(5)
  })

  it('exposes the sync queue key constant', () => {
    expect(SYNC_QUEUE_KEY).toBe('sync_queue')
  })
})
