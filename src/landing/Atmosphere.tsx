export function Atmosphere({ evening = false }: { evening?: boolean }) {
  return (
    <div aria-hidden="true" className={'scene ' + (evening ? 'evening' : 'morning')}>
      <div className="painting">
        <picture>
          <source media="(max-width: 760px)" srcSet="/site/lake.webp" />
          <img
            src="/hero.webp"
            alt=""
            width={1961}
            height={802}
            fetchPriority={evening ? 'low' : 'high'}
          />
        </picture>
      </div>
    </div>
  )
}
