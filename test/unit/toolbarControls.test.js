import {describe, it, expect, afterEach, vi} from 'vitest'

import '../../src/components/GrampsjsToolbarMenu.js'
import '../../src/components/GrampsjsToolbarToggle.js'

// tippy.js cannot find the tooltip targets in happy-dom
vi.mock('tippy.js', () => ({default: () => ({setContent() {}})}))

const appState = {i18n: {strings: {}, lang: 'en'}}

async function mountMenu(props) {
  const el = document.createElement('grampsjs-toolbar-menu')
  Object.assign(el, {
    appState,
    icon: 'M0 0',
    label: 'Source',
    heading: 'Group by',
    items: [
      {value: 'source', label: 'Source', selected: true},
      {value: 'none', label: 'None'},
    ],
    ...props,
  })
  document.body.appendChild(el)
  await el.updateComplete
  return el
}

describe('grampsjs-toolbar-menu', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows the value next to the icon while wide', async () => {
    const el = await mountMenu()
    const button = el.shadowRoot.querySelector('md-outlined-button')
    expect(button.textContent).toContain('Source')
    expect(button.getAttribute('aria-label')).toBe('Group by: Source')
  })

  it('is an icon button with a dot while compact', async () => {
    const el = await mountMenu({compact: true, dot: true})
    expect(el.shadowRoot.querySelector('md-outlined-button')).toBeNull()
    expect(el.shadowRoot.querySelector('md-icon-button')).not.toBeNull()
    expect(el.shadowRoot.querySelector('.dot')).not.toBeNull()
  })

  it('lists the options under the heading with a check on the current one', async () => {
    const el = await mountMenu()
    const items = [...el.shadowRoot.querySelectorAll('md-menu-item')]
    expect(el.shadowRoot.querySelector('.menu-heading').textContent).toBe(
      'Group by'
    )
    expect(items.map(item => !!item.querySelector('[slot="end"]'))).toEqual([
      true,
      false,
    ])
    const events = []
    el.addEventListener('toolbar-menu:select', e => events.push(e.detail))
    items[1].click()
    expect(events).toEqual([{value: 'none'}])
  })

  it('reports its wide width also while compact', async () => {
    const el = await mountMenu({compact: true})
    expect(el.naturalWidth).toBeGreaterThan(0)
  })
})

describe('grampsjs-toolbar-toggle', () => {
  it('presses the current layout and reports the chosen one', async () => {
    const el = document.createElement('grampsjs-toolbar-toggle')
    el.appState = appState
    el.options = [
      {value: 'list', label: 'List view', icon: 'M0 0'},
      {value: 'board', label: 'Board view', icon: 'M0 0'},
    ]
    el.value = 'list'
    document.body.appendChild(el)
    await el.updateComplete
    const buttons = [...el.shadowRoot.querySelectorAll('md-icon-button')]
    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ])
    const events = []
    el.addEventListener('toolbar-toggle:select', e => events.push(e.detail))
    buttons[1].click()
    expect(events).toEqual([{value: 'board'}])
    el.remove()
  })
})
