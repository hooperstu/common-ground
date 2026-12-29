/**
 * Video: a recorded video from the app's own origin (training, a walkthrough)
 * in the browser's own player, so captions, keyboard control, picture in
 * picture and screen reader support all work. Captions are a WebVTT file;
 * give them whenever the video has speech (WCAG 1.2.2).
 *
 *   <Video src="/docs/videos/v03.mp4" captions="/docs/videos/v03.vtt" label="Training video 3: publish a report" />
 *
 * Only same-origin (or relative) and blob: sources play: an air-gapped app
 * never streams from elsewhere, and a strict CSP media-src would block it.
 */
import clsx from 'clsx'

export type VideoCaptions = { src: string; language?: string; label?: string }

const SAME_ORIGIN = /^(\/(?!\/)|\.{1,2}\/|blob:)/
/** Captions may also be inline WebVTT text (a data: URL): it can't run anything or load anything. */
const CAPTION_SRC = /^(\/(?!\/)|\.{1,2}\/|blob:|data:text\/vtt[;,])/

export function Video({ src, captions, label, poster, aspect = 'video', className }: {
  /** The video file: a path on this origin, or a blob: URL. */
  src: string
  /** A WebVTT captions file (or several languages): same origin, blob:, or inline as a data:text/vtt URL. The first is on by default. */
  captions?: string | VideoCaptions | VideoCaptions[]
  /** Accessible name: what the video is ("Training video 3: publish a report"). */
  label: string
  /** A still shown before it plays (same origin). */
  poster?: string
  /** Box shape while it loads: video 16:9 (default), square, or auto (the file's own). */
  aspect?: 'video' | 'square' | 'auto'
  /** Layout only. */
  className?: string
}) {
  const tracks: VideoCaptions[] = captions === undefined ? [] : typeof captions === 'string' ? [{ src: captions }] : Array.isArray(captions) ? captions : [captions]
  if (!SAME_ORIGIN.test(src)) {
    if (import.meta.env?.DEV) console.warn(`Noodle Video: "${src}" is not on this origin and won't be played.`)
    return null
  }
  return (
    <video
      controls
      preload="metadata"
      src={src}
      poster={poster && SAME_ORIGIN.test(poster) ? poster : undefined}
      aria-label={label}
      className={clsx('block w-full bg-surface-0', aspect === 'video' && 'aspect-video', aspect === 'square' && 'aspect-square', className)}
    >
      {tracks.filter((t) => CAPTION_SRC.test(t.src)).map((t, i) => (
        <track key={t.src} kind="captions" src={t.src} srcLang={t.language ?? 'en'} label={t.label ?? 'English'} default={i === 0} />
      ))}
    </video>
  )
}
