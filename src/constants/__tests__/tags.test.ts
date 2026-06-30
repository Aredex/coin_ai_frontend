import { TAG_LABELS, getTagLabel } from '../tags'
import type { Tag } from '@/types/tag.types'

function makeTag(overrides: Partial<Tag>): Tag {
  return {
    id: 'tag-1',
    name: 'food',
    icon: 'UtensilsCrossed',
    isCustom: false,
    categoryBudget: 0,
    updatedAt: '2026-06-30T00:00:00.000Z',
    ...overrides,
  }
}

describe('TAG_LABELS', () => {
  it('contiene exactamente los 20 tags del sistema', () => {
    expect(Object.keys(TAG_LABELS)).toHaveLength(20)
  })

  it('cada tag tiene un label en español', () => {
    for (const label of Object.values(TAG_LABELS)) {
      expect(typeof label).toBe('string')
      expect(label.length).toBeGreaterThan(0)
    }
  })
})

describe('getTagLabel', () => {
  it('retorna el label en español para un tag del sistema (food → Comida)', () => {
    const tag = makeTag({ name: 'food', isCustom: false })
    expect(getTagLabel(tag)).toBe('Comida')
  })

  it('retorna el label en español para transport → Transporte', () => {
    const tag = makeTag({ name: 'transport', isCustom: false })
    expect(getTagLabel(tag)).toBe('Transporte')
  })

  it('retorna el name directamente si el tag es custom (isCustom: true)', () => {
    const tag = makeTag({ name: 'Mis gastos de ocio', isCustom: true })
    expect(getTagLabel(tag)).toBe('Mis gastos de ocio')
  })

  it('retorna el name original como fallback si el key del sistema no existe en TAG_LABELS', () => {
    const tag = makeTag({ name: 'unknown_key_xyz', isCustom: false })
    expect(getTagLabel(tag)).toBe('unknown_key_xyz')
  })

  it('retorna el name directo para custom tag aunque coincida con una key del sistema', () => {
    // Un tag custom llamado 'food' debe mostrar 'food', no 'Comida'
    const tag = makeTag({ name: 'food', isCustom: true })
    expect(getTagLabel(tag)).toBe('food')
  })

  it('todos los 20 tags del sistema tienen su label correcto', () => {
    const expectedLabels: Record<string, string> = {
      food: 'Comida',
      transport: 'Transporte',
      health: 'Salud',
      entertainment: 'Ocio',
      home: 'Hogar',
      clothing: 'Ropa',
      education: 'Educación',
      travel: 'Viajes',
      pets: 'Mascotas',
      gym: 'Gimnasio',
      restaurants: 'Restaurantes',
      subscriptions: 'Suscripciones',
      pharmacy: 'Farmacia',
      technology: 'Tecnología',
      beauty: 'Belleza',
      work: 'Trabajo',
      savings: 'Ahorro',
      family: 'Familia',
      gifts: 'Regalos',
      utilities: 'Servicios',
    }

    for (const [key, label] of Object.entries(expectedLabels)) {
      const tag = makeTag({ name: key, isCustom: false })
      expect(getTagLabel(tag)).toBe(label)
    }
  })
})
