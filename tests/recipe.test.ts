import { describe, it, expect } from 'vitest'
import { asRecipe, duration, displayTime } from '../src/cook/recipe'
import { starters } from '../src/core/starters'

describe('reading recipes', () => {
  it('uses the starter and treats only the ingredients and the cooking steps as a recipe', () => {
    const template = starters.find((s) => s.slug === 'recipe-book')!.text
    expect(asRecipe(template)).toBeUndefined()
    const file = template
      .replace('{{Servings}}', '2')
      .replace('{{Time needed}}', '15 min')
      .replace('- [ ] ', '- [x] 180 g spaghetti\n- [ ] **1 lemon**, zest and juice')
      .replace('1. ', '1. Salt the water.\n2. Add pasta.\n   Stir gently.')
      .replace('{{date}} · ', '2026-03-10 · More lemon.')
    expect(asRecipe(file.replaceAll('\n', '\r\n'))).toEqual({
      summary: 'Serves 2 · 15 min',
      ingredients: [
        { name: '180 g spaghetti', group: '' },
        { name: '1 lemon, zest and juice', group: '' },
      ],
      steps: ['Salt the water.', 'Add pasta. Stir gently.'],
      after: ['2026-03-10 · More lemon.'],
    })
  })
  it('supports Italian sections, quantities, subheadings, negative values and labels', () => {
    const recipe = asRecipe(
      [
        'Per 4 persone',
        '',
        '## Ingredienti',
        '### Pasta',
        '* 1½ tazze di \x60farina\x60',
        '- 2,5 g di sale',
        '### Per la salsa',
        '- [[Ricette/Burro|burro]]',
        '## Procedimento',
        '1) Mescola per 5 minuti.',
        '2) Conserva a -18 °C.',
        '## Consigli',
        'Aggiungi il [limone](https://example.com).',
      ].join('\n'),
    )
    expect(recipe?.summary).toBe('Per 4 persone')
    expect(recipe?.ingredients).toEqual([
      { name: '1½ tazze di farina', group: 'Pasta' },
      { name: '2,5 g di sale', group: 'Pasta' },
      { name: 'burro', group: 'Per la salsa' },
    ])
    expect(recipe?.steps).toEqual(['Mescola per 5 minuti.', 'Conserva a -18 °C.'])
    expect(recipe?.after).toEqual(['Aggiungi il limone.'])
  })
  it('keeps fenced examples and hidden notes out of the checklist', () => {
    const block = 'Ingredients:\n- Peas\nMethod:\n1. Simmer.'
    for (const text of [
      '---\n' + block + '\n---\n',
      '<!--\n' + block + '\n-->',
      '%%\n' + block + '\n%%',
      '~~~md\n' + block + '\n~~~',
      'Groceries\n\nIngredients\n- Potatoes',
      'Ingredients\n\nMethod\n\n1. Test',
      '- Apple\n\n## Method\n\n1. Test',
    ])
      expect(asRecipe(text), text).toBeUndefined()
    const rows = asRecipe(
      'Ingredients\n-----------\n- Carrots\n- %%secret%% Peas\n- ![private](secret.png)\n\nDirections\n-----\nWash.\n\nDry.\n\n## Shopping\n- Something else',
    )
    expect(rows?.ingredients.map((t) => t.name)).toEqual(['Carrots', 'Peas'])
    expect(rows?.steps).toEqual(['Wash.', 'Dry.'])
  })
  it('does not lose an unnumbered paragraph or turn the blank starter date into advice', () => {
    expect(
      asRecipe(
        '**Ingredients**\n- A\n- B\n\n**Method**\nRead < 50 g or > 100 g.\n\nTurn once.\n\n## Next time\n2026-03-10 ·\n#recipe',
      ),
    ).toMatchObject({ steps: ['Read < 50 g or > 100 g.', 'Turn once.'], after: [] })
    expect(asRecipe('## Ingredients\n- A\n## Method\n' + 'a'.repeat(5000))).toBeUndefined()
  })
})
describe('timing suggestions', () => {
  it('uses explicit times in seconds, minutes and hours', () => {
    for (const [text, seconds] of [
      ['Bake for 25 minutes.', 1500],
      ['Cuocere per 7 minuti.', 420],
      ['Wait 1 hour and 15 min.', 4500],
      ['Rest 1h 5mIN', 3900],
      ['Leave for 1 ora e 15 minuti.', 4500],
      ['Stir for 45 seconds.', 45],
    ] as const)
      expect(duration(text)?.seconds, text).toBe(seconds)
    expect(duration('For 1 hour, 2 minutes and 30 seconds.')).toEqual({
      label: '1 hour, 2 minutes and 30 seconds',
      seconds: 3750,
    })
    expect(displayTime(30.01)).toBe('00:31')
    expect(displayTime(3660)).toBe('1:01:00')
    expect(displayTime(-30)).toBe('00:00')
  })
  it('skips ambiguous times, ranges, fractions, temperatures and unrelated quantities', () => {
    for (const phrase of [
      '1-2 hours',
      '2 – 4 mins',
      '2 to 5 minutes',
      '1.5 hours',
      '1,5 ore',
      '1/2 hour',
      '1 hour and a half',
      '3.25h',
      '2 hours, then another 2 minutes',
      '1 or 2 minutes',
      '2 eggs',
      '100 °C',
      '30 hours',
      '0 seconds',
      '10 minutes per side, then rest for 3 minutes',
      'one minute',
      '2½ hours',
      '1 ora e mezza',
      '3 minutes, 5 minutes',
      '30 seconds and 1 minute',
      '3 min 70 sec',
    ])
      expect(duration(phrase), phrase).toBeUndefined()
  })
})
