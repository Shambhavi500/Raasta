import { Component, lazy, Suspense, type PropsWithChildren } from 'react'
import type { GeometryClassification } from './engine'
import './map.css'

export interface MapPoint {
  lat: number
  lon: number
}

export interface MapPath {
  points: MapPoint[]
  mode: string
  classification?: GeometryClassification
  sourceId?: string
  approximate?: boolean
  faded?: boolean
}

export interface MapPin {
  point: MapPoint
  label: string
  kind: 'origin' | 'destination' | 'stop' | 'progress' | 'nearby' | 'waypoint'
  color?: string
  badge?: string | number
}

export interface MapPanelProps {
  paths?: MapPath[]
  pins?: MapPin[]
  progress?: MapPoint
  fitToPaths?: boolean
  focusPoints?: MapPoint[]
  preserveViewport?: boolean
  streetContext?: { minute: number }
  simulateOfflineTiles?: boolean
  drawingMode?: boolean
  onMapClick?: (point: MapPoint) => void
  className?: string
}

const LeafletMap = lazy(() => import('./LeafletMap'))

function MapPlaceholder({ message }: { message: string }) {
  return <section className="raasta-map raasta-map-placeholder" aria-label="Journey map">
    <p role="status">{message}</p>
  </section>
}

class MapBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed
      ? <MapPlaceholder message="Interactive map unavailable. You can still use the journey instructions." />
      : this.props.children
  }
}

export default function MapPanel(props: MapPanelProps) {
  return <MapBoundary>
    <Suspense fallback={<MapPlaceholder message="Loading map…" />}>
      <LeafletMap {...props} />
    </Suspense>
  </MapBoundary>
}
