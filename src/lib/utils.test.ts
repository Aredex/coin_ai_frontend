import { cn, formatCurrency } from './utils'

describe('cn', () => {
  it('merges class names correctly', () => {
    expect(cn('a', 'b')).toBe('a b')
  })

  it('deduplicates tailwind classes', () => {
    expect(cn('p-4', 'p-2')).toBe('p-2')
  })
})

describe('formatCurrency', () => {
  it('formats USD by default', () => {
    expect(formatCurrency(100)).toBe('$100.00')
  })

  it('formats other currencies', () => {
    expect(formatCurrency(50, 'EUR')).toContain('50')
  })
})
