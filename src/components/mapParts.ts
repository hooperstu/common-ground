/** What every mode's map shares: the street basemap, fitting to points, and pins. */
import { useRef } from 'react'
import type { Marker, StyleSpecification } from 'maplibre-gl'
import { CONFIG } from '../config'
import type { MapInstance, Theme } from '../vendor/noodle'

/** Dark turns the tiles' light and dark round, and their hues back, so roads and names stay readable. */
export const basemap = (theme: Theme): StyleSpecification => ({
  version: 8,
  sources: { osm: { type: 'raster', tiles: [CONFIG.tileUrl], tileSize: 256, maxzoom: 19, attribution: CONFIG.tileAttribution } },
  layers: [{
    id: 'osm', type: 'raster', source: 'osm',
    paint: theme === 'dark' ? { 'raster-brightness-min': 0.9, 'raster-brightness-max': 0.08, 'raster-hue-rotate': 180, 'raster-saturation': -0.4 } : {},
  }],
})

type Bounds = [[number, number], [number, number]]
export const boundsOf = (points: [number, number][]): Bounds => {
  const x = points.map((p) => p[0]), y = points.map((p) => p[1])
  return [[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]]
}
export const move = () => ({ padding: 48, maxZoom: 12, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 })

type Pin = { marker: Marker; el: HTMLElement }
export const PIN = 'flex items-center justify-center rounded-full font-semibold shadow-elevation-2'

/** Keeps one marker per key, made on first sight and removed when it is no longer listed. */
export function usePins() {
  const pins = useRef(new Map<string, Pin>())
  return {
    clear: () => { pins.current.forEach((p) => p.marker.remove()); pins.current.clear() },
    sync(map: MapInstance, make: typeof Marker, list: { key: string; lat: number; lng: number; create: (el: HTMLElement) => void; update: (el: HTMLElement) => void; onMoved?: (lat: number, lng: number) => void }[]) {
      const live = new Set(list.map((p) => p.key))
      for (const [key, pin] of pins.current) if (!live.has(key)) { pin.marker.remove(); pins.current.delete(key) }
      for (const p of list) {
        let pin = pins.current.get(p.key)
        if (!pin) {
          const el = document.createElement('div')
          p.create(el)
          const marker = new make({ element: el, draggable: !!p.onMoved }).setLngLat([p.lng, p.lat]).addTo(map)
          if (p.onMoved) marker.on('dragend', () => { const at = marker.getLngLat(); p.onMoved!(at.lat, at.lng) })
          pin = { marker, el }
          pins.current.set(p.key, pin)
        }
        pin.marker.setLngLat([p.lng, p.lat])
        p.update(pin.el)
      }
    },
  }
}
