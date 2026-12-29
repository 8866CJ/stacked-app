import {
  Award, Banknote, CalendarDays, ChefHat, CircleCheckBig, Dumbbell, Egg, Flag, Flame, Medal, PiggyBank, Scale, Shapes, Star, Target, Trophy, Utensils, Weight,
  type LucideIcon,
} from 'lucide-react'

/** By badge id */
export const BADGE_ICONS: Record<string, LucideIcon> = {
  sessions: Dumbbell,
  records: Trophy,
  volume: Weight,
  moves: Shapes,
  streak: Flame,
  meals: Utensils,
  fullday: CircleCheckBig,
  protein: Egg,
  planner: CalendarDays,
  cook: ChefHat,
  budget: Target,
  checkins: Banknote,
  saver: PiggyBank,
  weighins: Scale,
  challenges: Medal,
}

export const iconFor = (kind: 'badge' | 'challenge' | 'level' | 'many', id: string): LucideIcon =>
  kind === 'level' ? Star : kind === 'challenge' ? Flag : kind === 'many' ? Trophy : (BADGE_ICONS[id] ?? Award)
