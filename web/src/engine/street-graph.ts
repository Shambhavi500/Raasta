import { distanceM } from './geo'
import type { LatLon } from './model'
import { placeKinds } from './street-types'

export type TravelMode = 'WALK' | 'DRIVE'

export interface Street {
  a: number
  b: number
  lengthM: number
  roadClass: number
  flags: number
  openByHour: Uint8Array
  allDay: number
  lateHelp: number
  transit: number
  cameras: number
  via: LatLon[]
}

interface ActivityPoint {
  at: LatLon
  hourMask: number
  kind: typeof placeKinds[number]
}

const cellSize = 0.003
const cellKey = (x: number, y: number) => `${x},${y}`

export function allows(street: Street, mode: TravelMode): boolean {
  return (street.flags & (mode === 'WALK' ? 1 : 2)) !== 0
}

export class StreetGraph {
  readonly edges: number[][]
  private readonly grid = new Map<string, number[]>()

  constructor(
    readonly nodes: LatLon[],
    readonly streets: Street[],
    readonly places: ActivityPoint[],
  ) {
    this.edges = nodes.map(() => [])
    for (const [index, street] of streets.entries()) {
      this.edges[street.a].push(index)
      this.edges[street.b].push(index)
    }
    for (const [id, point] of nodes.entries()) {
      const key = cellKey(Math.floor(point.lon / cellSize), Math.floor(point.lat / cellSize))
      const cell = this.grid.get(key)
      if (cell) cell.push(id)
      else this.grid.set(key, [id])
    }
  }

  nearestNode(at: LatLon, mode: TravelMode): number | undefined {
    return this.nearestNodes(at, mode, 300, 1)[0]
  }

  nearestNodes(at: LatLon, mode: TravelMode, maxDistanceM = 600, limit = 4): number[] {
    const cx = Math.floor(at.lon / cellSize)
    const cy = Math.floor(at.lat / cellSize)
    const cellSpan = Math.max(1, Math.ceil((maxDistanceM / 111_320) / cellSize))
    const candidates: { node: number; metres: number }[] = []
    for (let dx = -cellSpan; dx <= cellSpan; dx++) {
      for (let dy = -cellSpan; dy <= cellSpan; dy++) {
        for (const node of this.grid.get(cellKey(cx + dx, cy + dy)) ?? []) {
          const metres = distanceM(at, this.nodes[node])
          if (metres < maxDistanceM && this.edges[node].some(edge => allows(this.streets[edge], mode))) {
            candidates.push({ node, metres })
          }
        }
      }
    }
    candidates.sort((a, b) => a.metres - b.metres)
    return candidates.slice(0, limit).map(c => c.node)
  }

  static read(buffer: ArrayBuffer): StreetGraph {
    const data = new DataView(buffer)
    let offset = 0
    function int() {
      const value = data.getInt32(offset)
      offset += 4
      return value
    }
    function short() {
      const value = data.getUint16(offset)
      offset += 2
      return value
    }
    function float() {
      const value = data.getFloat32(offset)
      offset += 4
      return value
    }
    function byte() {
      return data.getUint8(offset++)
    }
    function bytes(length: number) {
      const value = new Uint8Array(buffer, offset, length)
      offset += length
      return value
    }
    function coordinates(): LatLon {
      return { lat: int() / 1_000_000, lon: int() / 1_000_000 }
    }
    function records<T>(count: number, minSize: number, read: () => T): T[] {
      if (count < 0 || count > (data.byteLength - offset) / minSize) throw new Error('Invalid street graph record count')
      return Array.from({ length: count }, read)
    }

    const decode = new TextDecoder()
    if (decode.decode(bytes(4)) !== 'RSG2') throw new Error('Invalid street graph header')
    const metadata = JSON.parse(decode.decode(bytes(short()))) as { classes: string[] }
    if (!Array.isArray(metadata.classes) || metadata.classes.length !== 10) throw new Error('Unknown street graph road classes')
    const nodes = records(int(), 8, coordinates)
    const streets = records(int(), 44, () => {
      const a = int()
      const b = int()
      const lengthM = float()
      const roadClass = byte()
      const flags = byte()
      const openByHour = bytes(24)
      const allDay = byte()
      const lateHelp = byte()
      const transit = byte()
      const cameras = byte()
      const via = records(short(), 8, coordinates)
      if (!nodes[a] || !nodes[b] || roadClass >= 10 || !Number.isFinite(lengthM) || lengthM < 0) {
        throw new Error('Invalid street graph edge')
      }
      return { a, b, lengthM, roadClass, flags, openByHour, allDay, lateHelp, transit, cameras, via }
    })
    const places = records(int(), 13, () => {
      const at = coordinates()
      const hourMask = int()
      const kind = placeKinds[byte()]
      if (!kind) throw new Error('Unknown street graph place kind')
      return { at, hourMask, kind }
    })
    return new StreetGraph(nodes, streets, places)
  }
}

interface Entry {
  cost: number
  node: number
}

class MinHeap {
  private readonly entries: Entry[] = []

  get size() { return this.entries.length }

  push(entry: Entry) {
    const entries = this.entries
    let index = entries.length
    entries.push(entry)
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (entries[parent].cost <= entry.cost) break
      entries[index] = entries[parent]
      index = parent
    }
    entries[index] = entry
  }

  pop(): Entry {
    const entries = this.entries
    const top = entries[0]
    const last = entries.pop()!
    if (!entries.length) return top
    let index = 0
    for (;;) {
      let child = 2 * index + 1
      if (child >= entries.length) break
      if (child + 1 < entries.length && entries[child + 1].cost < entries[child].cost) child++
      if (entries[child].cost >= last.cost) break
      entries[index] = entries[child]
      index = child
    }
    entries[index] = last
    return top
  }
}

export interface StreetPath {
  nodes: number[]
  streets: number[]
}

export function route(graph: StreetGraph, from: number, to: number, mode: TravelMode, weight: (street: Street) => number): StreetPath | null {
  const best = new Float64Array(graph.nodes.length).fill(Infinity)
  best[from] = 0
  const visited = new Uint8Array(graph.nodes.length)
  const parentEdge = new Int32Array(graph.nodes.length).fill(-1)
  const queue = new MinHeap()
  queue.push({ cost: 0, node: from })
  while (queue.size) {
    const { node, cost } = queue.pop()
    if (visited[node]) continue
    visited[node] = 1
    if (node === to) break
    for (const edge of graph.edges[node]) {
      const street = graph.streets[edge]
      if (!allows(street, mode) || (mode === 'DRIVE' && (street.flags & 4) !== 0 && node !== street.a)) continue
      const neighbor = node === street.a ? street.b : street.a
      const next = cost + weight(street)
      if (next >= best[neighbor]) continue
      best[neighbor] = next
      parentEdge[neighbor] = edge
      queue.push({ cost: next, node: neighbor })
    }
  }
  if (!visited[to]) return null
  const nodes = [to]
  const streets: number[] = []
  let current = to
  while (current !== from) {
    const edge = parentEdge[current]
    const street = graph.streets[edge]
    current = current === street.a ? street.b : street.a
    streets.push(edge)
    nodes.push(current)
  }
  return { nodes: nodes.reverse(), streets: streets.reverse() }
}
