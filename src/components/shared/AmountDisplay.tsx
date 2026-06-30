interface AmountDisplayProps {
  amount: number
  type: 'income' | 'expense'
  currency: string
  className?: string
}

function formatAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export default function AmountDisplay({ amount, type, currency, className = '' }: AmountDisplayProps) {
  const isIncome = type === 'income'
  const colorClass = isIncome ? 'text-emerald-500' : 'text-red-500'
  const sign = isIncome ? '+' : '-'
  const formatted = formatAmount(Math.abs(amount), currency)

  return (
    <span
      className={`font-semibold tabular-nums ${colorClass} ${className}`}
      aria-label={`${isIncome ? 'Ingreso' : 'Gasto'}: ${formatted}`}
    >
      {sign}{formatted}
    </span>
  )
}
