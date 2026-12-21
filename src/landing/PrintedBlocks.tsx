import { CornerDownLeft, ImagePlus, Sigma, Sparkles } from 'lucide-react'
import { Ink } from '../ai/Ink'
import { commands } from '../editor/commands'
import { blockChoices } from '../editor/choices'
import { Sample } from '../editor/Sample'

// Use the editor labels, order and samples. No editor or active controls in the tour.
const options = blockChoices(
  [
    ...commands,
    ...[
      { label: 'Image', icon: ImagePlus },
      { label: 'Equation', icon: Sigma },
      { label: 'Ask AI', icon: Sparkles },
    ].map((item) => ({ ...item, hint: '', aliases: '', action: () => {} })),
  ],
  '',
)

export function PrintedBlocks({
  small = false,
  check = true,
}: {
  small?: boolean
  check?: boolean
}) {
  const active = options.find((item) => item.label === (check ? 'To-do list' : 'Text'))!
  return (
    <div className={'printed-blocks' + (small ? ' printed-excerpt' : '')} aria-hidden="true">
      <div className="print-sample" key={active.label}>
        <Sample label={active.label} />
        <span>
          {active.label}
          <small>{active.hint}</small>
        </span>
        <CornerDownLeft />
      </div>
      <div className="print-grid">
        {options.slice(0, small ? 8 : 16).map(({ label, short, icon: Icon }) => (
          <span key={label} className={label === active.label ? 'print-chosen' : ''}>
            {label === 'Ask AI' ? <Ink /> : <Icon />}
            {short ?? label}
          </span>
        ))}
      </div>
    </div>
  )
}
