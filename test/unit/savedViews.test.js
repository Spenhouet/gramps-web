import {describe, it, expect, beforeEach, vi} from 'vitest'

const tree = vi.hoisted(() => ({id: 'tree1'}))

vi.mock('../../src/api.js', () => ({getTreeId: () => tree.id}))

const {
  deleteSavedFilter,
  loadSavedFilters,
  renameSavedFilter,
  saveFilter,
  saveView,
} = await import('../../src/savedFilters.js')
const {ALL_VIEW_ID, findView, viewFilters, viewNameTaken, viewStatus} =
  await import('../../src/savedViews.js')
const {sameFilters} = await import('../../src/filterUrl.js')
const {newCondition, newGroup, serializeNode} = await import(
  '../../src/filterBuilder.js'
)
const {tagFilter, textFilter} = await import('../../src/filterDefinitions.js')
const {taskStatusFilter} = await import('../../src/taskConstants.js')

const _ = s => s
const title = textFilter(_, {label: 'Title', rule: 'MatchesTitleSubstringOf'})
const tags = tagFilter(_)
const status = taskStatusFilter(_)
const sections = [title, tags]

const titlePill = {
  sectionId: title.id,
  rule: {name: 'MatchesTitleSubstringOf', values: ['x']},
}
const tagPill = {sectionId: tags.id, rule: {name: 'HasTag', values: ['ToDo']}}
const openPill = {
  sectionId: status.id,
  rule: {name: 'Status', values: ['Open']},
}

function orTree() {
  const group = newGroup('or')
  group.children = [
    newCondition('HasTag', ['ToDo']),
    newCondition('HasTag', ['Done']),
  ]
  return group
}

beforeEach(() => {
  localStorage.clear()
  tree.id = 'tree1'
})

describe('saved views in storage', () => {
  it('saves views with pills and tree next to old filters', () => {
    const rules = {function: 'and', invert: false, rules: [{name: 'HasTag'}]}
    saveFilter('people', 'old', rules)
    const view = saveView('people', 'new', {
      pills: [tagPill],
      tree: null,
      rules,
    })
    expect(view).toMatchObject({name: 'new', pills: [tagPill], tree: null})
    const names = loadSavedFilters('people').map(f => f.name)
    expect(names).toEqual(['new', 'old'])
  })

  it('keeps views without server rules', () => {
    saveView('tasks', 'Open', {pills: [openPill], tree: null})
    const [view] = loadSavedFilters('tasks')
    expect(view.pills).toEqual([openPill])
    expect('rules' in view).toBe(false)
  })

  it('updates a view by id and keeps its name', () => {
    const view = saveView('tasks', 'Open', {pills: [openPill]})
    const updated = saveView('tasks', '', {pills: [titlePill]}, view.id)
    expect(updated).toMatchObject({id: view.id, name: 'Open'})
    expect(loadSavedFilters('tasks')).toEqual([updated])
  })

  it('does not bring back a deleted view on update', () => {
    const view = saveView('tasks', 'Open', {pills: [openPill]})
    deleteSavedFilter(view.id)
    expect(saveView('tasks', '', {pills: []}, view.id)).toBe(null)
    expect(loadSavedFilters('tasks')).toEqual([])
  })

  it('renames views', () => {
    const view = saveView('tasks', 'Open', {pills: [openPill]})
    expect(renameSavedFilter(view.id, 'To do')).toMatchObject({name: 'To do'})
    expect(loadSavedFilters('tasks')[0].name).toBe('To do')
    expect(renameSavedFilter('missing', 'x')).toBe(null)
  })
})

describe('view filters', () => {
  it('has no filters for "All"', () => {
    expect(viewFilters(undefined, sections)).toEqual({pills: [], tree: null})
  })

  it('takes the pills and tree of a view', () => {
    const tree_ = orTree()
    expect(viewFilters({pills: [openPill], tree: tree_}, sections)).toEqual({
      pills: [openPill],
      tree: tree_,
    })
  })

  it('shows the rules of an old filter as pills if possible', () => {
    const group = newGroup()
    group.children = [newCondition('HasTag', ['ToDo'])]
    const view = {rules: serializeNode(group)}
    expect(viewFilters(view, sections)).toEqual({pills: [tagPill], tree: null})
  })

  it('keeps the rules of an old filter as a tree otherwise', () => {
    const view = {rules: serializeNode(orTree())}
    const {pills, tree: result} = viewFilters(view, sections)
    expect(pills).toEqual([])
    expect(serializeNode(result)).toEqual(view.rules)
  })

  it('compares filters regardless of pill order and tree ids', () => {
    expect(
      sameFilters(
        {pills: [titlePill, tagPill], tree: null},
        {pills: [tagPill, titlePill], tree: null}
      )
    ).toBe(true)
    expect(sameFilters({pills: [titlePill]}, {pills: [tagPill]})).toBe(false)
    expect(
      sameFilters({pills: [], tree: orTree()}, {pills: [], tree: orTree()})
    ).toBe(true)
    expect(
      sameFilters({pills: [], tree: orTree()}, {pills: [], tree: null})
    ).toBe(false)
  })
})

describe('view status', () => {
  const views = [
    {id: 'a', name: 'Open', pills: [openPill], tree: null},
    {id: 'b', name: 'Tagged', pills: [tagPill], tree: null},
  ]

  it('finds views by id, with "All" for unknown ids', () => {
    expect(findView(views, 'b').name).toBe('Tagged')
    expect(findView(views, ALL_VIEW_ID)).toBe(undefined)
    expect(viewStatus(views, 'gone', {pills: []}, sections)).toMatchObject({
      selectedId: ALL_VIEW_ID,
      modified: false,
    })
  })

  it('is modified when the filters differ from the view', () => {
    const filters = {pills: [openPill], tree: null}
    expect(viewStatus(views, 'a', filters, sections).modified).toBe(false)
    expect(viewStatus(views, 'b', filters, sections).modified).toBe(true)
    expect(viewStatus(views, ALL_VIEW_ID, filters, sections).modified).toBe(
      true
    )
  })

  it('is modified by another layout, except for "All"', () => {
    const boardViews = [{...views[0], layout: 'board'}]
    const filters = {pills: [openPill], tree: null}
    const status = (id, layout) =>
      viewStatus(boardViews, id, filters, sections, {
        layout,
        defaultLayout: 'list',
      }).modified
    expect(status('a', 'board')).toBe(false)
    expect(status('a', 'list')).toBe(true)
    const none = {pills: [], tree: null}
    for (const layout of ['list', 'board']) {
      expect(
        viewStatus(boardViews, ALL_VIEW_ID, none, sections, {
          layout,
          defaultLayout: 'list',
        }).modified
      ).toBe(false)
    }
  })

  it('checks names ignoring case and space, except for the renamed view', () => {
    expect(viewNameTaken(views, ' open ')).toBe(true)
    expect(viewNameTaken(views, 'Open', 'a')).toBe(false)
    expect(viewNameTaken(views, 'Done')).toBe(false)
  })
})
