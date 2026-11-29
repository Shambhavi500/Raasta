import { useCallback, useEffect, useRef, useState } from 'react'
import { LocateFixed, Minus, Plus, RotateCcw } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { MapPanelProps, MapPath, MapPin, MapPoint } from './MapPanel'
import { activityHeatSpots } from './engine'

const colors: Record<string, string> = {
  WALK: '#F4F4F0',
  BUS: '#F59E0B',
  METRO: '#38BDF8',
  AUTO: '#10B981',
  CUSTOM: '#D4F639',
  CUSTOM_UNVERIFIED: '#F59E0B',
  ALTERNATE: '#A3A6AD',
}

const point = ({ lat, lon }: MapPoint): L.LatLngTuple => [lat, lon]

function pinMarker({ point: location, kind, label, color, badge }: MapPin, caption = false) {
  const dot = document.createElement('span')
  dot.className = 'raasta-map-dot raasta-map-dot--' + kind
  if (color) dot.style.setProperty('--pin-color', color)
  if (badge !== undefined) dot.textContent = String(badge)
  const size = kind === 'progress' || kind === 'waypoint' ? 22 : kind === 'stop' ? 18 : 22
  const marker = L.marker(point(location), {
    icon: L.divIcon({ className: 'raasta-marker', html: dot, iconSize: [size, size] }),
    title: label,
    alt: label,
    keyboard: kind !== 'progress',
    interactive: kind !== 'progress',
    zIndexOffset: kind === 'progress' ? 1000 : kind === 'origin' || kind === 'destination' ? 600 : kind === 'waypoint' ? 580 : kind === 'nearby' ? 550 : 200,
  })
  const tooltip = document.createElement('span')
  tooltip.textContent = caption ? label.split(',')[0] : label
  if (kind !== 'progress') marker.bindTooltip(tooltip, {
    direction: 'top',
    offset: [0, -10],
    permanent: caption,
    className: caption ? 'raasta-map-caption' : '',
  })
  return marker
}

function lineWeights(zoom: number, faded: boolean, approximate: boolean) {
  if (faded) return { inner: zoom <= 11 ? 2.5 : 3, outer: zoom <= 11 ? 4 : 5 }
  if (approximate) return { inner: 3, outer: 5.5 }
  if (zoom <= 11) return { inner: 3.5, outer: 6 }
  if (zoom >= 14) return { inner: 5, outer: 8 }
  return { inner: 4.5, outer: 7.5 }
}

const noPaths: MapPath[] = []
const noPins: MapPin[] = []

export default function LeafletMap({
  paths = noPaths, pins = noPins, progress, fitToPaths, focusPoints, preserveViewport = false, streetContext, simulateOfflineTiles = false, drawingMode = false, onMapClick, className,
}: MapPanelProps) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const onMapClickRef = useRef(onMapClick)
  onMapClickRef.current = onMapClick
  const overlays = useRef<L.LayerGroup | null>(null)
  const contextLayers = useRef<L.LayerGroup | null>(null)
  const activityRenderer = useRef<L.Canvas | null>(null)
  const position = useRef<L.Marker | null>(null)
  const area = useRef<L.LatLngBounds | null>(null)
  const lastArea = useRef('')
  const needsFit = useRef(true)
  const fitting = useRef(false)
  const userPanned = useRef(false)
  const tileLayer = useRef<L.TileLayer | null>(null)
  const [tiles, setTiles] = useState<'loading' | 'ready' | 'unavailable'>(simulateOfflineTiles ? 'unavailable' : 'loading')
  const [zoomLevel, setZoomLevel] = useState(12)
  const [needsRecenter, setNeedsRecenter] = useState(false)
  const [showActivity, setShowActivity] = useState(false)
  const [showSynthetic, setShowSynthetic] = useState(false)
  const [activityStatus, setActivityStatus] = useState('')
  const [syntheticStatus, setSyntheticStatus] = useState('')
  const minute = streetContext?.minute
  const hasProgress = Boolean(progress)

  const fit = useCallback((force = false) => {
    const el = container.current
    if (!map.current || !el || el.clientWidth === 0 || el.clientHeight === 0) {
      needsFit.current = true
      return
    }
    if (userPanned.current && !force) return
    needsFit.current = false
    fitting.current = true
    try {
      if (area.current?.isValid()) {
        const boundsOptions: L.FitBoundsOptions = el.clientHeight < 280
          ? { paddingTopLeft: [24, 24], paddingBottomRight: [64, 68], maxZoom: 15, animate: false }
          : { padding: [44, 36], maxZoom: 15, animate: false }
        map.current.fitBounds(area.current, boundsOptions)
      } else {
        map.current.setView([18.548, 73.894], 12, { animate: false })
      }
      if (force) {
        userPanned.current = false
        setNeedsRecenter(false)
      }
    } finally {
      window.setTimeout(() => { fitting.current = false }, 50)
    }
  }, [])

  useEffect(() => {
    if (!container.current) return
    const instance = L.map(container.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: false,
      minZoom: 5,
      maxZoom: 19,
    }).setView([18.548, 73.894], 12)
    map.current = instance
    instance.createPane('street-context').style.zIndex = '390'
    contextLayers.current = L.layerGroup().addTo(instance)
    activityRenderer.current = L.canvas({ pane: 'street-context', padding: 0.2 })
    overlays.current = L.layerGroup().addTo(instance)
    position.current = null
    lastArea.current = ''

    const markUserPan = () => {
      if (!fitting.current) {
        userPanned.current = true
        setNeedsRecenter(true)
      }
    }
    instance.on('dragstart', markUserPan)
    instance.on('zoomstart', markUserPan)
    instance.on('zoomend', () => setZoomLevel(instance.getZoom()))
    instance.on('click', (event: L.LeafletMouseEvent) => {
      onMapClickRef.current?.({ lat: event.latlng.lat, lon: event.latlng.lng })
    })

    const observer = new ResizeObserver(() => {
      const el = container.current
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) return
      instance.invalidateSize({ animate: false, pan: false })
      if (needsFit.current) fit()
    })
    observer.observe(container.current)

    return () => {
      observer.disconnect()
      instance.off()
      instance.remove()
      map.current = null
      tileLayer.current = null
    }
  }, [fit])

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    if (tileLayer.current) {
      tileLayer.current.off()
      instance.removeLayer(tileLayer.current)
      tileLayer.current = null
    }
    if (simulateOfflineTiles) {
      setTiles('unavailable')
      return
    }
    const tilesLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      keepBuffer: 1,
      updateWhenIdle: true,
      referrerPolicy: 'strict-origin-when-cross-origin',
    })
    tileLayer.current = tilesLayer
    let timer = 0
    let loaded = false
    function startLoading() {
      loaded = false
      setTiles('loading')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!loaded) setTiles('unavailable')
      }, 4500)
    }
    tilesLayer.on('loading', startLoading)
    tilesLayer.on('tileload', () => {
      loaded = true
      setTiles('ready')
    })
    tilesLayer.on('load', () => {
      window.clearTimeout(timer)
      setTiles(loaded ? 'ready' : 'unavailable')
    })
    tilesLayer.addTo(instance)
    return () => {
      window.clearTimeout(timer)
      tilesLayer.off()
      if (map.current) map.current.removeLayer(tilesLayer)
      tileLayer.current = null
    }
  }, [simulateOfflineTiles])

  useEffect(() => {
    const layer = overlays.current
    const el = container.current
    if (!layer) return
    layer.clearLayers()
    const bounds = L.latLngBounds([])
    const hasActive = paths.some(path => !path.faded && path.points.length >= 2)
    const ordered = [
      ...paths.filter(path => path.faded),
      ...paths.filter(path => !path.faded),
    ]
    for (const path of ordered) {
      if (path.points.length < 2) continue
      const points = path.points.map(point)
      if (!hasActive || !path.faded) {
        for (const coordinate of points) bounds.extend(coordinate)
      }
      const isWalk = path.mode.toUpperCase() === 'WALK'
      const dashArray = path.approximate ? '10 8' : isWalk ? '2 7' : undefined
      const { inner, outer } = lineWeights(zoomLevel, Boolean(path.faded), Boolean(path.approximate))
      L.polyline(points, {
        color: '#151618',
        weight: outer,
        opacity: path.faded ? 0.42 : 0.9,
        dashArray,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(layer)
      L.polyline(points, {
        color: path.faded ? '#8E929B' : colors[path.mode.toUpperCase()] ?? colors.WALK,
        weight: inner,
        opacity: path.faded ? 0.5 : 0.98,
        dashArray,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(layer)
    }
    const fitPins = !fitToPaths || !bounds.isValid()
    const showCaptions = Boolean(!fitToPaths && paths.length > 0 && zoomLevel >= 12 && el && el.clientWidth >= 420 && el.clientHeight >= 280)
    for (const pin of pins) {
      if (fitPins) bounds.extend(point(pin.point))
      const caption = showCaptions && (pin.kind === 'origin' || pin.kind === 'destination')
      pinMarker(pin, caption).addTo(layer)
    }
    const target = focusPoints?.length ? L.latLngBounds(focusPoints.map(point)) : bounds
    area.current = target
    const key = target.isValid() ? target.toBBoxString() : 'corridor'
    if (lastArea.current !== key) {
      const isInitialFit = lastArea.current === ''
      lastArea.current = key
      if ((!preserveViewport || isInitialFit) && (!hasProgress || !userPanned.current)) fit()
    }
  }, [paths, pins, fitToPaths, focusPoints, preserveViewport, zoomLevel, hasProgress, fit])

  useEffect(() => {
    const context = contextLayers.current
    const renderer = activityRenderer.current
    if (!context || !renderer || !showActivity || minute === undefined) return
    const layer = L.layerGroup().addTo(context)
    let live = true
    setActivityStatus('Checking mapped activity…')
    void activityHeatSpots(minute).then(spots => {
      if (!live) return
      for (const spot of spots) {
        L.circle(point(spot.at), {
          renderer,
          radius: spot.radiusM,
          fillColor: '#22D3EE',
          fillOpacity: spot.intensity,
          stroke: false,
          interactive: false,
        }).addTo(layer)
      }
      setActivityStatus(spots.length ? 'Blue areas show estimated open places.' : 'No estimated open places.')
    }).catch(() => {
      if (live) setActivityStatus('Mapped activity unavailable.')
    })
    return () => { live = false; context.removeLayer(layer) }
  }, [minute, showActivity])

  useEffect(() => {
    const context = contextLayers.current
    if (!context || !showSynthetic || minute === undefined) return
    const layer = L.layerGroup().addTo(context)
    let live = true
    setSyntheticStatus('Loading synthetic demo zones…')
    void import('@raasta-assets/crime_zones.json').then(({ default: data }) => {
      if (!live) return
      if (data.demo !== true) {
        setSyntheticStatus('Synthetic demo zones unavailable.')
        return
      }
      for (const zone of data.zones) {
        L.circle(point(zone), {
          pane: 'street-context',
          radius: zone.radiusM,
          fillOpacity: 0.55,
          fillColor: zone.intensity >= 0.75 ? '#DC2626' : zone.intensity >= 0.5 ? '#F59E0B' : '#EAB308',
          stroke: false,
          interactive: false,
        }).addTo(layer)
      }
      setSyntheticStatus('Synthetic crime zones contain generated values. They never affect routing.')
    }).catch(() => {
      if (live) setSyntheticStatus('Synthetic demo zones unavailable.')
    })
    return () => { live = false; context.removeLayer(layer) }
  }, [minute, showSynthetic])

  useEffect(() => {
    if (!map.current) return
    if (!progress) {
      position.current?.remove()
      position.current = null
      return
    }
    if (position.current) {
      position.current.setLatLng(point(progress))
    } else {
      position.current = pinMarker({ point: progress, label: 'Simulated rider', kind: 'progress' }).addTo(map.current)
    }
  }, [progress])

  return (
    <section className={['raasta-map', drawingMode ? 'raasta-map--drawing' : '', className].filter(Boolean).join(' ')} aria-label="Journey map">
      <div className="raasta-map-canvas" ref={container} />
      {streetContext && <details className="raasta-map-layers">
        <summary>Map layers</summary>
        <fieldset>
          <legend>Street context</legend>
          <label><input type="checkbox" checked={showActivity} onChange={event => setShowActivity(event.target.checked)} /> Estimated mapped activity</label>
          {showActivity && <p role="status">{activityStatus}</p>}
          <label><input type="checkbox" checked={showSynthetic} onChange={event => setShowSynthetic(event.target.checked)} /> Synthetic crime demo layer</label>
          {showSynthetic && <p role="status">{syntheticStatus}</p>}
        </fieldset>
      </details>}
      <div className="raasta-map-controls">
        <button type="button" aria-label="Zoom in" onClick={() => map.current?.zoomIn()}><Plus aria-hidden /></button>
        <button type="button" aria-label="Zoom out" onClick={() => map.current?.zoomOut()}><Minus aria-hidden /></button>
        <button type="button" className={needsRecenter ? 'raasta-recenter-active' : undefined}
          title={needsRecenter ? 'Recenter journey map' : 'Fit journey map'}
          aria-label="Fit journey map" onClick={() => fit(true)}><LocateFixed aria-hidden /></button>
      </div>
      <div className="raasta-map-foot">
        {tiles === 'loading' && <p role="status">Loading map tiles…</p>}
        {tiles === 'unavailable' && (
          <div className="raasta-map-offline">
            <p role="status">{simulateOfflineTiles ? 'Simulated network failure · Using bundled routes' : 'Map tiles unavailable'}</p>
            {!simulateOfflineTiles && <button type="button" aria-label="Retry map tiles" onClick={() => tileLayer.current?.redraw()}>
              <RotateCcw size={16} aria-hidden />
            </button>}
          </div>
        )}
        {paths.some((path) => path.approximate && path.points.some((pt, i) => i > 0 && (pt.lat !== path.points[0].lat || pt.lon !== path.points[0].lon))) && <p>Long dashes show schematic segments</p>}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          © OpenStreetMap contributors
        </a>
      </div>
    </section>
  )
}
