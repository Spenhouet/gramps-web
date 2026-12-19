import {describe, it, expect, beforeEach, vi} from 'vitest'

import {
  MATCH_ALL_RULES,
  cacheFilters,
  cachedFilters,
  createFilter,
  customFilterToView,
  deleteFilter,
  encodeViewComment,
  fetchFilters,
  flatRules,
  parseViewComment,
  uniqueName,
  updateFilter,
  viewToCustomFilter,
} from '../../src/sharedViews.js'
import {loadSavedFilters, saveView} from '../../src/savedFilters.js'
import {viewFilters, viewStatus} from '../../src/savedViews.js'
import {tagFilter, textFilter} from '../../src/filterDefinitions.js'
import {
  taskAssigneeFilter,
  taskPriorityFilter,
  taskStatusFilter,
} from '../../src/taskConstants.js'
import '../../src/components/GrampsjsSavedViews.js'

const _ = s => s
const title = textFilter(_, {label: 'Title', rule: 'MatchesTitleSubstringOf'})
const tags = tagFilter(_)
const status = taskStatusFilter(_)
const priority = taskPriorityFilter(_)
const taskSections = [title, status, priority, tags]
const todo = {name: 'HasTag', values: ['ToDo']}

const titlePill = {
  sectionId: title.id,
  rule: {name: 'MatchesTitleSubstringOf', values: ['Records']},
}
const pill = (section, name, value) => ({
  sectionId: section.id,
  rule: {name, values: [value]},
})

describe('the comment of a shared view', () => {
  it('holds the view as JSON and reads it back', () => {
    const view = {
      id: 'v1',
      pills: [titlePill],
      tree: null,
      sort: 'priority',
      layout: 'board',
    }
    const data = parseViewComment(encodeViewComment(view, 'tasks'))
    expect(data).toEqual({
      grampsWebView: 1,
      id: 'v1',
      list: 'tasks',
      pills: [titlePill],
      tree: null,
      sort: 'priority',
      layout: 'board',
    })
  })

  it('is no view for other comments', () => {
    expect(parseViewComment('')).toBe(null)
    expect(parseViewComment('People born in Lyon')).toBe(null)
    expect(parseViewComment('{"a": 1}')).toBe(null)
    expect(parseViewComment('{broken')).toBe(null)
    expect(parseViewComment(undefined)).toBe(null)
  })
})

describe('flatRules', () => {
  const a = {name: 'A', values: ['1']}
  const b = {name: 'B', values: ['2']}
  const c = {name: 'C'}

  it('keeps a flat group', () => {
    expect(flatRules({function: 'or', invert: true, rules: [a, b]})).toEqual({
      function: 'or',
      invert: true,
      rules: [a, b],
      exact: true,
    })
  })

  it('merges nested "and" groups into an "and" filter', () => {
    const json = {
      function: 'and',
      rules: [a, {function: 'and', rules: [b, {function: 'or', rules: [c]}]}],
    }
    expect(flatRules(json)).toEqual({
      function: 'and',
      invert: false,
      rules: [a, b, c],
      exact: true,
    })
  })

  it('leaves out groups a flat filter cannot hold', () => {
    const json = {function: 'and', rules: [a, {function: 'or', rules: [b, c]}]}
    expect(flatRules(json)).toEqual({
      function: 'and',
      invert: false,
      rules: [a],
      exact: false,
    })
    const or = {function: 'or', rules: [a, {function: 'and', rules: [b, c]}]}
    expect(flatRules(or).rules).toEqual([])
    expect(flatRules(or).exact).toBe(false)
  })

  it('has no rules for no filter', () => {
    expect(flatRules(undefined).rules).toEqual([])
  })
})

describe('viewToCustomFilter', () => {
  it('holds the Gramps rules of a task view', () => {
    const view = {
      id: 'v1',
      name: 'Open urgent',
      pills: [
        titlePill,
        pill(status, 'Status', 'Open'),
        pill(status, 'Status', 'In Progress'),
        pill(priority, 'Priority', 'High'),
        pill(priority, 'Priority', 'Medium'),
      ],
      tree: null,
      rules: {function: 'and', invert: false, rules: [titlePill.rule]},
      sort: 'priority',
    }
    const filter = viewToCustomFilter(view, {
      list: 'tasks',
      namespace: 'sources',
      sections: taskSections,
      baseRules: [todo],
    })
    expect(filter.name).toBe('Open urgent')
    expect(filter.function).toBe('and')
    expect(filter.invert).toBe(false)
    expect(filter.rules).toEqual([
      todo,
      {
        name: 'HasAttribute',
        values: ['Status', '^(?:Open|In Progress)$'],
        regex: true,
      },
      {
        name: 'HasAttribute',
        values: ['Priority', '^(?:[0-4]|5)$'],
        regex: true,
      },
      titlePill.rule,
    ])
    expect(parseViewComment(filter.comment)).toMatchObject({
      id: 'v1',
      list: 'tasks',
      sort: 'priority',
    })
  })

  it('escapes the statuses for the regular expression', () => {
    const rules = status.grampsRules([{name: 'Status', values: ['a.b (c)']}])
    expect(rules[0].values[1]).toBe('^(?:a\\.b \\(c\\))$')
    expect(new RegExp(rules[0].values[1]).test('a.b (c)')).toBe(true)
    expect(new RegExp(rules[0].values[1]).test('axb (c)')).toBe(false)
  })

  it('matches the priorities of each label', () => {
    const [rule] = priority.grampsRules([
      {name: 'Priority', values: ['High']},
      {name: 'Priority', values: ['Low']},
    ])
    const pattern = new RegExp(rule.values[1])
    expect(['0', '1', '4', '6', '9'].every(v => pattern.test(v))).toBe(true)
    expect(['5', '10', ''].some(v => pattern.test(v))).toBe(false)
  })

  it('keeps assignees as the Assignee attribute', () => {
    const selected = [{name: 'Assignee', values: ['Anna']}]
    const assignee = taskAssigneeFilter(x => x, [], {selected})
    const one = [{name: 'Assignee', values: ['Anna']}]
    const two = [...one, {name: 'Assignee', values: ['Bert.B']}]
    expect(assignee.grampsRules(one)).toEqual([
      {name: 'HasAttribute', values: ['Assignee', '^(?:Anna)$'], regex: true},
    ])
    const [rule] = assignee.grampsRules(two)
    const pattern = new RegExp(rule.values[1])
    expect(['Anna', 'Bert.B'].every(v => pattern.test(v))).toBe(true)
    expect(['Annabel', 'BertXB', ''].some(v => pattern.test(v))).toBe(false)
    expect(assignee.grampsRules([])).toEqual([])
  })

  it('leaves Unassigned and "Assigned to me" out of the custom filter', () => {
    const assignee = taskAssigneeFilter(x => x, [])
    const unassigned = {name: 'Assignee', values: ['']}
    const toMe = {name: 'AssignedToMe', values: []}
    expect(assignee.grampsRules([unassigned])).toBe(null)
    expect(assignee.grampsRules([toMe])).toBe(null)
  })

  it('keeps an "or" filter without rules of the list', () => {
    const rules = {
      function: 'or',
      invert: false,
      rules: [{name: 'A'}, {name: 'B'}],
    }
    const filter = viewToCustomFilter(
      {id: 'v', name: 'x', rules, pills: [], tree: null},
      {list: 'people', namespace: 'people'}
    )
    expect(filter.function).toBe('or')
    expect(filter.rules).toEqual(rules.rules)
  })

  it('matches everything if no filter is for Gramps', () => {
    const filter = viewToCustomFilter(
      {id: 'v', name: 'Sorted', pills: [], tree: null, sort: '-change'},
      {list: 'families', namespace: 'families'}
    )
    expect(filter.rules).toEqual([{name: MATCH_ALL_RULES.families}])
  })
})

describe('customFilterToView', () => {
  const options = {list: 'tasks', namespace: 'sources'}

  it('reads a view saved by the app', () => {
    const view = {
      id: 'v1',
      name: 'Open',
      pills: [pill(status, 'Status', 'Open')],
      tree: null,
      sort: 'title',
    }
    const filter = viewToCustomFilter(view, {
      ...options,
      sections: taskSections,
      baseRules: [todo],
    })
    const read = customFilterToView(filter, options)
    expect(read).toMatchObject({
      id: 'v1',
      namespace: 'tasks',
      name: 'Open',
      pills: view.pills,
      tree: null,
      sort: 'title',
    })
    expect(viewFilters(read, [title, tags])).toEqual({
      pills: view.pills,
      tree: null,
    })
  })

  it('leaves the views of other lists out', () => {
    const filter = viewToCustomFilter(
      {id: 'v1', name: 'Open', pills: [], tree: null},
      options
    )
    expect(
      customFilterToView(filter, {list: 'sources', namespace: 'sources'})
    ).toBe(null)
  })

  it('reads a filter made in Gramps desktop as a view of its rules', () => {
    const filter = {
      name: 'Lyon',
      comment: 'sources from Lyon',
      function: 'or',
      invert: false,
      rules: [{name: 'HasSource', values: ['Lyon', '', '', ''], regex: false}],
    }
    expect(customFilterToView(filter, options)).toBe(null)
    const view = customFilterToView(filter, {
      list: 'sources',
      namespace: 'sources',
    })
    expect(view).toEqual({
      id: 'gramps:Lyon',
      namespace: 'sources',
      name: 'Lyon',
      rules: {function: 'or', invert: false, rules: filter.rules},
    })
  })

  it('keeps the rules of a filter saved before views existed', () => {
    const rules = {
      function: 'and',
      rules: [{name: 'A'}, {function: 'or', rules: [{name: 'B'}, {name: 'C'}]}],
    }
    const filter = viewToCustomFilter(
      {id: 'old', name: 'Old', rules},
      {list: 'people', namespace: 'people'}
    )
    expect(filter.rules).toEqual([{name: 'A'}])
    const view = customFilterToView(filter, {
      list: 'people',
      namespace: 'people',
    })
    expect(view.rules).toEqual(rules)
    expect(view.pills).toBeUndefined()
  })
})

describe('uniqueName', () => {
  it('numbers a taken name', () => {
    expect(uniqueName('Open', [])).toBe('Open')
    expect(uniqueName('Open', ['open', 'Open (2)'])).toBe('Open (3)')
  })
})

describe('the server', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('caches the filters of each namespace', async () => {
    const filters = [{name: 'A', rules: [{name: 'Everyone'}]}]
    const appState = {apiGet: vi.fn(async () => ({data: {filters}}))}
    expect(await fetchFilters(appState, 'people')).toEqual(filters)
    expect(appState.apiGet).toHaveBeenCalledWith('/api/filters/people', {
      background: true,
    })
    expect(cachedFilters('people')).toEqual(filters)
    expect(cachedFilters('events')).toEqual([])
    cacheFilters('events', [])
    expect(cachedFilters('people')).toEqual(filters)
  })

  it('keeps the cache if the server cannot be reached', async () => {
    cacheFilters('people', [{name: 'A'}])
    const appState = {apiGet: async () => ({error: 'Network error'})}
    expect(await fetchFilters(appState, 'people')).toBe(null)
    expect(cachedFilters('people')).toEqual([{name: 'A'}])
  })

  it('tells why a write failed', async () => {
    const reply = status => async () =>
      status ? {error: 'x', errorDetail: {status}} : {data: {}}
    const appState = {
      apiPost: vi.fn(reply(0)),
      apiPut: vi.fn(reply(403)),
      apiDelete: vi.fn(reply(undefined)),
    }
    const filter = {name: 'A b', rules: []}
    expect(await createFilter(appState, 'people', filter)).toBe('ok')
    expect(appState.apiPost).toHaveBeenCalledWith(
      '/api/filters/people',
      filter,
      {dbChanged: false, saving: false}
    )
    expect(await updateFilter(appState, 'people', filter)).toBe('denied')
    appState.apiDelete = vi.fn(async () => ({error: 'x', errorDetail: {}}))
    expect(await deleteFilter(appState, 'people', 'A b')).toBe('failed')
    expect(appState.apiDelete.mock.calls[0][0]).toBe(
      '/api/filters/people/A%20b'
    )
    appState.apiPost = reply(422)
    expect(await createFilter(appState, 'people', filter)).toBe('exists')
    appState.apiPost = reply(405)
    expect(await createFilter(appState, 'people', filter)).toBe('denied')
  })
})

describe('viewStatus with the sort order and layout', () => {
  const view = {id: 'v', name: 'V', pills: [], tree: null, sort: 'title'}

  it('is modified when the sort order differs from the view', () => {
    const status = (sort, extra = {}) =>
      viewStatus([view], 'v', {pills: [], tree: null}, [], {
        sort,
        defaultSort: 'status',
        ...extra,
      }).modified
    expect(status('title')).toBe(false)
    expect(status('priority')).toBe(true)
    expect(status('title', {layout: 'board'})).toBe(true)
    expect(status('title', {layout: 'board', defaultLayout: 'board'})).toBe(
      false
    )
  })

  it('takes the default sort order for "All" and views without one', () => {
    const old = {id: 'o', name: 'O', pills: [], tree: null}
    const opts = {defaultSort: 'name'}
    const filters = {pills: [], tree: null}
    expect(viewStatus([old], 'o', filters, [], opts).modified).toBe(false)
    expect(
      viewStatus([old], 'o', filters, [], {...opts, sort: '-name'}).modified
    ).toBe(true)
    expect(viewStatus([], '', filters, [], opts).modified).toBe(false)
    expect(
      viewStatus([], '', filters, [], {...opts, sort: 'name'}).modified
    ).toBe(false)
  })

  it('saves the sort order and layout of a view in this browser', () => {
    localStorage.clear()
    saveView('tasks', 'V', {pills: [], sort: 'title', layout: 'board'})
    saveView('tasks', 'W', {pills: [], sort: '', layout: ''})
    const [v, w] = loadSavedFilters('tasks')
    expect(v).toMatchObject({sort: 'title', layout: 'board'})
    expect('sort' in w || 'layout' in w).toBe(false)
  })
})

describe('<grampsjs-saved-views>', () => {
  const views = [
    {id: 'a', name: 'Mine'},
    {id: 'b', name: 'Shared', shared: true, readonly: true},
  ]

  async function mount(props) {
    const el = document.createElement('grampsjs-saved-views')
    el.appState = {i18n: {strings: {}, lang: 'en'}}
    Object.assign(el, {views, ...props})
    document.body.appendChild(el)
    await el.updateComplete
    return el
  }

  const texts = (el, sel) =>
    [...el.renderRoot.querySelectorAll(sel)].map(i =>
      i.textContent.replace(/\s+/g, ' ').trim()
    )
  const labels = el =>
    [...el.renderRoot.querySelectorAll('md-icon-button.action')].map(b =>
      b.getAttribute('aria-label')
    )

  it('shows the views as a menu with their counts and "+"', async () => {
    const el = await mount({menu: true, selectedId: 'a', counts: {a: 3}})
    const button = el.renderRoot.querySelector('#views-button')
    expect(button.textContent).toContain('Mine')
    expect(button.textContent).toContain('3')
    expect(texts(el, '#views-menu md-menu-item')).toEqual([
      'All',
      'Mine 3',
      'Shared',
      'New view',
      'Rename',
      'Delete',
    ])
    expect(el.renderRoot.querySelector('[role="tab"]')).toBe(null)
    expect(labels(el)).toEqual([])
    el.remove()
  })

  it('offers to save or discard the changes of a modified view', async () => {
    const el = await mount({menu: true, selectedId: 'a', modified: true})
    expect(labels(el)).toEqual(['Save changes to Mine', 'Discard changes'])
    expect(el.renderRoot.querySelector('#views-button .dot')).not.toBe(null)
    const events = []
    el.addEventListener('saved-views:update', e => events.push(e.detail))
    el.addEventListener('saved-views:reset', () => events.push('reset'))
    el.renderRoot.querySelector('#save-view-button').click()
    el.renderRoot.querySelector('#reset-view-button').click()
    expect(events).toEqual([{id: 'a'}, 'reset'])
    el.remove()
  })

  it('offers only "+" on a modified "All"', async () => {
    const el = await mount({selectedId: '', modified: true})
    expect(labels(el)).toEqual(['New view from the current filters'])
    expect(el.renderRoot.querySelector('.dot')).toBe(null)
    el.remove()
  })

  it('shows the buttons on the tab of a modified view', async () => {
    const el = await mount({selectedId: 'a', modified: true})
    const tab = el.renderRoot.querySelector('.tab.selected')
    expect(tab.querySelector('.dot')).not.toBe(null)
    expect(
      [...tab.querySelectorAll('md-icon-button')].map(b =>
        b.getAttribute('aria-label')
      )
    ).toEqual(['Save changes to Mine', 'Discard changes', 'View options'])
    expect(labels(el).at(-1)).toBe('New view from the current filters')
    el.remove()
  })

  it('only selects and resets a view this user cannot change', async () => {
    const el = await mount({menu: true, selectedId: 'b', modified: true})
    expect(texts(el, '#views-menu md-menu-item')).toEqual([
      'All',
      'Mine',
      'Shared',
      'New view',
    ])
    expect(labels(el)).toEqual(['Discard changes'])
    el.remove()
  })

  it('says who sees a new view and keeps the taken names', async () => {
    const el = await mount({shared: true, takenNames: ['Done']})
    await el._openDialog('save')
    await el.updateComplete
    expect(el.renderRoot.querySelector('.hint').textContent).toContain(
      'Visible to all users of this tree.'
    )
    expect(el._nameTaken('done')).toBe(true)
    expect(el._nameTaken('mine')).toBe(true)
    expect(el._nameTaken('New')).toBe(false)
    el.shared = false
    await el.updateComplete
    expect(el.renderRoot.querySelector('.hint').textContent).toContain(
      'Saved in this browser only.'
    )
    el.remove()
  })
})
