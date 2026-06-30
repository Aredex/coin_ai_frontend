import type { Tag } from '@/types/tag.types'

export const TAG_LABELS: Record<string, string> = {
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

export function getTagLabel(tag: Pick<Tag, 'name' | 'isCustom'>): string {
  if (tag.isCustom) return tag.name
  return TAG_LABELS[tag.name] ?? tag.name
}
