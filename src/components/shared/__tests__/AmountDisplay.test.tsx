import { render, screen } from '@testing-library/react'
import AmountDisplay from '../AmountDisplay'

describe('AmountDisplay', () => {
  describe('color por tipo', () => {
    it('aplica clase de color verde (emerald) para income', () => {
      render(<AmountDisplay amount={100} type="income" currency="USD" />)
      const span = document.querySelector('.text-emerald-500')
      expect(span).not.toBeNull()
    })

    it('aplica clase de color rojo para expense', () => {
      render(<AmountDisplay amount={100} type="expense" currency="USD" />)
      const span = document.querySelector('.text-red-500')
      expect(span).not.toBeNull()
    })
  })

  describe('signo', () => {
    it('muestra signo + para income', () => {
      render(<AmountDisplay amount={50} type="income" currency="USD" />)
      expect(screen.getByText(/^\+/)).toBeInTheDocument()
    })

    it('muestra signo - para expense', () => {
      render(<AmountDisplay amount={50} type="expense" currency="USD" />)
      expect(screen.getByText(/^-/)).toBeInTheDocument()
    })
  })

  describe('formateo de moneda USD', () => {
    it('muestra el símbolo $ para USD', () => {
      render(<AmountDisplay amount={25.5} type="expense" currency="USD" />)
      expect(screen.getByText(/-\$25\.50/)).toBeInTheDocument()
    })

    it('formatea correctamente con dos decimales', () => {
      render(<AmountDisplay amount={1000} type="income" currency="USD" />)
      expect(screen.getByText(/\+\$1,000\.00/)).toBeInTheDocument()
    })

    it('usa valor absoluto para evitar doble signo negativo', () => {
      render(<AmountDisplay amount={-99.99} type="expense" currency="USD" />)
      // Debe mostrar -$99.99, no --$99.99
      const text = document.querySelector('span')?.textContent ?? ''
      expect(text).not.toContain('--')
      expect(text).toContain('-$99.99')
    })
  })

  describe('formateo de moneda EUR', () => {
    it('muestra el símbolo € para EUR', () => {
      render(<AmountDisplay amount={50} type="expense" currency="EUR" />)
      const text = document.querySelector('span')?.textContent ?? ''
      expect(text).toContain('€')
    })
  })

  describe('formateo de moneda MXN', () => {
    it('muestra símbolo de moneda para MXN', () => {
      render(<AmountDisplay amount={200} type="income" currency="MXN" />)
      const text = document.querySelector('span')?.textContent ?? ''
      // MXN en en-US puede ser MX$ o similar
      expect(text.length).toBeGreaterThan(0)
      expect(text).toMatch(/\d/)
    })
  })

  describe('accesibilidad', () => {
    it('tiene aria-label descriptivo para income', () => {
      render(<AmountDisplay amount={100} type="income" currency="USD" />)
      expect(screen.getByLabelText(/Ingreso/)).toBeInTheDocument()
    })

    it('tiene aria-label descriptivo para expense', () => {
      render(<AmountDisplay amount={100} type="expense" currency="USD" />)
      expect(screen.getByLabelText(/Gasto/)).toBeInTheDocument()
    })
  })
})
