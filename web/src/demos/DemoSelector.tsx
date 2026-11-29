import { Dialog } from '../ui'
import { demoScenarios } from './scenarios'
import type { DemoScenario, DemoScenarioId } from './scenarioTypes'

const categoryOrder: DemoScenario['category'][] = [
  'Flagship',
  'Recovery',
  'Planning',
  'Community',
  'Institutional',
  'Resilience',
]

export function DemoSelector({
  activeId,
  busyId,
  error,
  onSelect,
  onClose,
}: {
  activeId?: DemoScenarioId
  busyId?: DemoScenarioId
  error?: string
  onSelect: (id: DemoScenarioId) => void
  onClose: () => void
}) {
  return (
    <Dialog title="Explore demos" close={onClose}>
      <p className="muted">
        Interactive SafeRoute demonstrations powered by Raasta’s planning, recovery, community moderation, and institutional engines.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="demo-list">
        {categoryOrder.map(category => {
          const items = demoScenarios.filter(item => item.category === category)
          if (!items.length) return null
          return (
            <section key={category} className="demo-group">
              <h3 className="demo-group-title">{category}</h3>
              {items.map(scenario => {
                const isActive = scenario.id === activeId
                const isBusy = scenario.id === busyId
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    className={`demo-item ${isActive ? 'demo-item-active' : ''}`}
                    disabled={Boolean(busyId)}
                    onClick={() => onSelect(scenario.id)}
                  >
                    <span className="demo-item-head">
                      <strong>{scenario.title}</strong>
                      <span className="demo-item-cta">
                        {isBusy ? 'Starting…' : isActive ? 'Restart' : 'Enter demo'}
                      </span>
                    </span>
                    <span className="muted demo-item-desc">{scenario.shortDescription}</span>
                  </button>
                )
              })}
            </section>
          )
        })}
      </div>
    </Dialog>
  )
}

export function ActiveDemoBar({
  scenario,
  onRestart,
  onSwitch,
  onExit,
}: {
  scenario: DemoScenario
  onRestart: () => void
  onSwitch: () => void
  onExit: () => void
}) {
  return (
    <aside className="active-demo-bar" aria-label="Active demonstration">
      <div className="active-demo-info">
        <span className="demo-pill">Demo</span>
        <strong>{scenario.title}</strong>
        <p className="muted">{scenario.objective}</p>
        {scenario.limitationNote && <p className="demo-limitation">{scenario.limitationNote}</p>}
      </div>
      <div className="active-demo-actions">
        <button type="button" className="demo-bar-btn" onClick={onRestart}>Restart</button>
        <button type="button" className="demo-bar-btn" onClick={onSwitch}>Switch</button>
        <button type="button" className="demo-bar-btn" onClick={onExit}>Exit</button>
      </div>
    </aside>
  )
}
