import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import './medal.css'

export default function Medal({ icon: Icon, tier, className }: { icon: LucideIcon; tier: number | 'p'; className?: string }) {
  return (
    <span aria-hidden data-tier={tier} className={cn('medal relative grid size-12 shrink-0 place-items-center rounded-full', className)}>
      <Icon className="size-1/2" />
    </span>
  )
}
