import type { ReactNode } from 'react'
import './bookmark.css'

export function BookmarkArt({ children }: { children: ReactNode }) {
  return (
    <div className="quote-ribbon" aria-hidden="true">
      <div>{children}</div>
      <svg viewBox="0 0 46 60" fill="none" stroke="var(--accent)" strokeWidth="1.5">
        <path d="M22 49C39 33 4 25 14 9C24-5 41 17 24 46M21 45C38 34 8 24 16 11C24-1 35 17 23 43" />
        <path d="M18 45Q23 39 29 44M19 48Q24 42 28 46" />
      </svg>
    </div>
  )
}
