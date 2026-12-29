import { Award } from 'lucide-react'

export type TaskMedal = 1 | 2 | 3 | null | undefined

const MEDAL_STYLES: Record<1 | 2 | 3, { label: string; badgeClass: string; numberText: string }> = {
  1: {
    label: 'Order I miejsca (Złoty)',
    badgeClass:
      'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 border-amber-300 dark:border-amber-700',
    numberText: '1',
  },
  2: {
    label: 'Order II miejsca (Srebrny)',
    badgeClass:
      'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 border-slate-300 dark:border-slate-500',
    numberText: '2',
  },
  3: {
    label: 'Order III miejsca (Brązowy)',
    badgeClass:
      'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-700',
    numberText: '3',
  },
}

interface UserMedalProps {
  medal?: number | null
  size?: 'sm' | 'md'
}

export default function UserMedal({ medal, size = 'sm' }: UserMedalProps) {
  if (medal !== 1 && medal !== 2 && medal !== 3) return null
  const style = MEDAL_STYLES[medal]

  return (
    <span
      title={style.label}
      aria-label={style.label}
      className={`inline-flex items-center gap-0.5 rounded-full border font-extrabold shrink-0 align-middle ${style.badgeClass} ${
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-xs leading-none'
      }`}
    >
      <Award size={size === 'sm' ? 11 : 13} className="shrink-0" />
      <span>{style.numberText}</span>
    </span>
  )
}
