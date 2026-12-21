import { useEffect, useRef } from 'react'
import { paintLandscape } from './landscape'

export function Atmosphere({ evening = false }: { evening?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const art = useRef<HTMLImageElement>(null)
  useEffect(() => paintLandscape(canvas.current!, art.current!, evening), [evening])
  return (
    <div aria-hidden="true" className={'scene ' + (evening ? 'evening' : 'morning')}>
      <div className="painting">
        <picture>
          <source media="(max-width: 760px)" srcSet="/site/lake.webp" />
          <img
            ref={art}
            src="/hero.webp"
            alt=""
            width={1961}
            height={802}
            fetchPriority={evening ? 'low' : 'high'}
          />
        </picture>
        <canvas ref={canvas} className="atmosphere" />
      </div>
    </div>
  )
}
