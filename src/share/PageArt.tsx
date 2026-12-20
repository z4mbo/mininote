import { Check } from 'lucide-react'
import { collection, coverUrl, washes } from '../core/catalog'
import { Dialog } from '../ui'
import '../workspace/covers.css'

function Paint({ id, thumb, y }: { id: string; thumb?: boolean; y?: number }) {
  const path = coverUrl(id, thumb)
  if (path)
    return (
      <img
        src={path}
        alt=""
        decoding="async"
        loading={thumb ? 'lazy' : 'eager'}
        style={y !== undefined ? { objectPosition: '50% ' + y + '%' } : undefined}
      />
    )
  return washes.some((w) => w.id === id) ? (
    <div className={'wash-pigment color-' + id}>
      <i />
      <b />
    </div>
  ) : null
}
export function PageArt({ id, y }: { id: string; y?: number }) {
  if (!collection.some((c) => c.id === id)) return null
  return (
    <div className={'note-cover wash-cover ' + id} aria-hidden="true">
      <Paint id={id} y={y} />
    </div>
  )
}
export function ArtDialog({
  id,
  close,
  choose,
}: {
  id?: string
  close: () => void
  choose: (id?: string) => void
}) {
  return (
    <Dialog title="Page cover" className="shared-art" close={close}>
      {id && (
        <button className="button quiet" onClick={() => choose()}>
          Remove cover
        </button>
      )}
      <div className="covers-grid">
        {collection.map((n) => (
          <button
            type="button"
            className="cover-tile"
            key={n.id}
            aria-pressed={id === n.id}
            title={n.label + (n.artist ? ' · ' + n.artist : '')}
            onClick={() => choose(n.id)}
          >
            <Paint id={n.id} thumb />
            <span>{n.label}</span>
            {id === n.id && (
              <i>
                <Check size={14} />
              </i>
            )}
          </button>
        ))}
      </div>
    </Dialog>
  )
}
