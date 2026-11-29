import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, Minus, Plus, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MapPath } from '../MapPanel'
import type { PublicConcernReport } from '../safety-platform/types'
import { corridorAreas, getCategoryMeta } from '../safety-platform/categories'
import { haversineMetres, type AssessedSegment, type EmergencyFacility, type TimeBucket } from './service'

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

class SmoothHeatmapLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null
  private offscreen: HTMLCanvasElement | null = null
  private segments: AssessedSegment[] = []

  setSegments(segments: AssessedSegment[]) {
    this.segments = segments
    this.redraw()
  }

  onAdd(map: L.Map): this {
    const pane = map.getPane('heatmapPane') ?? map.getPanes().overlayPane
    const canvas = document.createElement('canvas')
    canvas.className = 'si-smooth-heatmap leaflet-zoom-hide'
    pane.appendChild(canvas)
    this.canvas = canvas
    this.offscreen = document.createElement('canvas')
    map.on('moveend zoomend resize viewreset', this.redraw, this)
    this.redraw()
    return this
  }

  onRemove(map: L.Map): this {
    map.off('moveend zoomend resize viewreset', this.redraw, this)
    this.canvas?.remove()
    this.canvas = null
    this.offscreen = null
    return this
  }

  redraw = () => {
    const map = this._map
    const canvas = this.canvas
    const offscreen = this.offscreen
    if (!map || !canvas || !offscreen) return

    const size = map.getSize()
    if (size.x <= 0 || size.y <= 0) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const topLeft = map.containerPointToLayerPoint([0, 0])
    L.DomUtil.setPosition(canvas, topLeft)

    canvas.width = Math.round(size.x * dpr)
    canvas.height = Math.round(size.y * dpr)
    canvas.style.width = `${size.x}px`
    canvas.style.height = `${size.y}px`

    offscreen.width = canvas.width
    offscreen.height = canvas.height

    const ctx = canvas.getContext('2d')
    const offCtx = offscreen.getContext('2d')
    if (!ctx || !offCtx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    offCtx.clearRect(0, 0, offscreen.width, offscreen.height)
    if (!this.segments.length) return

    const center = map.getCenter()
    const p1 = map.latLngToContainerPoint(center)
    const p2 = map.latLngToContainerPoint([center.lat + 720 / 111_320, center.lng])
    const radiusPx = Math.max(22, Math.abs(p1.y - p2.y)) * dpr

    offCtx.save()
    if ('filter' in offCtx) {
      offCtx.filter = `blur(${Math.round(Math.max(6, radiusPx * 0.22))}px)`
    }
    for (const seg of this.segments) {
      const pt = map.latLngToContainerPoint([seg.center.lat, seg.center.lon])
      const x = pt.x * dpr
      const y = pt.y * dpr
      if (x < -radiusPx || x > offscreen.width + radiusPx || y < -radiusPx || y > offscreen.height + radiusPx) {
        continue
      }
      const [r, g, b] = hexToRgb(seg.assessment.color)
      const grad = offCtx.createRadialGradient(x, y, 0, x, y, radiusPx)
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.52)`)
      grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.28)`)
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
      offCtx.fillStyle = grad
      offCtx.beginPath()
      offCtx.arc(x, y, radiusPx, 0, Math.PI * 2)
      offCtx.fill()
    }
    offCtx.restore()

    ctx.save()
    ctx.globalAlpha = 0.78
    ctx.drawImage(offscreen, 0, 0)
    ctx.restore()
  }
}

export type SafetyLayerId =
  | 'heatmap'
  | 'crime'
  | 'lighting'
  | 'police'
  | 'emergency'
  | 'community'
  | 'pedestrian'
  | 'route'

export type SafetyLayerState = Record<SafetyLayerId, boolean>

export const defaultSafetyLayers: SafetyLayerState = {
  heatmap: true,
  crime: false,
  lighting: false,
  police: true,
  emergency: true,
  community: true,
  pedestrian: false,
  route: true,
}

const MODE_COLORS: Record<string, string> = {
  WALK: '#F4F4F0',
  BUS: '#F59E0B',
  METRO: '#38BDF8',
  AUTO: '#10B981',
}

interface SafetyMapProps {
  segments: AssessedSegment[]
  facilities: EmergencyFacility[]
  pedestrianSegments: Array<{ id: string; roadClass: string; lengthM: number; points: [number, number][] }>
  concerns: PublicConcernReport[]
  layers: SafetyLayerState
  timeBucket: TimeBucket
  selectedSegmentId?: string
  onSelectSegment: (segment: AssessedSegment) => void
  routePaths?: MapPath[]
  focusPoint?: { lat: number; lon: number; label?: string } | null
  simulateOfflineTiles?: boolean
}

function clusterPoints<T extends { lat: number; lon: number }>(
  items: T[],
  zoom: number,
): Array<{ lat: number; lon: number; items: T[] }> {
  if (zoom >= 15 || items.length <= 24) {
    return items.map(item => ({ lat: item.lat, lon: item.lon, items: [item] }))
  }
  const gridDeg = zoom <= 11 ? 0.02 : zoom === 12 ? 0.012 : zoom === 13 ? 0.007 : 0.004
  const buckets = new Map<string, T[]>()
  for (const item of items) {
    const key = `${Math.floor(item.lat / gridDeg)},${Math.floor(item.lon / gridDeg)}`
    const list = buckets.get(key)
    if (list) list.push(item)
    else buckets.set(key, [item])
  }
  return [...buckets.values()].map(group => ({
    lat: group.reduce((s, g) => s + g.lat, 0) / group.length,
    lon: group.reduce((s, g) => s + g.lon, 0) / group.length,
    items: group,
  }))
}

export function SafetyMap({
  segments,
  facilities,
  pedestrianSegments,
  concerns,
  layers,
  selectedSegmentId,
  onSelectSegment,
  routePaths = [],
  focusPoint,
  simulateOfflineTiles = false,
}: SafetyMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const canvasRef = useRef<L.Canvas | null>(null)
  const heatmapLayerRef = useRef<SmoothHeatmapLayer | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const onSelectRef = useRef(onSelectSegment)
  onSelectRef.current = onSelectSegment

  const [zoom, setZoom] = useState(12)
  const [boundsBox, setBoundsBox] = useState<{ s: number; w: number; n: number; e: number } | null>(null)
  const [tiles, setTiles] = useState<'loading' | 'ready' | 'unavailable'>(simulateOfflineTiles ? 'unavailable' : 'loading')
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null)
  const [locStatus, setLocStatus] = useState('')
  const [syntheticCrimeData, setSyntheticCrimeData] = useState<{ zones: Array<{ lat: number; lon: number; radiusM: number; intensity: number; name: string }> } | null>(null)

  const fitCorridor = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    map.fitBounds([[18.498, 73.802], [18.565, 73.962]], { padding: [24, 24], maxZoom: 14, animate: false })
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const map = L.map(el, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 10,
      maxZoom: 18,
    }).setView([18.532, 73.882], 12)
    mapRef.current = map
    const heatmapPane = map.createPane('heatmapPane')
    heatmapPane.style.zIndex = '380'
    heatmapPane.style.pointerEvents = 'none'
    canvasRef.current = L.canvas({ padding: 0.25 })
    heatmapLayerRef.current = new SmoothHeatmapLayer().addTo(map)
    layerGroupRef.current = L.layerGroup().addTo(map)

    const syncViewport = () => {
      setZoom(map.getZoom())
      const b = map.getBounds()
      setBoundsBox({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() })
    }
    map.on('zoomend', syncViewport)
    map.on('moveend', syncViewport)
    syncViewport()

    const observer = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        map.invalidateSize({ animate: false, pan: false })
      }
    })
    observer.observe(el)

    return () => {
      observer.disconnect()
      map.off()
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (tileLayerRef.current) {
      tileLayerRef.current.off()
      map.removeLayer(tileLayerRef.current)
      tileLayerRef.current = null
    }
    if (simulateOfflineTiles) {
      setTiles('unavailable')
      return
    }
    const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      keepBuffer: 1,
      updateWhenIdle: true,
      referrerPolicy: 'strict-origin-when-cross-origin',
    })
    tileLayerRef.current = tileLayer
    let loaded = false
    const timer = window.setTimeout(() => {
      if (!loaded) setTiles('unavailable')
    }, 4500)
    tileLayer.on('tileload', () => {
      loaded = true
      setTiles('ready')
    })
    tileLayer.on('load', () => {
      window.clearTimeout(timer)
      setTiles(loaded ? 'ready' : 'unavailable')
    })
    tileLayer.addTo(map)
    return () => {
      window.clearTimeout(timer)
      tileLayer.off()
      if (mapRef.current) mapRef.current.removeLayer(tileLayer)
    }
  }, [simulateOfflineTiles])

  useEffect(() => {
    if (!layers.crime || syntheticCrimeData) return
    void import('@raasta-assets/crime_zones.json').then(mod => {
      const data = mod.default as unknown as { demo?: boolean; zones: Array<{ lat: number; lon: number; radiusM: number; intensity: number; name: string }> }
      if (data?.demo) setSyntheticCrimeData({ zones: data.zones })
    }).catch(() => undefined)
  }, [layers.crime, syntheticCrimeData])

  useEffect(() => {
    if (!focusPoint || !mapRef.current) return
    mapRef.current.setView([focusPoint.lat, focusPoint.lon], Math.max(mapRef.current.getZoom(), 14), { animate: true })
  }, [focusPoint])

  const visibleSegments = useMemo(() => {
    if (!boundsBox) return segments
    const pad = 0.015
    return segments.filter(s =>
      s.center.lat >= boundsBox.s - pad && s.center.lat <= boundsBox.n + pad
      && s.center.lon >= boundsBox.w - pad && s.center.lon <= boundsBox.e + pad,
    )
  }, [boundsBox, segments])

  useEffect(() => {
    const heatLayer = heatmapLayerRef.current
    if (!heatLayer) return
    heatLayer.setSegments(layers.heatmap ? visibleSegments : [])
  }, [layers.heatmap, visibleSegments])

  useEffect(() => {
    const group = layerGroupRef.current
    const renderer = canvasRef.current
    if (!group || !renderer) return
    group.clearLayers()

    // 1. Smooth heatmap hit targets & selected sector ring (visual gradient rendered on SmoothHeatmapLayer)
    if (layers.heatmap) {
      for (const seg of visibleSegments) {
        const isSelected = seg.id === selectedSegmentId
        const hit = L.circle([seg.center.lat, seg.center.lon], {
          renderer,
          radius: isSelected ? 340 : 300,
          color: isSelected ? '#D4F639' : seg.assessment.color,
          weight: isSelected ? 2.5 : 0,
          stroke: isSelected,
          dashArray: isSelected ? '6 4' : undefined,
          fillColor: seg.assessment.color,
          fillOpacity: isSelected ? 0.14 : 0.005,
        })
        hit.bindTooltip(
          `${seg.name} · ${seg.assessment.assessmentLabel}${seg.assessment.indicatorScore !== null ? ` (${seg.assessment.indicatorScore}/100)` : ''}`,
          { sticky: true },
        )
        hit.on('click', () => onSelectRef.current(seg))
        hit.addTo(group)
      }
    }

    // 2. Pedestrian infrastructure layer
    if (layers.pedestrian) {
      for (const ped of pedestrianSegments) {
        if (boundsBox) {
          const [lat, lon] = ped.points[0]
          if (lat < boundsBox.s - 0.01 || lat > boundsBox.n + 0.01 || lon < boundsBox.w - 0.01 || lon > boundsBox.e + 0.01) continue
        }
        L.polyline(ped.points, {
          renderer,
          color: '#38BDF8',
          weight: zoom >= 14 ? 2.5 : 1.5,
          opacity: 0.72,
          interactive: false,
        }).addTo(group)
      }
    }

    // 3. Street lighting coverage proxy indicator (explicitly distinguishes missing OSM lit tags)
    if (layers.lighting) {
      for (const seg of visibleSegments) {
        const hasActivity = seg.metrics.lateHelpSegments > 0 || seg.metrics.nightOpenPois >= 2
        L.circleMarker([seg.center.lat, seg.center.lon], {
          renderer,
          radius: zoom >= 14 ? 6 : 4,
          color: hasActivity ? '#FACC15' : '#6B7280',
          weight: 1.2,
          fillColor: hasActivity ? '#FACC15' : '#6B7280',
          fillOpacity: hasActivity ? 0.5 : 0.2,
        })
          .bindTooltip(
            hasActivity
              ? `${seg.name}: Late-evening open venues / help points mapped (OSM lit tags unmapped)`
              : `${seg.name}: OSM street lighting tags unmapped (not assumed unlit)`,
          )
          .addTo(group)
      }
    }

    // 4. Historical crime context / labelled synthetic demo overlay
    if (layers.crime && syntheticCrimeData) {
      for (const zone of syntheticCrimeData.zones) {
        L.circle([zone.lat, zone.lon], {
          renderer,
          radius: zone.radiusM,
          color: '#F87171',
          weight: 1,
          dashArray: '4 4',
          fillColor: '#DC2626',
          fillOpacity: 0.22,
        })
          .bindTooltip(`${zone.name} (Synthetic demo overlay — not real crime statistics)`)
          .addTo(group)
      }
    }

    // 5. Police stations
    if (layers.police) {
      const police = facilities.filter(f => f.kind === 'police')
      for (const cluster of clusterPoints(police, zoom)) {
        const count = cluster.items.length
        const html = count > 1
          ? `<span class="si-cluster si-cluster-police" title="${count} mapped police stations">P·${count}</span>`
          : `<span class="si-pin si-pin-police" title="${cluster.items[0].name}">P</span>`
        const marker = L.marker([cluster.lat, cluster.lon], {
          icon: L.divIcon({ className: 'raasta-marker', html, iconSize: [26, 26] }),
        })
        marker.bindTooltip(count > 1 ? `${count} mapped police facilities (zoom in)` : `${cluster.items[0].name} (OSM)`)
        if (count > 1 && mapRef.current) {
          marker.on('click', () => mapRef.current?.setView([cluster.lat, cluster.lon], zoom + 2))
        }
        marker.addTo(group)
      }
    }

    // 6. Hospitals & emergency clinics (clustered)
    if (layers.emergency) {
      const medical = facilities.filter(f => f.kind === 'hospital' || f.kind === 'clinic')
      for (const cluster of clusterPoints(medical, zoom)) {
        const count = cluster.items.length
        const html = count > 1
          ? `<span class="si-cluster si-cluster-med">+${count}</span>`
          : `<span class="si-pin si-pin-med">H</span>`
        const marker = L.marker([cluster.lat, cluster.lon], {
          icon: L.divIcon({ className: 'raasta-marker', html, iconSize: [24, 24] }),
        })
        marker.bindTooltip(count > 1 ? `${count} mapped hospitals/clinics (zoom in)` : `${cluster.items[0].name} (OSM)`)
        if (count > 1 && mapRef.current) {
          marker.on('click', () => mapRef.current?.setView([cluster.lat, cluster.lon], zoom + 2))
        }
        marker.addTo(group)
      }
    }

    // 7. Community safety observations
    if (layers.community) {
      for (const report of concerns) {
        if (report.status === 'REJECTED' || report.status === 'EXPIRED') continue
        const area = corridorAreas.find(a => a.id === report.areaId)
        if (!area) continue
        const meta = getCategoryMeta(report.category)
        const lat = meta.sensitive ? area.lat : (report.approxLat ?? area.lat)
        const lon = meta.sensitive ? area.lon : (report.approxLon ?? area.lon)
        const isUnverified = report.status === 'AWAITING_REVIEW' || report.status === 'CORROBORATION_REQUESTED' || report.status === 'SUBMITTED'
        const isResolved = report.status === 'RESOLVED'
        const color = isResolved ? '#10B981' : isUnverified ? '#A3A6AD' : '#F59E0B'
        const badge = isResolved ? 'Resolved' : isUnverified ? 'Unverified community' : 'Moderated report'
        L.circleMarker([lat, lon], {
          radius: meta.sensitive ? 14 : 8,
          color,
          weight: 2,
          dashArray: meta.sensitive ? '3 3' : undefined,
          fillColor: color,
          fillOpacity: meta.sensitive ? 0.16 : 0.55,
        })
          .bindTooltip(`${meta.defaultLabel} · ${area.label} (${badge})`)
          .addTo(group)
      }
    }

    // 8. User's selected route overlay
    if (layers.route && routePaths.length > 0) {
      for (const p of routePaths) {
        if (p.points.length < 2) continue
        const coords = p.points.map(pt => [pt.lat, pt.lon] as L.LatLngTuple)
        L.polyline(coords, { color: '#151618', weight: 7, opacity: 0.85, interactive: false }).addTo(group)
        L.polyline(coords, {
          color: MODE_COLORS[p.mode.toUpperCase()] ?? '#D4F639',
          weight: 4,
          opacity: 0.96,
          dashArray: p.mode.toUpperCase() === 'WALK' ? '2 6' : undefined,
          interactive: false,
        }).addTo(group)
      }
    }

    // Opt-in current location marker
    if (userLocation) {
      L.circleMarker([userLocation.lat, userLocation.lon], {
        radius: 8,
        color: '#D4F639',
        weight: 2.5,
        fillColor: '#38BDF8',
        fillOpacity: 0.9,
      }).bindTooltip('Your approximate location').addTo(group)
    }
  }, [boundsBox, concerns, facilities, layers, pedestrianSegments, routePaths, selectedSegmentId, syntheticCrimeData, userLocation, visibleSegments, zoom])

  function requestMyLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocStatus('Location lookup is unavailable in this browser.')
      return
    }
    setLocStatus('Requesting location permission…')
    navigator.geolocation.getCurrentPosition(
      pos => {
        const pt = { lat: pos.coords.latitude, lon: pos.coords.longitude }
        setUserLocation(pt)
        setLocStatus('Centered on your device location (never stored or transmitted).')
        mapRef.current?.setView([pt.lat, pt.lon], 14)
      },
      () => {
        setLocStatus('Location permission declined or unavailable.')
      },
      { enableHighAccuracy: false, timeout: 6000 },
    )
  }

  return (
    <section className="raasta-map si-map" aria-label="Interactive Safety Intelligence Map">
      <div className="raasta-map-canvas" ref={containerRef} />
      <div className="raasta-map-controls">
        <button type="button" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}><Plus aria-hidden /></button>
        <button type="button" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}><Minus aria-hidden /></button>
        <button type="button" aria-label="Center on my location" title="Use my location (opt-in)" onClick={requestMyLocation}>
          <LocateFixed aria-hidden />
        </button>
        <button type="button" aria-label="Fit Pune corridor" title="Fit Pune corridor" onClick={fitCorridor}>
          <RotateCcw aria-hidden />
        </button>
      </div>
      <div className="raasta-map-foot">
        {locStatus && <p role="status">{locStatus}</p>}
        {tiles === 'unavailable' && (
          <p role="status">
            {simulateOfflineTiles ? 'Simulated network failure · Using bundled geospatial grid' : 'Map tiles unavailable · Vector safety grid active'}
          </p>
        )}
        {layers.heatmap && visibleSegments.length === 0 && (
          <p role="status">Pan to Pune corridor ({Math.round(haversineMetres(18.532, 73.882, 18.5529, 73.9478) / 1000)} km)</p>
        )}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          © OpenStreetMap contributors
        </a>
      </div>
    </section>
  )
}
