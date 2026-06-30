interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES = {
  sm: 'size-4 border-2',
  md: 'size-8 border-2',
  lg: 'size-12 border-4',
} as const

export default function LoadingSpinner({ size = 'md', className = '' }: LoadingSpinnerProps) {
  return (
    <div className="flex items-center justify-center" aria-label="Cargando" role="status">
      <div
        className={`${SIZE_CLASSES[size]} animate-spin rounded-full border-current border-t-transparent opacity-70 ${className}`}
      />
    </div>
  )
}
