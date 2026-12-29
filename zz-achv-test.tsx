import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './src/index.css'
import AchievementsCard from './src/achievements/AchievementsCard'
import UnlockPopup from './src/achievements/UnlockPopup'
import { openAchievements } from './src/achievements/store'
import { api } from './src/lib/api'
import { Button } from './src/components/ui/button'
import { Sheet } from './src/components/ui/kit'

function T() {
  const [sheet, setSheet] = useState(false)
  return (
    <div className="mx-auto grid max-w-lg gap-6 p-4">
      <h1 className="type-title">Good morning, CJ</h1>
      <div className="grid gap-3 rounded-xl bg-accent p-5 text-accent-foreground"><h2 className="type-heading text-foreground">Next up card</h2><Button className="h-12" onClick={() => api('/api/food/eaten', { method: 'PUT', body: {} })}>I ate this</Button></div>
      <AchievementsCard onOpen={openAchievements} />
      <Button variant="outline" onClick={() => setSheet(true)}>Open other sheet</Button>
      <input aria-label="note" className="h-11 rounded-lg border px-2" />
      {sheet && <Sheet title="Other" onClose={() => setSheet(false)}>hi</Sheet>}
      <UnlockPopup />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<StrictMode><T /></StrictMode>)
