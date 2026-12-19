import {describe, it, expect, beforeEach, vi} from 'vitest'

import '../../src/components/GrampsjsFilters.js'
import {loadSavedFilters, saveView} from '../../src/savedFilters.js'
import {cachedFilters, parseViewComment} from '../../src/sharedViews.js'
import {textFilter} from '../../src/filterDefinitions.js'

const _ = s => s
const name = textFilter(_, {label: 'Name', rule: 'SearchName'})
const dunn = {sectionId: name.id, rule: {name: 'SearchName', values: ['Dunn']}}

// A fake server keeping the custom filters of one namespace. `fail` makes
// the writes fail with that status, or as a network error for 0.
function fakeServer(filters = [], {fail = null} = {}) {
  const server = {filters: [...filters], fail}
  const reply = action => async (endpoint, payload) => {
    if (server.fail !== null) {
      return {error: 'x', errorDetail: {status: server.fail || undefined}}
    }
    action(endpoint, payload)
    return {data: {}}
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
    apiDelete: vi.fn(
      reply(endpoint => {
        const deleted = decodeURIComponent(endpoint.split('/').pop())
        server.filters = server.filters.filter(f => f.name !== deleted)
      })
    ),
  }
  return server
}

function makeFilters(appState, {sort = 'name'} = {}) {
  const el = document.createElement('grampsjs-filters')
  el.appState = appState
  el.definitions = [name]
  el.namespace = 'people'
  el.savedViews = true
  el.defaultSort = 'name'
  el.sort = sort
  el.storageKey = 'people'
  return el
}

describe('views shared through the server', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves a new view as a custom filter with its sort order', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState, {sort: '-surname'})
    el._pills = [dunn]
    await el._saveView('Dunns')
    expect(server.filters).toHaveLength(1)
    const [filter] = server.filters
    expect(filter.name).toBe('Dunns')
    expect(filter.rules).toEqual([dunn.rule])
    expect(parseViewComment(filter.comment)).toMatchObject({
      list: 'people',
      pills: [dunn],
      sort: '-surname',
    })
    expect(el._views.map(v => [v.name, v.shared, v.readonly])).toEqual([
      ['Dunns', true, undefined],
    ])
    expect(el._viewId).toBe(el._views[0].id)
    expect(cachedFilters('people')).toEqual(server.filters)
    expect(loadSavedFilters('people')).toEqual([])
  })

  it('applies the sort order of a selected view', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState, {sort: '-surname'})
    el._pills = [dunn]
    await el._saveView('Dunns')
    const id = el._viewId
    const events = []
    el.addEventListener('filters:changed', e => events.push(e.detail))
    el._selectView('')
    el._selectView(id)
    expect(events.map(e => e.sort)).toEqual(['name', '-surname'])
    expect(events[1].filters).toEqual([dunn.rule])
  })

  it('applies the layout of a view and keeps the layout for "All"', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    el.defaultLayout = 'list'
    el.layout = 'board'
    el._pills = [dunn]
    await el._saveView('Board')
    const id = el._viewId
    const events = []
    el.addEventListener('filters:changed', e => events.push(e.detail))
    el._selectView('')
    expect(events[0]).not.toHaveProperty('layout')
    el.layout = 'list'
    el._selectView(id)
    expect(events[1].layout).toBe('board')
  })

  it('shows the new view button without views or filters', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    document.body.appendChild(el)
    await el.updateComplete
    const views = el.shadowRoot.querySelector('grampsjs-saved-views')
    expect(views).not.toBe(null)
    await views.updateComplete
    expect(views.shadowRoot.querySelector('#new-view-button')).not.toBe(null)
    el.remove()
  })

  it('updates, renames and deletes a shared view', async () => {
    const server = fakeServer()
    const el = makeFilters(server.appState)
    el._pills = [dunn]
    await el._saveView('Dunns')
    const id = el._viewId
    el.sort = '-surname'
    await el._saveView('', id)
    expect(parseViewComment(server.filters[0].comment).sort).toBe('-surname')

    await el._handleRenameView({detail: {id, name: 'Dunn family'}})
    expect(server.filters.map(f => f.name)).toEqual(['Dunn family'])
    expect(el._viewId).toBe(id)
    expect(el._views[0].name).toBe('Dunn family')

    await el._handleDeleteView({detail: {id}})
    expect(server.filters).toEqual([])
    expect(el._views).toEqual([])
  })

  it('moves the views of this browser to the server once', async () => {
    saveView('people', 'Local', {pills: [dunn]})
    const server = fakeServer([{name: 'Local', comment: '', rules: []}])
    const el = makeFilters(server.appState)
    const localId = loadSavedFilters('people')[0].id
    el._viewId = localId
    await el._syncViews()
    expect(server.filters.map(f => f.name)).toEqual(['Local', 'Local (2)'])
    expect(loadSavedFilters('people')).toEqual([])
    // the view keeps its id, so it stays selected
    expect(el._viewId).toBe(localId)
    await el._syncViews()
    expect(server.filters).toHaveLength(2)
  })

  it('keeps views in this browser for users who may not share them', async () => {
    const server = fakeServer([
      {
        name: 'Shared',
        comment: '',
        function: 'and',
        rules: [{name: 'SearchName', values: ['Dunn']}],
      },
    ])
    server.appState.permissions = {canEditCustomFilter: false}
    const el = makeFilters(server.appState)
    saveView('people', 'Mine', {pills: []})
    await el._syncViews()
    expect(server.appState.apiPost).not.toHaveBeenCalled()
    expect(el._views.map(v => [v.name, Boolean(v.readonly)])).toEqual([
      ['Mine', false],
      ['Shared', true],
    ])
    el._pills = [dunn]
    await el._saveView('Dunns')
    expect(server.appState.apiPost).not.toHaveBeenCalled()
    expect(loadSavedFilters('people').map(v => v.name)).toEqual([
      'Dunns',
      'Mine',
    ])
  })

  it('saves in this browser while the server cannot be reached', async () => {
    const server = fakeServer([], {fail: 0})
    const el = makeFilters(server.appState)
    el._pills = [dunn]
    await el._saveView('Offline')
    expect(loadSavedFilters('people').map(v => v.name)).toEqual(['Offline'])
    expect(el._views[0].shared).toBeUndefined()
    // back online, the view moves to the server
    server.fail = null
    await el._syncViews()
    expect(server.filters.map(f => f.name)).toEqual(['Offline'])
    expect(loadSavedFilters('people')).toEqual([])
  })

  it('stops sharing once the server refuses the custom filters', async () => {
    const server = fakeServer([], {fail: 405})
    const el = makeFilters(server.appState)
    el._pills = [dunn]
    await el._saveView('Multi-tree')
    expect(el._shareBlocked).toBe(true)
    expect(el._canShare).toBe(false)
    expect(loadSavedFilters('people').map(v => v.name)).toEqual(['Multi-tree'])
  })

  it('reports a name taken on the server', async () => {
    const server = fakeServer([], {fail: 422})
    const el = makeFilters(server.appState)
    const errors = []
    el.addEventListener('grampsjs:error', e => errors.push(e.detail.message))
    await el._saveView('Taken')
    expect(errors).toEqual(['A view with this name already exists'])
    expect(loadSavedFilters('people')).toEqual([])
  })

  it('selects the view of the URL once the server knows it', async () => {
    const server = fakeServer()
    const writer = makeFilters(server.appState)
    writer._pills = [dunn]
    await writer._saveView('Dunns')
    const id = writer._viewId
    localStorage.clear()
    window.history.replaceState({}, '', `/people?f=x&view=${id}`)
    const el = document.createElement('grampsjs-filters')
    el.appState = server.appState
    el.definitions = [name]
    el.namespace = 'people'
    el.savedViews = true
    el.setAttribute('urlsync', '')
    el.storageKey = 'people'
    expect(el._viewId).toBe('')
    await el._syncViews()
    expect(el._viewId).toBe(id)
    window.history.replaceState({}, '', '/')
  })
})
