import { jest } from '@jest/globals'
import { act, render, screen } from '@testing-library/react'

const useOfflineStatusMock = jest.fn()

jest.unstable_mockModule('@/hooks/useOfflineStatus', () => ({
  useOfflineStatus: useOfflineStatusMock,
}))

const { default: OfflineBanner } = await import('./OfflineBanner')

describe('OfflineBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('renders nothing when online from the start', () => {
    useOfflineStatusMock.mockReturnValue({ isOnline: true })

    render(<OfflineBanner />)

    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows the offline message when offline', () => {
    useOfflineStatusMock.mockReturnValue({ isOnline: false })

    render(<OfflineBanner />)

    const banner = screen.getByRole('status')
    expect(banner).toHaveTextContent(/sin conexión/i)
  })

  it('shows the restored message briefly when coming back online, then hides it', () => {
    jest.useFakeTimers()
    try {
      useOfflineStatusMock.mockReturnValue({ isOnline: false })
      const { rerender } = render(<OfflineBanner />)
      expect(screen.getByRole('status')).toHaveTextContent(/sin conexión/i)

      // Transition offline -> online.
      useOfflineStatusMock.mockReturnValue({ isOnline: true })
      act(() => {
        rerender(<OfflineBanner />)
      })

      expect(screen.getByRole('status')).toHaveTextContent(/conexión restaurada/i)

      // After the timeout, the banner disappears.
      act(() => {
        jest.advanceTimersByTime(2000)
      })

      expect(screen.queryByRole('status')).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('cancels the pending restored timer if it goes offline again before it expires', () => {
    jest.useFakeTimers()
    try {
      // offline -> online starts the 2s "restored" timer.
      useOfflineStatusMock.mockReturnValue({ isOnline: false })
      const { rerender } = render(<OfflineBanner />)

      useOfflineStatusMock.mockReturnValue({ isOnline: true })
      act(() => {
        rerender(<OfflineBanner />)
      })
      expect(screen.getByRole('status')).toHaveTextContent(/conexión restaurada/i)

      // Goes offline again before the timer fires: clears it and shows offline.
      useOfflineStatusMock.mockReturnValue({ isOnline: false })
      act(() => {
        rerender(<OfflineBanner />)
      })
      expect(screen.getByRole('status')).toHaveTextContent(/sin conexión/i)

      // The previously scheduled timer must not flip the banner back to hidden.
      act(() => {
        jest.advanceTimersByTime(2000)
      })
      expect(screen.getByRole('status')).toHaveTextContent(/sin conexión/i)
    } finally {
      jest.useRealTimers()
    }
  })

  it('clears the pending timer on unmount without throwing', () => {
    jest.useFakeTimers()
    try {
      useOfflineStatusMock.mockReturnValue({ isOnline: false })
      const { rerender, unmount } = render(<OfflineBanner />)

      // Trigger the restored timer, then unmount while it is still pending.
      useOfflineStatusMock.mockReturnValue({ isOnline: true })
      act(() => {
        rerender(<OfflineBanner />)
      })

      expect(() => unmount()).not.toThrow()
    } finally {
      jest.useRealTimers()
    }
  })
})
