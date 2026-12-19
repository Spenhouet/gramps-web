import {describe, it, expect, beforeEach, vi} from 'vitest'

const tree = vi.hoisted(() => ({id: 'tree1'}))

vi.mock('../../src/api.js', () => ({getTreeId: () => tree.id}))

const {loadViewState, saveViewState} = await import(
  '../../src/viewFilterState.js'
)
const {GrampsjsFilters} = await import(
  '../../src/components/GrampsjsFilters.js'
)
const {textFilter} = await import('../../src/filterDefinitions.js')
const {taskStatusFilter} = await import('../../src/taskConstants.js')

const _ = s => s
const title = textFilter(_, {label: 'Title', rule: 'MatchesTitleSubstringOf'})
const status = taskStatusFilter(_)
const titlePill = {
  sectionId: title.id,
  rule: {name: 'MatchesTitleSubstringOf', values: ['x']},
}
const donePill = {
  sectionId: status.id,
  rule: {name: 'Status', values: ['Done']},
}

beforeEach(() => {
  localStorage.clear()
  tree.id = 'tree1'
})

describe('view filter state', () => {
  it('is empty for a view without stored state', () => {
    expect(loadViewState('people')).toEqual({})
  })

  it('stores the parts of each view separately', () => {
    saveViewState('people', {pills: [titlePill]})
    saveViewState('people', {sort: '+name'})
    saveViewState('tasks', {pills: [donePill], sort: 'priority'})
    expect(loadViewState('people')).toEqual({pills: [titlePill], sort: '+name'})
    expect(loadViewState('tasks')).toEqual({
      pills: [donePill],
      sort: 'priority',
    })
  })

  it('stores the selected saved view, with "All" as no view', () => {
    saveViewState('tasks', {pills: [donePill], view: 'v1'})
    expect(loadViewState('tasks')).toEqual({pills: [donePill], view: 'v1'})
    saveViewState('tasks', {view: ''})
    expect(loadViewState('tasks')).toEqual({pills: [donePill]})
  })

  it('removes empty parts and keeps the others', () => {
    saveViewState('people', {pills: [titlePill], tree: {}, sort: '+name'})
    saveViewState('people', {pills: [], tree: null})
    expect(loadViewState('people')).toEqual({sort: '+name'})
    saveViewState('people', {sort: ''})
    expect(JSON.parse(localStorage.getItem('grampsjs_view_filters'))).toEqual({
      tree1: {},
    })
  })

  it('keeps the state of each tree apart', () => {
    saveViewState('people', {sort: '+name'})
    tree.id = 'tree2'
    expect(loadViewState('people')).toEqual({})
  })

  it('ignores invalid parts and broken storage', () => {
    localStorage.setItem(
      'grampsjs_view_filters',
      JSON.stringify({
        tree1: {people: {pills: [titlePill, {rule: 1}], tree: [], sort: 3}},
      })
    )
    expect(loadViewState('people')).toEqual({pills: [titlePill]})
    localStorage.setItem('grampsjs_view_filters', '{')
    expect(loadViewState('people')).toEqual({})
    expect(saveViewState('people', {sort: '+name'})).toBe(true)
    expect(loadViewState('people')).toEqual({sort: '+name'})
  })

  it('reports a failure to store', () => {
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(saveViewState('people', {sort: '+name'})).toBe(false)
    setItem.mockRestore()
  })
})

// a filter bar that is never rendered
function makeFilters() {
  const filters = new GrampsjsFilters()
  filters.definitions = [title, status]
  filters.events = []
  filters.addEventListener('filters:changed', e =>
    filters.events.push(e.detail)
  )
  return filters
}

describe('GrampsjsFilters stored filters', () => {
  it('restores the filters of its list when the key is set', () => {
    saveViewState('tasks', {pills: [titlePill, donePill]})
    const filters = makeFilters()
    filters.storageKey = 'tasks'
    expect(filters.filters).toEqual([titlePill.rule])
    expect(filters.localFilters).toEqual([donePill.rule])
    expect(filters._restorePending).toBe(true)
  })

  it('reports restored filters once', () => {
    saveViewState('tasks', {pills: [donePill]})
    const filters = makeFilters()
    filters.storageKey = 'tasks'
    filters.updated(new Map())
    filters.updated(new Map())
    expect(filters.events).toEqual([
      {filters: [], localFilters: [donePill.rule], restored: true},
    ])
  })

  it('has nothing to report without stored filters', () => {
    const filters = makeFilters()
    filters.storageKey = 'tasks'
    expect(filters._pills).toEqual([])
    expect(filters._restorePending).toBe(false)
  })

  it('stores each change and clears the stored filters', () => {
    saveViewState('tasks', {sort: 'title'})
    const filters = makeFilters()
    filters.storageKey = 'tasks'
    filters._setPills([titlePill])
    expect(loadViewState('tasks')).toEqual({pills: [titlePill], sort: 'title'})
    // the GOQL field is not rendered
    filters._clearGoqlForm = () => {}
    filters._handleFilterOff()
    expect(loadViewState('tasks')).toEqual({sort: 'title'})
  })

  it('stores nothing without a key', () => {
    const filters = makeFilters()
    filters._setPills([titlePill])
    expect(localStorage.getItem('grampsjs_view_filters')).toBeNull()
  })
})
