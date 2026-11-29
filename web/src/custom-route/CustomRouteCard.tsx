import { Pencil, Route, TriangleAlert } from 'lucide-react'
import { Button, distanceLabel } from '../ui'
import type { CustomRouteAssessment } from './customRouteTypes'

export interface CustomRouteCardProps {
  route: CustomRouteAssessment
  selected?: boolean
  onSelect: () => void
  onEdit: () => void
}

export function CustomRouteCard({ route, selected = false, onSelect, onEdit }: CustomRouteCardProps) {
  const { safetySummary } = route
  const concernText = safetySummary.avgConcernScore !== null
    ? `${safetySummary.avgConcernScore}/100 (max ${safetySummary.maxConcernScore})`
    : 'Insufficient sector data'

  const showInsufficientWarning =
    route.insufficientDataSectorsCount > 0
    || safetySummary.confidenceLabel === 'INSUFFICIENT'
    || safetySummary.confidenceLabel === 'LOW'

  return (
    <article
      className={`route-card ${selected ? 'route-card-selected' : ''}`}
      aria-label="Custom Route comparison card"
    >
      <div className="stage-stack compact">
        <div className="route-title">
          <div>
            <div className="si-meta-pills">
              <span className="tag">User-defined</span>
              <span className={`tag ${route.isRoadNetworkValidated ? 'report-verified' : 'report-unverified'}`}>
                {route.isRoadNetworkValidated ? 'Road-snapped' : 'Manually drawn, unverified path'}
              </span>
            </div>
            <h3 className="inline-icon-title" style={{ marginTop: 6 }}>
              <Route size={17} aria-hidden />
              Custom Route
            </h3>
          </div>
          <span className="route-price">
            <strong>
              {route.estimatedDurationMin !== null
                ? `${route.estimatedDurationMin} min (walk est.)`
                : 'Duration unverified'}
            </strong>
            <span className="muted">No fare estimate</span>
          </span>
        </div>

        <p className="muted">
          {distanceLabel(route.totalDistanceM)} · {route.waypoints.length} custom {route.waypoints.length === 1 ? 'waypoint' : 'waypoints'}
          {' · '}Confidence: {safetySummary.confidenceLabel}
        </p>

        <p className="route-reason">
          Observed concern: {concernText}
        </p>

        <p className="muted">
          Nearby facilities: {safetySummary.nearbyPoliceCount} police · {route.nearbyHospitalCount} hospitals
          {' · '}Active moderated concerns: {route.activeModeratedConcernsCount}
        </p>

        {showInsufficientWarning && (
          <p className="warning">
            Includes {route.insufficientDataSectorsCount} insufficient-data sector{route.insufficientDataSectorsCount === 1 ? '' : 's'} — absence of data does not imply safety.
          </p>
        )}

        {route.warnings.length > 0 && (
          <ul className="cautions">
            {route.warnings.map((warning, index) => (
              <li key={index}>
                <TriangleAlert size={16} aria-hidden />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="inline-actions">
          <Button variant="outline" onClick={onEdit}>
            <Pencil size={15} aria-hidden />
            Edit
          </Button>
          <Button
            variant={selected ? 'primary' : 'outline'}
            aria-pressed={Boolean(selected)}
            onClick={onSelect}
          >
            Compare
          </Button>
        </div>
      </div>
    </article>
  )
}
