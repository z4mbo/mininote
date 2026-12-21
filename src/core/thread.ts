/** A fine leader that leaves the text horizontally, then bends in the margin. */
export function thread(x: number, y: number, x2: number, y2: number, margin: number) {
  const gap = Math.min(x2 - 12, Math.max(x + 8, margin - 74))
  const middle = (y + y2) / 2
  return (
    'M' +
    x +
    ' ' +
    y +
    ' L' +
    gap +
    ' ' +
    y +
    ' C' +
    (gap + 36) +
    ' ' +
    y +
    ' ' +
    (x2 - 53) +
    ' ' +
    middle +
    ' ' +
    (x2 - 36) +
    ' ' +
    (y2 * 0.76 + middle * 0.24) +
    ' Q' +
    (x2 - 22) +
    ' ' +
    y2 +
    ' ' +
    x2 +
    ' ' +
    y2
  )
}
