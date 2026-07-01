import { getRecentMovements } from './getRecentMovements'
import type { Movement } from '@/types/movement.types'

function buildMovement(overrides: Partial<Movement>): Movement {
  return {
    id: overrides.id ?? 'mov-1',
    type: 'expense',
    description: 'Movimiento',
    totalAmount: 10,
    date: '2026-07-01',
    isRecurring: false,
    updatedAt: '2026-07-01T00:00:00.000Z',
    items: [],
    ...overrides,
  }
}

describe('getRecentMovements (DASH-08)', () => {
  it('orders by updatedAt instead of date when several movements share the same day', () => {
    // Arrange: mismo `date` (día), distinto `updatedAt` — el bug ordenaba por date y empataba.
    const movements: Movement[] = [
      buildMovement({ id: 'a', date: '2026-07-01', updatedAt: '2026-07-01T08:00:00.000Z' }),
      buildMovement({ id: 'b', date: '2026-07-01', updatedAt: '2026-07-01T12:00:00.000Z' }),
      buildMovement({ id: 'c', date: '2026-07-01', updatedAt: '2026-07-01T10:00:00.000Z' }),
    ]

    // Act
    const result = getRecentMovements(movements)

    // Assert: el más reciente por updatedAt va primero, no el orden de inserción.
    expect(result.map((m) => m.id)).toEqual(['b', 'c', 'a'])
  })

  it('limits the result to the given amount, keeping the most recent', () => {
    const movements: Movement[] = Array.from({ length: 8 }, (_, i) =>
      buildMovement({
        id: `mov-${i}`,
        updatedAt: new Date(2026, 6, 1, i).toISOString(),
      }),
    )

    const result = getRecentMovements(movements, 5)

    expect(result).toHaveLength(5)
    expect(result.map((m) => m.id)).toEqual(['mov-7', 'mov-6', 'mov-5', 'mov-4', 'mov-3'])
  })

  it('does not mutate the original array', () => {
    const movements: Movement[] = [
      buildMovement({ id: 'a', updatedAt: '2026-07-01T08:00:00.000Z' }),
      buildMovement({ id: 'b', updatedAt: '2026-07-01T12:00:00.000Z' }),
    ]
    const original = [...movements]

    getRecentMovements(movements)

    expect(movements).toEqual(original)
  })
})
