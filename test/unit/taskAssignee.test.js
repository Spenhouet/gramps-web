import {beforeEach, describe, it, expect, vi} from 'vitest'
import {
  assigneeOptions,
  assigneePeople,
  avatarColor,
  clearTaskUsersCache,
  contrastWithWhite,
  countValues,
  darkenForWhiteText,
  fetchTaskUsers,
  initial,
  isUser,
  taskAssignee,
  userLabel,
  withAssignee,
} from '../../src/taskAssignee.js'
import {
  ASSIGNED_TO_ME_RULE,
  filterTasks,
  taskAssigneeFilter,
} from '../../src/taskConstants.js'

function task(handle, assignee) {
  return {
    handle,
    attribute_list: [
      {type: 'Status', value: 'Open'},
      ...(assignee === undefined ? [] : [{type: 'Assignee', value: assignee}]),
    ],
  }
}

const handles = tasks => tasks.map(t => t.handle)

const users = [
  {name: 'jsmith', full_name: 'John Smith'},
  {name: 'alice', full_name: ''},
]

describe('the assignee', () => {
  it('is the trimmed Assignee attribute, or empty', () => {
    expect(taskAssignee(task('a', ' alice '))).toBe('alice')
    expect(taskAssignee(task('a'))).toBe('')
    expect(taskAssignee({})).toBe('')
  })

  it('is set or removed in the attribute list', () => {
    const list = task('a', 'alice').attribute_list
    expect(withAssignee(list, 'jsmith')).toEqual([
      {type: 'Status', value: 'Open'},
      {_class: 'SrcAttribute', type: 'Assignee', value: 'jsmith'},
    ])
    expect(withAssignee(list, '')).toEqual([{type: 'Status', value: 'Open'}])
    expect(withAssignee(undefined, '')).toEqual([])
  })

  it('shows the full name of a user, else the value itself', () => {
    expect(userLabel('jsmith', users)).toBe('John Smith')
    expect(userLabel('alice', users)).toBe('alice')
    expect(userLabel('John', users)).toBe('John')
    expect(assigneePeople(task('a', 'jsmith'), users)).toEqual([
      {name: 'jsmith', label: 'John Smith'},
    ])
    expect(assigneePeople(task('a'), users)).toEqual([])
  })

  it('is the signed-in user by user name or full name', () => {
    const me = users[0]
    expect(isUser('jsmith', me)).toBe(true)
    expect(isUser('john smith', me)).toBe(true)
    expect(isUser('John', me)).toBe(false)
    expect(isUser('', me)).toBe(false)
    expect(isUser('jsmith', null)).toBe(false)
  })

  it('is picked from the users, sorted by label, plus any other value', () => {
    expect(assigneeOptions(users, 'jdoe')).toEqual([
      {name: 'alice', label: 'alice'},
      {name: 'jdoe', label: 'jdoe'},
      {name: 'jsmith', label: 'John Smith'},
    ])
    expect(assigneeOptions(users, 'alice')).toHaveLength(2)
  })
})

describe('the users of a task', () => {
  beforeEach(() => {
    clearTaskUsersCache()
  })

  it('are asked for once, and without me with one request', async () => {
    const apiGet = vi.fn(async url =>
      url === '/api/users/-/'
        ? {data: {name: 'me', full_name: 'Me'}}
        : {data: [{name: 'jdoe', full_name: 'jdoe'}]}
    )
    const appState = {apiGet, permissions: {}}
    const users = await fetchTaskUsers(appState, {withMe: false})
    expect(users).toEqual({
      users: [{name: 'jdoe', full_name: 'jdoe'}],
      me: null,
    })
    expect(apiGet).toHaveBeenCalledTimes(1)
    await fetchTaskUsers(appState)
    await fetchTaskUsers(appState)
    expect(apiGet.mock.calls.map(([url]) => url)).toEqual([
      '/api/transactions/history/users/?all=1',
      '/api/users/-/',
    ])
  })

  it('are asked for again after an error', async () => {
    const apiGet = vi.fn(async () => ({error: 'offline'}))
    const appState = {apiGet, permissions: {}}
    await fetchTaskUsers(appState, {withMe: false})
    await fetchTaskUsers(appState, {withMe: false})
    // the new request and the fallback, twice
    expect(apiGet).toHaveBeenCalledTimes(4)
  })

  it('are all users of the tree, from one request', async () => {
    const apiGet = vi.fn(async url =>
      url === '/api/users/-/'
        ? {data: {name: 'jsmith', full_name: 'John Smith'}}
        : {
            data: [
              {name: 'mmiller', full_name: 'Mary Miller'},
              {name: 'jsmith', full_name: 'John Smith'},
            ],
          }
    )
    const result = await fetchTaskUsers({
      apiGet,
      permissions: {canManageUsers: true},
    })
    expect(apiGet.mock.calls.map(([url]) => url).sort()).toEqual([
      '/api/transactions/history/users/?all=1',
      '/api/users/-/',
    ])
    expect(result.users).toEqual([
      {name: 'mmiller', full_name: 'Mary Miller'},
      {name: 'jsmith', full_name: 'John Smith'},
    ])
  })

  it('come from the history for non-owners on older backends, with the signed-in user', async () => {
    const apiGet = vi.fn(async url => {
      if (url === '/api/users/-/') {
        return {data: {name: 'me', full_name: 'Me Myself', email: 'x'}}
      }
      return url.includes('all=1')
        ? {error: 'Unprocessable Entity'}
        : {data: [{name: 'jdoe', full_name: 'jdoe'}]}
    })
    const result = await fetchTaskUsers({apiGet, permissions: {}})
    expect(apiGet).toHaveBeenCalledWith(
      '/api/transactions/history/users/',
      expect.anything()
    )
    expect(result).toEqual({
      users: [
        {name: 'jdoe', full_name: 'jdoe'},
        {name: 'me', full_name: 'Me Myself'},
      ],
      me: {name: 'me', full_name: 'Me Myself'},
    })
  })

  it('are all users of the tree for owners on older backends, without disabled ones', async () => {
    const apiGet = vi.fn(async url => {
      if (url === '/api/users/-/') {
        return {data: {name: 'owner', full_name: ''}}
      }
      return url.includes('all=1')
        ? {error: 'Unprocessable Entity'}
        : {
            data: [
              {name: 'owner', full_name: '', role: 4},
              {name: 'off', full_name: '', role: -1},
            ],
          }
    })
    const {users: list} = await fetchTaskUsers({
      apiGet,
      permissions: {canManageUsers: true},
    })
    expect(apiGet).toHaveBeenCalledWith('/api/users/', expect.anything())
    expect(list).toEqual([{name: 'owner', full_name: ''}])
  })

  it('are empty after errors', async () => {
    const apiGet = vi.fn(async () => ({error: 'Forbidden'}))
    expect(await fetchTaskUsers({apiGet, permissions: {}})).toEqual({
      users: [],
      me: null,
    })
  })
})

describe('counting values', () => {
  it('counts each value, sorted by label', () => {
    expect(countValues(['b', 'a', 'b'])).toEqual([
      {value: 'a', count: 1},
      {value: 'b', count: 2},
    ])
    const label = v => ({x: 'Zed', y: 'Amy'}[v])
    expect(countValues(['x', 'y'], label).map(e => e.value)).toEqual(['y', 'x'])
  })
})

describe('avatars', () => {
  it('show the first letter', () => {
    expect(initial('élodie')).toBe('É')
    expect(initial('')).toBe('')
  })

  it('have a colour per name that white text can be read on', () => {
    expect(avatarColor('Alice')).toBe(avatarColor('Alice'))
    for (const name of ['Alice', 'John', 'jdoe', 'Zoë', '']) {
      expect(contrastWithWhite(avatarColor(name))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('darken a light colour until white text has a contrast of 4.5', () => {
    expect(contrastWithWhite(darkenForWhiteText('#ffeb3b'))).toBeGreaterThan(
      4.49
    )
    expect(darkenForWhiteText('#1565c0')).toBe('#1565c0')
  })
})

describe('the assignee filter', () => {
  const _ = (s, ...args) => args.reduce((t, arg) => t.replace('%s', arg), s)
  const me = users[0]
  const tasks = [
    task('a', 'alice'),
    task('b', 'jsmith'),
    task('c', 'alice'),
    task('d'),
    task('e', ''),
  ]

  it('lists me first, the others and Unassigned with their counts', () => {
    const section = taskAssigneeFilter(_, tasks, {users, me})
    expect(section.local).toBe(true)
    expect(section.entries).toEqual([
      {label: 'Me (John Smith)', count: 1, rule: ASSIGNED_TO_ME_RULE},
      {label: 'alice', count: 2, rule: {name: 'Assignee', values: ['alice']}},
      {label: 'Unassigned', count: 2, rule: {name: 'Assignee', values: ['']}},
    ])
  })

  it('counts me by user name and by full name in one entry', () => {
    const mine = [task('a', 'jsmith'), task('b', 'John Smith')]
    const section = taskAssigneeFilter(_, mine, {users, me})
    expect(section.entries.map(({label, count}) => [label, count])).toEqual([
      ['Me (John Smith)', 2],
      ['Unassigned', 0],
    ])
  })

  it('shows full names, and other values as they are', () => {
    const others = [task('a', 'mmiller'), task('b', 'Old Name')]
    const withMary = [...users, {name: 'mmiller', full_name: 'Mary Miller'}]
    const section = taskAssigneeFilter(_, others, {users: withMary, me})
    expect(section.entries.map(entry => entry.label)).toEqual([
      'Me (John Smith)',
      'Mary Miller',
      'Old Name',
      'Unassigned',
    ])
  })

  it('names me by user name without a full name', () => {
    const section = taskAssigneeFilter(_, [], {
      users: [{name: 'alice', full_name: ''}],
      me: {name: 'alice', full_name: ''},
    })
    expect(section.entries[0].label).toBe('Me (alice)')
  })

  it('keeps my own entry if a saved filter selects it', () => {
    const selected = [{name: 'Assignee', values: ['jsmith']}]
    const section = taskAssigneeFilter(_, tasks, {users, me, selected})
    expect(section.entries.map(entry => entry.label)).toEqual([
      'Me (John Smith)',
      'alice',
      'John Smith',
      'Unassigned',
    ])
  })

  it('has no "Me" entry without a signed-in user', () => {
    const section = taskAssigneeFilter(_, [task('d')])
    expect(section.entries).toEqual([
      {label: 'Unassigned', count: 1, rule: {name: 'Assignee', values: ['']}},
    ])
  })

  it('keeps a filtered assignee that no loaded task has', () => {
    const selected = [{name: 'Assignee', values: ['Gone']}]
    const section = taskAssigneeFilter(_, [], {selected})
    expect(section.entries[0]).toEqual({
      label: 'Gone',
      count: 0,
      rule: {name: 'Assignee', values: ['Gone']},
    })
  })

  it('filters the tasks with any of the assignees', () => {
    const alice = [{name: 'Assignee', values: ['alice']}]
    expect(handles(filterTasks(tasks, alice))).toEqual(['a', 'c'])
    const none = [{name: 'Assignee', values: ['']}]
    expect(handles(filterTasks(tasks, none))).toEqual(['d', 'e'])
    expect(
      handles(filterTasks(tasks, [...none, ASSIGNED_TO_ME_RULE], {me}))
    ).toEqual(['b', 'd', 'e'])
  })

  it('filters nothing for "Me" without a signed-in user', () => {
    expect(filterTasks(tasks, [ASSIGNED_TO_ME_RULE])).toEqual([])
  })
})
