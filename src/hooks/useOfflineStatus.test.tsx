import { jest } from '@jest/globals'
import { act, renderHook } from '@testing-library/react'
import { useOfflineStatus } from './useOfflineStatus'

function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    value,
    configurable: true,
    writable: true,
  })
}

describe('useOfflineStatus', () => {
  afterEach(() => {
    setNavigatorOnLine(true)
  })

  it('initializes to online when navigator.onLine is true', () => {
    setNavigatorOnLine(true)

    const { result } = renderHook(() => useOfflineStatus())

    expect(result.current.isOnline).toBe(true)
  })

  it('initializes to offline when navigator.onLine is false', () => {
    setNavigatorOnLine(false)

    const { result } = renderHook(() => useOfflineStatus())

    expect(result.current.isOnline).toBe(false)
  })

  it('reacts to the offline event by setting isOnline to false', () => {
    setNavigatorOnLine(true)
    const { result } = renderHook(() => useOfflineStatus())

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(result.current.isOnline).toBe(false)
  })

  it('reacts to the online event by setting isOnline to true', () => {
    setNavigatorOnLine(false)
    const { result } = renderHook(() => useOfflineStatus())

    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    expect(result.current.isOnline).toBe(true)
  })

  it('removes its listeners on unmount so later events do not update state', () => {
    const removeSpy = jest.spyOn(window, 'removeEventListener')
    setNavigatorOnLine(true)

    const { result, unmount } = renderHook(() => useOfflineStatus())
    unmount()

    expect(removeSpy).toHaveBeenCalledWith('online', expect.any(Function))
    expect(removeSpy).toHaveBeenCalledWith('offline', expect.any(Function))

    // After unmount, dispatching an event must not change the last known value.
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current.isOnline).toBe(true)

    removeSpy.mockRestore()
  })
})
