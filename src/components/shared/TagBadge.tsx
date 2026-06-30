import type { ComponentType, SVGProps } from 'react'
import * as LucideIcons from 'lucide-react'
import { cn } from '@/lib/utils'
import { getTagLabel } from '@/constants/tags'
import type { Tag } from '@/types/tag.types'

// Acepta Tag completo o shape mínima (p.ej. ItemTag desde un movimiento)
type TagLike = Pick<Tag, 'id' | 'name' | 'icon'> & { isCustom?: boolean }

interface TagBadgeProps {
  tag: TagLike
  selected?: boolean
  size?: 'sm' | 'md'
  onClick?: () => void
}

type LucideIconComponent = ComponentType<SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }>

function resolveIcon(iconName: string): LucideIconComponent | undefined {
  return (LucideIcons as Record<string, unknown>)[iconName] as LucideIconComponent | undefined
}

export default function TagBadge({ tag, selected = false, size = 'md', onClick }: TagBadgeProps) {
  const Icon = resolveIcon(tag.icon)
  const label = getTagLabel({ name: tag.name, isCustom: tag.isCustom ?? false })
  const isInteractive = onClick !== undefined

  const baseClasses = cn(
    'inline-flex items-center gap-1 rounded-full border font-medium transition-colors',
    size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm',
    selected
      ? 'border-primary bg-primary text-primary-foreground'
      : 'border-border bg-muted text-muted-foreground hover:border-primary/50 hover:text-foreground',
    isInteractive && 'cursor-pointer select-none',
  )

  const iconSize = size === 'sm' ? 10 : 12

  const content = (
    <>
      {Icon && (
        <Icon
          width={iconSize}
          height={iconSize}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </>
  )

  if (isInteractive) {
    return (
      <button
        type="button"
        className={baseClasses}
        onClick={onClick}
        aria-pressed={selected}
        aria-label={label}
      >
        {content}
      </button>
    )
  }

  return (
    <span className={baseClasses} aria-label={label}>
      {content}
    </span>
  )
}
