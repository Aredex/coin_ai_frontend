export const QUERY_KEYS = {
  user: ['user'] as const,
  tags: ['tags'] as const,
  movements: ['movements'] as const,
  movement: (id: string) => ['movements', id] as const,
} as const
