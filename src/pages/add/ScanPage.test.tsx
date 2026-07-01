import { jest } from '@jest/globals'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// `@/lib/api` transitivamente importa el cliente de Supabase, que requiere
// `import.meta.env` (no disponible bajo Jest/ts-jest) — se mockea igual que
// en ManualEntryPage.test.tsx.
jest.unstable_mockModule('@/lib/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}))

const { default: ScanPage } = await import('./ScanPage')

function renderScanPage() {
  return render(
    <MemoryRouter initialEntries={['/add/scan']}>
      <ScanPage />
    </MemoryRouter>,
  )
}

describe('ScanPage — validación de archivo (T9.11/SCAN-05)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    })
    // jsdom no implementa URL.createObjectURL; ScanPage la invoca al
    // seleccionar una imagen válida para generar la vista previa.
    URL.createObjectURL = jest.fn(() => 'blob:mock-url') as unknown as typeof URL.createObjectURL
  })

  it('muestra el mensaje de formato no soportado al seleccionar un .txt', () => {
    renderScanPage()

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['contenido'], 'ticket.txt', { type: 'text/plain' })

    fireEvent.change(input, { target: { files: [file] } })

    // El bloque de error solo se renderiza cuando `scanState === 'error'`;
    // antes del fix (T9.11/SCAN-05) el mensaje se seteaba pero nunca se
    // mostraba porque `scanState` se quedaba en 'idle'.
    expect(
      screen.getByText('Formato no soportado. Usa PNG, JPG, WEBP o PDF.'),
    ).toBeInTheDocument()
  })

  it('no muestra error al seleccionar un formato soportado (PNG)', () => {
    renderScanPage()

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['contenido'], 'ticket.png', { type: 'image/png' })

    fireEvent.change(input, { target: { files: [file] } })

    expect(
      screen.queryByText('Formato no soportado. Usa PNG, JPG, WEBP o PDF.'),
    ).not.toBeInTheDocument()
  })
})
