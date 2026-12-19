import {describe, it, expect, afterEach, vi} from 'vitest'

import {
  barWidth,
  compactBar,
  firstRowItems,
} from '../../src/components/GrampsjsFilters.js'
import {textFilter} from '../../src/filterDefinitions.js'

const _ = s => s

describe('barWidth', () => {
  it('adds the items and the gaps between them', () => {
    expect(barWidth([100, 50, 30], 8)).toBe(196)
  })

  it('leaves out items without width', () => {
    expect(barWidth([100, 0, 30], 8)).toBe(138)
    expect(barWidth([], 8)).toBe(0)
    expect(barWidth([0, 0], 8)).toBe(0)
  })
})

describe('firstRowItems', () => {
  it('counts the items that fit in their order', () => {
    expect(firstRowItems([100, 100, 100], 250, 8)).toBe(2)
    expect(firstRowItems([100, 100, 100], 316, 8)).toBe(3)
    expect(firstRowItems([300, 10], 200, 8)).toBe(0)
  })

  it('lets items without width through', () => {
    expect(firstRowItems([100, 0, 100], 208, 8)).toBe(3)
  })
})

describe('compactBar', () => {
  it('turns compact when one line needs more than the width', () => {
    expect(compactBar(801, 800, false)).toBe(true)
    expect(compactBar(800, 800, false)).toBe(false)
  })

  it('goes back to one line only with slack to spare', () => {
    expect(compactBar(790, 800, true, 16)).toBe(true)
    expect(compactBar(784, 800, true, 16)).toBe(false)
  })

  it('keeps the layout while the bar has no width', () => {
    expect(compactBar(500, 0, true)).toBe(true)
    expect(compactBar(500, 0, false)).toBe(false)
  })
})

// A mounted filter bar with a slotted button before the chips and two
// controls after them, one of which can turn compact. Every item is
// `itemWidth` wide, the compact control 300 px while wide, and the bar
// `barWidthPx`.
async function mountBar(barWidthPx, itemWidth = 100) {
  const el = document.createElement('grampsjs-filters')
  el.appState = {i18n: {strings: {}, lang: 'en'}, permissions: {}}
  el.definitions = [textFilter(_, {label: 'Name', rule: 'SearchName'})]
  el.innerHTML = `
    <button slot="leading" id="select">Select</button>
    <button slot="trailing" id="sort">Sort</button>
    <button slot="trailing" id="layout">Layout</button>`
  const sort = el.querySelector('#sort')
  sort.compact = false
  sort.naturalWidth = 300
  document.body.appendChild(el)
  await el.updateComplete
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width: itemWidth,
  })
  setWidth(el, barWidthPx)
  return el
}

function setWidth(el, width) {
  const menu = el.shadowRoot.querySelector('.filtermenu')
  Object.defineProperty(menu, 'clientWidth', {
    configurable: true,
    get: () => width,
  })
  el._layoutBar()
}

describe('filter bar layout', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  // Select, Name, + Filter: 3 x 100, the controls 300 + 100, 4 gaps of 8
  it('keeps the controls wide while everything fits', async () => {
    const el = await mountBar(800)
    expect(el.hasAttribute('compact')).toBe(false)
    expect(el.querySelector('#sort').compact).toBe(false)
  })

  it('turns the controls compact when the bar is too narrow', async () => {
    const el = await mountBar(600)
    expect(el.hasAttribute('compact')).toBe(true)
    expect(el.querySelector('#sort').compact).toBe(true)
  })

  it('turns them wide again when the bar grows', async () => {
    const el = await mountBar(600)
    setWidth(el, 800)
    expect(el.querySelector('#sort').compact).toBe(false)
  })

  it('moves the filters that do not fit next to the controls below', async () => {
    const el = await mountBar(350)
    const select = el.querySelector('#select')
    const chips = [...el.shadowRoot.querySelectorAll('.bar > .chip')]
    expect(select.style.order).toBe('')
    expect(chips.map(chip => chip.style.order)).toEqual(['', '2'])
    expect(el.shadowRoot.querySelector('.row-break').hidden).toBe(false)
    setWidth(el, 800)
    expect(chips.map(chip => chip.style.order)).toEqual(['', ''])
    expect(el.shadowRoot.querySelector('.row-break').hidden).toBe(true)
  })

  it('hides the controls without any', async () => {
    const el = await mountBar(100)
    for (const control of el.querySelectorAll('[slot="trailing"]')) {
      control.remove()
    }
    await new Promise(resolve => setTimeout(resolve))
    el._layoutBar()
    expect(el.hasAttribute('compact')).toBe(false)
    expect(el.shadowRoot.querySelector('.controls').hidden).toBe(true)
  })
})
