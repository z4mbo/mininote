import { Check } from 'lucide-react'
import { Artwork } from '../workspace/Covers'
import type { ChangeSet, Edition } from './changes'

function Picture({ edition }: { edition: Edition }) {
  return edition.cover ? (
    <span className="update-art">
      <Artwork id={edition.cover} y={edition.coverY} thumb />
    </span>
  ) : (
    <>No cover</>
  )
}

export function SelectUpdates({
  set,
  selected,
  change,
}: {
  set: ChangeSet
  selected: ReadonlySet<number>
  change: (included: Set<number>) => void
}) {
  const count = set.changes.length
  if (!count)
    return (
      <div className="update-empty">
        <Check size={24} />
        <strong>Up to date</strong>
        <p>The public copy matches your note. You can still edit the copy separately.</p>
      </div>
    )
  return (
    <div className="update-choices">
      <div className="update-summary">
        <div>
          <strong>{set.before.title}</strong>
          <p>Only checked changes will go into the public copy.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            change(new Set(selected.size === count ? [] : set.changes.map((_, i) => i)))
          }
        >
          {selected.size === count ? 'Clear all' : 'Select all'}
        </button>
      </div>
      {set.changes.map((row, i) => {
        const label =
          row.kind === 'title'
            ? 'Title'
            : row.kind === 'cover'
              ? 'Cover'
              : row.before && row.after
                ? 'Edit'
                : row.after
                  ? 'Addition'
                  : 'Removal'
        return (
          <label key={i} className="update-row">
            <input
              type="checkbox"
              checked={selected.has(i)}
              onChange={() => {
                const next = new Set(selected)
                if (!next.delete(i)) next.add(i)
                change(next)
              }}
            />
            <span>
              <span className="update-kind">{label}</span>
              {row.kind === 'cover' ? (
                <span className="update-pair">
                  <Picture edition={set.before} /> → <Picture edition={set.after} />
                </span>
              ) : (
                <>
                  {row.before && (
                    <del>
                      <span aria-hidden="true">−</span>
                      {row.before.trim() || 'Blank line'}
                    </del>
                  )}
                  {row.after && (
                    <ins>
                      <span aria-hidden="true">+</span>
                      {row.after.trim() || 'Blank line'}
                    </ins>
                  )}
                </>
              )}
            </span>
          </label>
        )
      })}
    </div>
  )
}
