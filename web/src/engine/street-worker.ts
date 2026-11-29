import graphUrl from '@raasta-assets/street_graph.bin?url'
import { StreetGraph } from './street-graph'
import { StreetRouting } from './street-routing'
import type { StreetRequest, StreetResponse } from './street-types'

let routing: Promise<StreetRouting> | undefined

function getRouting(): Promise<StreetRouting> {
  routing ??= fetch(graphUrl, { signal: AbortSignal.timeout(8_000) })
    .then(response => {
      if (!response.ok) throw new Error('Street graph unavailable')
      return response.arrayBuffer()
    })
    .then(binary => new StreetRouting(StreetGraph.read(binary)))
    .catch(error => {
      routing = undefined
      throw error
    })
  return routing
}

self.addEventListener('message', (event: MessageEvent<StreetRequest & { id: number }>) => {
  const request = event.data
  void getRouting().then(model => {
    switch (request.type) {
      case 'journey': return model.analyse(request.journey, request.compare)
      case 'places': return model.nearby(request.at, request.minute)
      case 'activity': return { spots: model.activity(request.minute) }
      case 'custom-path': return model.snapCustomPath(request.waypoints, request.minute, request.mode, request.anchorLastToPoint)
    }
  }).catch(() => null).then(result => {
    const response: StreetResponse = { id: request.id, result }
    self.postMessage(response)
  })
})
