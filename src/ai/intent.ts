import type { Task } from './tasks'

// Recognize explicit requests only. A question about creating something
// should still get an answer. The suggested action can always be dismissed.
export function intent(input: string): Task | undefined {
  const request = input
    .trim()
    .replace(/^(?:(?:can|could|would) you |please |puoi |per favore )+/i, '')
    .trim()
  if (
    /^(?:(?:fix|correct|check|improve|edit) (?:my |the |this )?(?:grammar|spelling|punctuation|typos)\b|proofread\b|correggi (?:la )?(?:grammatica|ortografia)\b)/i.test(
      request,
    )
  )
    return 'grammar'
  if (
    /^(?:(?:find|scan|extract|link|connect|identify) (?:this note for |my |the |its |key |important |related )*(?:keywords|ideas|connections|concepts|terms)\b|(?:find|suggest) links\b|(?:trova|collega) (?:i |le )?(?:concetti|collegamenti|idee|parole chiave)\b)/i.test(
      request,
    )
  )
    return 'scan'
  if (
    /^(?:quiz me\b|(?:make|create|generate|write|build|prepare|crea|genera|prepara) (?:me |a |an |practice |another |new |un )*quiz\b)/i.test(
      request,
    )
  )
    return 'quiz'
  if (
    /^(?:make|generate|create|write|build|prepare|crea|prepara|genera) (?:me |some |a set of |a few |\d+ |delle )*flash ?cards?\b/i.test(
      request,
    )
  )
    return 'flashcards'
  if (
    /^(?:(?:create|draft|write|make|start) (?:me )?(?:a |one )(?:new )?(?:note|page)\b|(?:crea|scrivi) una (?:nuova )?nota\b)/i.test(
      request,
    )
  )
    return 'create'
}

export function additionalContext(
  primary: string,
  attachments: { name: string; text: string }[],
  previous?: { question: string; answer: string },
) {
  const parts = [primary]
  for (const item of attachments) parts.push('Additional note — ' + item.name + '\n' + item.text)
  if (previous)
    parts.push('Previous question\n' + previous.question + '\n\nPrevious reply\n' + previous.answer)
  return parts.filter(Boolean).join('\n\n')
}
