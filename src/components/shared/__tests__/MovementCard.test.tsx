import { jest } from '@jest/globals'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import MovementCard from '../MovementCard'
import type { Movement } from '@/types/movement.types'

/**
 * T9.7: `formatRelativeDate` (interno de MovementCard) debía mostrar
 * "Hace -N días" para fechas futuras (diffDays negativo caía en la misma
 * rama que las fechas pasadas). Estos tests fijan el comportamiento correcto
 * tanto para el pasado (ya existente) como para el futuro (fix nuevo):
 * "Mañana", "En N días" (2-6 días) y "En N meses" (más lejos).
 *
 * Las fechas se calculan relativas a `hoy` en tiempo de test (en vez de
 * strings fijos) para no depender de la fecha en que corre la suite.
 */

function daysFromToday(offsetDays: number): string {
  const now = new Date()
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, 12, 0, 0)
  return target.toISOString()
}

function buildMovement(overrides: Partial<Movement> = {}): Movement {
  return {
    id: 'movement-1',
    type: 'expense',
    description: 'Café',
    totalAmount: 10,
    date: daysFromToday(0),
    isRecurring: false,
    updatedAt: daysFromToday(0),
    items: [],
    ...overrides,
  }
}

function renderCard(movement: Movement) {
  return render(
    <MemoryRouter>
      <MovementCard movement={movement} />
    </MemoryRouter>,
  )
}

describe('MovementCard — formatRelativeDate', () => {
  describe('fechas pasadas y hoy (comportamiento preexistente)', () => {
    it('muestra "Hoy" para la fecha de hoy', () => {
      renderCard(buildMovement({ date: daysFromToday(0) }))
      expect(screen.getByText('Hoy')).toBeInTheDocument()
    })

    it('muestra "Ayer" para la fecha de ayer', () => {
      renderCard(buildMovement({ date: daysFromToday(-1) }))
      expect(screen.getByText('Ayer')).toBeInTheDocument()
    })

    it('muestra "Hace N días" para fechas dentro de la última semana', () => {
      renderCard(buildMovement({ date: daysFromToday(-3) }))
      expect(screen.getByText('Hace 3 días')).toBeInTheDocument()
    })

    it('muestra la fecha absoluta para fechas de más de una semana atrás', () => {
      renderCard(buildMovement({ date: daysFromToday(-30) }))
      // No debe caer en "Hace N días" ni mostrar un número sin sentido.
      expect(screen.queryByText(/^Hace -?\d+ días$/)).not.toBeInTheDocument()
    })
  })

  describe('fechas futuras (T9.7 — fix)', () => {
    it('muestra "Mañana" para la fecha de mañana', () => {
      renderCard(buildMovement({ date: daysFromToday(1) }))
      expect(screen.getByText('Mañana')).toBeInTheDocument()
    })

    it('muestra "En N días" para fechas futuras dentro de la próxima semana', () => {
      renderCard(buildMovement({ date: daysFromToday(3) }))
      expect(screen.getByText('En 3 días')).toBeInTheDocument()
    })

    it('nunca muestra un número de días negativo', () => {
      renderCard(buildMovement({ date: daysFromToday(6) }))
      expect(screen.queryByText(/Hace -\d+ días/)).not.toBeInTheDocument()
    })

    it('muestra "En N meses" para fechas futuras más lejanas', () => {
      renderCard(buildMovement({ date: daysFromToday(60) }))
      expect(screen.getByText(/^En \d+ meses$/)).toBeInTheDocument()
    })

    it('usa singular "En 1 mes" cuando corresponde', () => {
      renderCard(buildMovement({ date: daysFromToday(30) }))
      expect(screen.getByText('En 1 mes')).toBeInTheDocument()
    })
  })
})

describe('MovementCard — interacción', () => {
  it('llama a onClick cuando se provee, en vez de navegar', () => {
    const onClick = jest.fn()
    render(
      <MemoryRouter>
        <MovementCard movement={buildMovement()} onClick={onClick} />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('navega a /history/:id cuando no se provee onClick', () => {
    const movement = buildMovement({ id: 'movement-42' })
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<MovementCard movement={movement} />} />
          <Route path="/history/:id" element={<div>Detalle mock</div>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('Detalle mock')).toBeInTheDocument()
  })
})
