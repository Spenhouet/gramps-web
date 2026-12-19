import {describe, it, expect, vi} from 'vitest'
import {
  CREATORS_ENDPOINT,
  creatorsFromChanges,
  fetchTaskCreators,
  taskCreator,
} from '../../src/taskCreators.js'
import {filterTasks, taskCreatorFilter} from '../../src/taskConstants.js'

function change(handle, user) {
  return {
    obj_class: 'Source',
    obj_handle: handle,
    trans_type: 0,
    connection: {user},
  }
}

const doe = {name: 'jdoe', full_name: 'jdoe'}
const john = {name: 'jsmith', full_name: 'John Smith'}

describe('creators', () => {
  it('map handles to the users that added them', () => {
    const creators = creatorsFromChanges([
      change('a', doe),
      change('b', null),
      change('c', {name: 'x'}),
      change('a', john),
    ])
    // the latest addition counts, changes without a user are left out
    expect([...creators.entries()]).toEqual([
      ['a', {name: 'jsmith', full_name: 'John Smith'}],
      ['c', {name: 'x', full_name: ''}],
    ])
    expect(taskCreator({handle: 'a'}, creators)).toBe(creators.get('a'))
    expect(taskCreator({handle: 'a'}, null)).toBeUndefined()
  })

  it('come with one request for all tasks', async () => {
    const apiGet = vi.fn(async () => ({data: [change('a', doe)]}))
    const creators = await fetchTaskCreators({
      apiGet,
      permissions: {canViewPrivate: true},
    })
    expect(apiGet).toHaveBeenCalledTimes(1)
    expect(apiGet.mock.calls[0][0]).toBe(CREATORS_ENDPOINT)
    expect(creators.get('a')).toEqual(doe)
  })

  it('are unknown on backends without the endpoint', async () => {
    const apiGet = vi.fn(async () => ({error: 'NOT FOUND'}))
    expect(
      await fetchTaskCreators({apiGet, permissions: {canViewPrivate: true}})
    ).toBeNull()
  })

  it('are unknown to users who may not view the history', async () => {
    const apiGet = vi.fn()
    expect(await fetchTaskCreators({apiGet, permissions: {}})).toBeNull()
    expect(apiGet).not.toHaveBeenCalled()
  })
})

describe('the creator filter', () => {
  const _ = s => s
  const creators = new Map([
    ['a', doe],
    ['b', john],
    ['c', doe],
  ])
  const tasks = ['a', 'b', 'c', 'd'].map(handle => ({handle}))

  it('lists the creators with their number of tasks', () => {
    const section = taskCreatorFilter(_, tasks, creators)
    expect(section.local).toBe(true)
    expect(section.entries).toEqual([
      {label: 'jdoe', count: 2, rule: {name: 'Creator', values: ['jdoe']}},
      {
        label: 'John Smith',
        count: 1,
        rule: {name: 'Creator', values: ['jsmith']},
      },
    ])
  })

  it('is hidden if the creators are unknown', () => {
    expect(taskCreatorFilter(_, tasks, null)).toBeNull()
  })

  it('keeps a filtered creator that no loaded task has', () => {
    const selected = [{name: 'Creator', values: ['gone']}]
    const section = taskCreatorFilter(_, [], creators, {selected})
    expect(section.entries).toEqual([
      {label: 'gone', count: 0, rule: {name: 'Creator', values: ['gone']}},
    ])
  })

  it('filters the tasks by creator, unless the creators are unknown', () => {
    const rules = [{name: 'Creator', values: ['jdoe']}]
    const result = filterTasks(tasks, rules, {creators})
    expect(result.map(t => t.handle)).toEqual(['a', 'c'])
    expect(filterTasks(tasks, rules)).toHaveLength(4)
  })
})
