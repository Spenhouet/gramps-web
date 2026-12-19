import {describe, it, expect, vi} from 'vitest'

import {keyFromNestedDialog} from '../../src/components/GrampsjsFilters.js'
import {textFilter} from '../../src/filterDefinitions.js'

const _ = s => s
const name = textFilter(_, {label: 'Name', rule: 'SearchName'})

describe('keyFromNestedDialog', () => {
  const el = (localName, role = null) => ({
    localName,
    getAttribute: name => (name === 'role' ? role : null),
  })
  const popover = el('div', 'dialog')

  it('finds a dialog between the target and the popover', () => {
    const input = el('input')
    const picker = el('md-dialog')
    expect(keyFromNestedDialog([input, picker, popover], popover)).toBe(true)
    expect(
      keyFromNestedDialog([input, el('dialog'), el('div'), popover], popover)
    ).toBe(true)
  })

  it('ignores the popover itself and what is above it', () => {
    const input = el('input')
    expect(
      keyFromNestedDialog([input, el('div'), popover, el('md-dialog')], popover)
    ).toBe(false)
  })
})

describe('keys in the filter popover', () => {
  const node = (localName, extra = {}) => ({
    localName,
    tagName: localName.toUpperCase(),
    getAttribute: () => null,
    ...extra,
  })

  function keyEvent(key, path) {
    return {
      key,
      defaultPrevented: false,
      currentTarget: path[path.length - 1],
      composedPath: () => path,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    }
  }

  function openFilters() {
    const el = document.createElement('grampsjs-filters')
    el.definitions = [name]
    el._openId = name.id
    el._flushEditor = vi.fn()
    el._anchor = {isConnected: true, focus: vi.fn()}
    return el
  }

  it('closes on Enter in a text field without clicking the chip', () => {
    const el = openFilters()
    const e = keyEvent('Enter', [node('input'), node('div')])
    el._handlePopoverKey(e)
    expect(el._openId).toBe('')
    expect(el._flushEditor).toHaveBeenCalled()
    // the focus moves to the chip, which the Enter would click otherwise
    expect(e.preventDefault).toHaveBeenCalled()
  })

  it('leaves Escape and Enter in a dialog of the editor to the dialog', () => {
    const el = openFilters()
    const path = [node('input'), node('md-dialog'), node('div')]
    el._handlePopoverKey(keyEvent('Escape', path))
    el._handlePopoverKey(keyEvent('Enter', path))
    expect(el._openId).toBe(name.id)
    el._handlePopoverKey(keyEvent('Escape', [node('button'), node('div')]))
    expect(el._openId).toBe('')
  })
})
