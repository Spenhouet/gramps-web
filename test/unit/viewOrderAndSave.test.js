import {describe, it, expect, beforeEach, vi} from 'vitest'

import '../../src/components/GrampsjsFilters.js'
import '../../src/components/GrampsjsSavedViews.js'
import {
  loadSavedFilters,
  saveView,
  saveViewOrder,
} from '../../src/savedFilters.js'
import {dropGap, gapToIndex, moveView, sortViews} from '../../src/savedViews.js'
import {
  customFilterToView,
  orderedCustomFilter,
  parseViewComment,
  viewToCustomFilter,
} from '../../src/sharedViews.js'
import {textFilter} from '../../src/filterDefinitions.js'

const _ = s => s
const name = textFilter(_, {label: 'Name', rule: 'SearchName'})
const dunn = {sectionId: name.id, rule: {name: 'SearchName', values: ['Dunn']}}
const options = {list: 'people', namespace: 'people'}

// A fake server keeping the custom filters of one namespace. The writes
// wait for `release()` while `hold` is set, and fail with `fail`.
function fakeServer(filters = []) {
  const server = {filters: [...filters], fail: null, hold: false, waiting: []}
  const reply = action => async (endpoint, payload) => {
    if (server.hold) {
      await new Promise(resolve => {
        server.waiting.push(resolve)
      })
    }
    if (server.fail !== null) {
      return {error: 'x', errorDetail: {status: server.fail || undefined}}
    }
    action(endpoint, payload)
    return {data: {}}
  }
  server.release = () => {
    server.hold = false
    server.waiting.splice(0).forEach(resolve => resolve())
  }
  server.appState = {
    i18n: {strings: {}, lang: 'en'},
    permissions: {canEditCustomFilter: true},
    apiGet: vi.fn(async () => ({data: {filters: server.filters}})),
    apiPost: vi.fn(
      reply((_e, filter) => {
        server.filters = [...server.filters, filter]
      })
    ),
    apiPut: vi.fn(
      reply((_e, filter) => {
        server.filters = server.filters.map(f =>
          f.name === filter.name ? filter : f
        )
      })
    ),
    apiDelete: vi.fn(reply(() => {})),
  }
  return server
}

function makeFilters(appState) {
  const el = document.createElement('grampsjs-filters')
  el.appState = appState
  el.definitions = [name]
  el.namespace = 'people'
  el.savedViews = true
  el.storageKey = 'people'
  return el
}

function sharedFilter(view) {
  return viewToCustomFilter(view, {...options, sections: [name]})
}

describe('the order of the views', () => {
  it('sorts views by order, then the others by name', () => {
    const views = [
      {id: 'd', name: 'Desktop B'},
      {id: 'c', name: 'C', order: 1},
      {id: 'a', name: 'Desktop A'},
      {id: 'b', name: 'B', order: 0},
    ]
    expect(sortViews(views).map(v => v.id)).toEqual(['b', 'c', 'a', 'd'])
  })

  it('moves a view and reports only the views whose order changed', () => {
    const views = [
      {id: 'a', name: 'A', order: 0},
      {id: 'b', name: 'B', order: 1},
      {id: 'c', name: 'C', order: 2},
      {id: 'd', name: 'D', order: 3},
    ]
    const {views: moved, changed} = moveView(views, 'c', 1)
    expect(moved.map(v => [v.id, v.order])).toEqual([
      ['a', 0],
      ['c', 1],
      ['b', 2],
      ['d', 3],
    ])
    expect(changed.map(v => v.id)).toEqual(['c', 'b'])
    expect(moveView(views, 'a', 0).changed).toEqual([])
    expect(moveView(views, 'x', 0).changed).toEqual([])
    // beyond the ends it goes to the end
    expect(moveView(views, 'a', 9).views.map(v => v.id)).toEqual([
      'b',
      'c',
      'd',
      'a',
    ])
  })

  it('finds the gap a pointer points to and the index after the drop', () => {
    const rects = [
      {start: 0, size: 100},
      {start: 100, size: 50},
      {start: 150, size: 100},
    ]
    expect(dropGap(rects, 10)).toBe(0)
    expect(dropGap(rects, 60)).toBe(1)
    expect(dropGap(rects, 130)).toBe(2)
    expect(dropGap(rects, 240)).toBe(3)
    expect(gapToIndex(0, 3)).toBe(2)
    expect(gapToIndex(2, 0)).toBe(0)
    expect(gapToIndex(1, 1)).toBe(1)
    expect(gapToIndex(1, 2)).toBe(1)
  })

  it('keeps the order in the comment of a custom filter', () => {
    const filter = sharedFilter({
      id: 'v1',
      name: 'Dunns',
      pills: [dunn],
      tree: null,
      order: 3,
    })
    expect(parseViewComment(filter.comment).order).toBe(3)
    expect(customFilterToView(filter, options).order).toBe(3)
  })

  it('orders a desktop filter with its rules and comment kept', () => {
    const desktop = {
      name: 'Desktop',
      comment: 'made in Gramps',
      function: 'or',
      invert: false,
      rules: [{name: 'SearchName', values: ['Dunn']}],
    }
    const view = {...customFilterToView(desktop, options), order: 1}
    const ordered = orderedCustomFilter(desktop, view, 'people')
    expect(ordered.rules).toEqual(desktop.rules)
    expect(ordered.function).toBe('or')
    const back = customFilterToView(ordered, options)
    expect(back).toMatchObject({
      id: view.id,
      order: 1,
      note: 'made in Gramps',
      rules: {function: 'or', rules: desktop.rules},
    })
  })

  describe('views of this browser', () => {
    beforeEach(() => {
      localStorage.clear()
    })

    it('stores their order and keeps it when saved again', () => {
      const a = saveView('people', 'A', {pills: []})
      saveViewOrder({[a.id]: 4})
      expect(loadSavedFilters('people')[0].order).toBe(4)
      saveView('people', '', {pills: [dunn]}, a.id)
      expect(loadSavedFilters('people')[0].order).toBe(4)
    })
  })
})

describe('saving and moving views in the filter bar', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('shows and selects a new view before the server answers', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    el.viewCounter = () => 7
    el._pills = [dunn]
    server.hold = true
    const saving = el._saveView('Dunns')
    expect(el._views.map(v => v.name)).toEqual(['Dunns'])
    expect(el._viewId).toBe(el._views[0].id)
    expect(el._viewCounts[el._viewId]).toBe(7)
    expect(server.filters).toEqual([])
    server.release()
    await saving
    expect(server.filters.map(f => f.name)).toEqual(['Dunns'])
    expect(el._viewId).toBe(el._views[0].id)
  })

  it('undoes a new view the server refuses, with an error', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    const errors = []
    el.addEventListener('grampsjs:error', e => errors.push(e.detail.message))
    server.fail = 422
    await el._saveView('Taken')
    expect(errors).toEqual(['A view with this name already exists'])
    expect(el._views).toEqual([])
    expect(el._viewId).toBe('')
  })

  it('undoes changes to a view the server refuses', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    await el._saveView('Dunns')
    const id = el._viewId
    el._pills = [dunn]
    server.fail = 500
    const errors = []
    el.addEventListener('grampsjs:error', e => errors.push(e.detail.message))
    await el._saveView('', id)
    expect(errors).toHaveLength(1)
    expect(el._views[0].pills).toEqual([])
    expect(el._viewId).toBe(id)
  })

  it('counts a saved change of the filters at once', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    el.viewCounter = ({filters}) => (filters.length > 0 ? 3 : 10)
    await el._saveView('Mine')
    const id = el._viewId
    expect(el._viewCounts[id]).toBe(10)
    el._pills = [dunn]
    server.hold = true
    const saving = el._saveView('', id)
    expect(el._viewCounts[id]).toBe(3)
    server.release()
    await saving
  })

  it('keeps a view being written when a sync brings the older list', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    server.hold = true
    const saving = el._saveView('Pending')
    await el._syncViews()
    expect(el._views.map(v => v.name)).toEqual(['Pending'])
    server.release()
    await saving
  })

  it('counts each set of filters once per counter', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    const counter = vi.fn(() => 1)
    el.viewCounter = counter
    await el._saveView('A')
    await el._saveView('B')
    await el._countViews()
    // "All", "A" and "B" have the same filters
    expect(counter).toHaveBeenCalledTimes(1)
  })

  it('moves a view and writes only the views whose order changed', async () => {
    const views = ['A', 'B', 'C'].map((n, order) =>
      sharedFilter({id: n, name: n, pills: [], tree: null, order})
    )
    const server = fakeServer(views)
    const el = makeFilters(server.appState)
    await el._syncViews()
    server.hold = true
    const moving = el._moveView('C', 1)
    expect(el._views.map(v => v.id)).toEqual(['A', 'C', 'B'])
    server.release()
    await moving
    expect(server.appState.apiPut).toHaveBeenCalledTimes(2)
    const orders = Object.fromEntries(
      server.filters.map(f => [f.name, parseViewComment(f.comment).order])
    )
    expect(orders).toEqual({A: 0, C: 1, B: 2})
  })

  it('writes the custom filters one after another', async () => {
    const views = ['A', 'B', 'C'].map((n, order) =>
      sharedFilter({id: n, name: n, pills: [], tree: null, order})
    )
    const server = fakeServer(views)
    const el = makeFilters(server.appState)
    await el._syncViews()
    server.hold = true
    const moving = el._moveView('C', 0)
    await Promise.resolve()
    await Promise.resolve()
    // the first write waits for the server, the others for it
    expect(server.waiting).toHaveLength(1)
    server.release()
    await moving
    expect(server.appState.apiPut).toHaveBeenCalledTimes(3)
  })

  it('moves the views back if the server refuses the order', async () => {
    const views = ['A', 'B'].map((n, order) =>
      sharedFilter({id: n, name: n, pills: [], tree: null, order})
    )
    const server = fakeServer(views)
    const el = makeFilters(server.appState)
    await el._syncViews()
    server.fail = 500
    const errors = []
    el.addEventListener('grampsjs:error', e => errors.push(e.detail.message))
    await el._moveView('B', 0)
    expect(errors).toEqual(['The order of the views could not be saved.'])
    expect(el._views.map(v => v.id)).toEqual(['A', 'B'])
  })

  it('moves views of this browser in local storage', async () => {
    const server = fakeServer()
    server.appState.permissions = {canEditCustomFilter: false}
    const el = makeFilters(server.appState)
    saveView('people', 'A', {pills: []})
    saveView('people', 'B', {pills: []})
    el._loadViews()
    const [a, b] = el._views
    await el._moveView(b.id, 0)
    expect(el._views.map(v => v.id)).toEqual([b.id, a.id])
    expect(server.appState.apiPut).not.toHaveBeenCalled()
    el._loadViews()
    expect(el._views.map(v => v.id)).toEqual([b.id, a.id])
  })
})

describe('the tabs of the views', () => {
  async function makeTabs(props) {
    const el = document.createElement('grampsjs-saved-views')
    el.appState = {i18n: {strings: {}, lang: 'en'}}
    Object.assign(el, props)
    document.body.appendChild(el)
    await el.updateComplete
    return el
  }

  const views = [
    {id: 'a', name: 'A'},
    {id: 'b', name: 'B'},
    {id: 'c', name: 'C'},
  ]

  it('offers to move the selected view left and right', async () => {
    const el = await makeTabs({views, selectedId: 'b', reorderable: true})
    const labels = [
      ...el.shadowRoot.querySelectorAll('#view-menu md-menu-item'),
    ].map(item => item.textContent.trim())
    expect(labels).toEqual(['Move left', 'Move right', 'Rename', 'Delete'])
    const moves = []
    el.addEventListener('saved-views:move', e => moves.push(e.detail))
    el._pendingAction = 'move-forward'
    el._handleMenuClosed()
    el._pendingAction = 'move-back'
    el._handleMenuClosed()
    expect(moves).toEqual([
      {id: 'b', index: 2},
      {id: 'b', index: 0},
    ])
    el.remove()
  })

  it('offers no moves when the views cannot be reordered', async () => {
    const el = await makeTabs({views, selectedId: 'a', reorderable: false})
    const labels = [
      ...el.shadowRoot.querySelectorAll('#view-menu md-menu-item'),
    ].map(item => item.textContent.trim())
    expect(labels).toEqual(['Rename', 'Delete'])
    el.remove()
  })

  it('drags a tab to another place, but not "All"', async () => {
    const el = await makeTabs({views, selectedId: 'a', reorderable: true})
    const tabs = [...el.shadowRoot.querySelectorAll('.tab')]
    expect(tabs[0].dataset.drag).toBeUndefined()
    // the tabs of the views are 100px wide, after "All"
    el.shadowRoot.querySelectorAll('[data-drag]').forEach((tab, i) => {
      tab.getBoundingClientRect = () => ({
        left: 100 + i * 100,
        width: 100,
        top: 0,
        height: 40,
      })
    })
    const moves = []
    el.addEventListener('saved-views:move', e => moves.push(e.detail))
    const button = tabs[1].querySelector('button')
    button.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        composed: true,
        button: 0,
        pointerId: 1,
        pointerType: 'mouse',
        clientX: 150,
        clientY: 20,
      })
    )
    const move = clientX =>
      window.dispatchEvent(
        new PointerEvent('pointermove', {pointerId: 1, clientX, clientY: 20})
      )
    move(200)
    move(390)
    await el.updateComplete
    expect(el._dragId).toBe('a')
    expect(tabs[1].classList.contains('dragging')).toBe(true)
    expect(tabs[3].classList.contains('drop-after')).toBe(true)
    window.dispatchEvent(
      new PointerEvent('pointerup', {pointerId: 1, clientX: 390, clientY: 20})
    )
    expect(moves).toEqual([{id: 'a', index: 2}])
    expect(el._dragId).toBe('')
    el.remove()
  })
})
