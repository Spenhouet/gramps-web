import {describe, it, expect} from 'vitest'
import {
  filterTasks,
  linkedObjectKey,
  linkingHandles,
  taskChangedFilter,
  taskLinkedFilter,
} from '../../src/taskConstants.js'
import {ruleSummary} from '../../src/filterDefinitions.js'

const _ = s => s
const DAY = 24 * 60 * 60
const NOW = 1_800_000_000

const task = (handle, {change = NOW, notes = []} = {}) => ({
  handle,
  change,
  note_list: notes,
  attribute_list: [],
})

describe('last changed filter', () => {
  const tasks = [
    task('today'),
    task('week', {change: NOW - 6 * DAY}),
    task('month', {change: NOW - 20 * DAY}),
    task('old', {change: NOW - 90 * DAY}),
  ]
  const [week, month, older] = taskChangedFilter(_).entries.map(e => e.rule)
  const handles = rules =>
    filterTasks(tasks, rules, {now: NOW}).map(t => t.handle)

  it('is a local section behind the menu', () => {
    const section = taskChangedFilter(_)
    expect(section.local).toBe(true)
    expect(section.more).toBe(true)
  })

  it('keeps tasks changed within the days', () => {
    expect(handles([week])).toEqual(['today', 'week'])
    expect(handles([month])).toEqual(['today', 'week', 'month'])
  })

  it('keeps tasks changed before the days', () => {
    expect(handles([older])).toEqual(['old'])
  })

  it('keeps tasks matching any of the entries', () => {
    expect(handles([week, older])).toEqual(['today', 'week', 'old'])
  })
})

describe('linked object filter', () => {
  const person = {
    backlinks: {note: ['n1', 'n9'], family: ['f1']},
    extended: {citations: [{source_handle: 'cited'}, {}]},
  }
  const rule = {
    name: 'LinkedObject',
    values: ['person', 'p1', 'Anna Sample (I0001)'],
  }
  const tasks = [
    task('noted', {notes: ['n1']}),
    task('cited'),
    task('other', {notes: ['n2']}),
  ]

  it('collects the linking notes and cited sources', () => {
    expect(linkingHandles(person)).toEqual({
      notes: ['n1', 'n9'],
      sources: ['cited'],
    })
    expect(linkingHandles(undefined)).toEqual({notes: [], sources: []})
  })

  it('keeps tasks whose note links to the object or that it cites', () => {
    const linked = {[linkedObjectKey(rule)]: linkingHandles(person)}
    expect(filterTasks(tasks, [rule], {linked}).map(t => t.handle)).toEqual([
      'noted',
      'cited',
    ])
  })

  it('keeps no task while the links are unknown', () => {
    expect(filterTasks(tasks, [rule])).toEqual([])
  })

  it('shows the object label in the chip', () => {
    const section = taskLinkedFilter(_)
    expect(section.local).toBe(true)
    expect(ruleSummary(_, section, rule)).toBe('Anna Sample (I0001)')
  })
})
