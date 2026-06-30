import { QUERY_KEYS } from './queryKeys'

describe('QUERY_KEYS', () => {
  it('exposes the user key as ["user"]', () => {
    expect(QUERY_KEYS.user).toEqual(['user'])
  })

  it('exposes the tags key as ["tags"]', () => {
    expect(QUERY_KEYS.tags).toEqual(['tags'])
  })

  it('exposes the movements key as ["movements"]', () => {
    expect(QUERY_KEYS.movements).toEqual(['movements'])
  })

  it('builds a scoped movement key with the given id', () => {
    expect(QUERY_KEYS.movement('abc')).toEqual(['movements', 'abc'])
  })

  it('returns equivalent tuples for the static keys (stable values)', () => {
    expect(QUERY_KEYS.user).toEqual(['user'])
    // The static tuples are defined once: the same reference is returned.
    expect(QUERY_KEYS.user).toBe(QUERY_KEYS.user)
    expect(QUERY_KEYS.movements).toBe(QUERY_KEYS.movements)
  })

  it('produces equal-by-value keys for the same movement id', () => {
    expect(QUERY_KEYS.movement('xyz')).toEqual(QUERY_KEYS.movement('xyz'))
  })

  it('produces different keys for different movement ids', () => {
    expect(QUERY_KEYS.movement('a')).not.toEqual(QUERY_KEYS.movement('b'))
  })
})
