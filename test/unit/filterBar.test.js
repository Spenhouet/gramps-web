import {describe, it, expect} from 'vitest'
import {
  associationsFilter,
  barSections,
  chipLabel,
  privacyFilter,
  tagFilter,
  textFilter,
  withCounts,
  yearsFilter,
} from '../../src/filterDefinitions.js'
import {
  matchingEntries,
  toggleEntry,
} from '../../src/components/GrampsjsFilterCheckboxes.js'
import {popoverLeft} from '../../src/components/GrampsjsFilters.js'
import {filterTasks, taskStatusFilter} from '../../src/taskConstants.js'

const _ = s => s
const name = textFilter(_, {label: 'Name', rule: 'SearchName'})
const birth = yearsFilter(_, {label: 'Birth year', rule: 'HasBirth'})
const status = taskStatusFilter(_)
const privacy = privacyFilter(_, {rule: 'PeoplePrivate'})
const associations = associationsFilter(_, {
  HasNote: 'People with <count> notes',
})
const rule = (n, value) => ({name: n, values: [value]})

describe('chipLabel', () => {
  it('is the section label without rules', () => {
    expect(chipLabel(_, status, [])).toBe('Status')
  })

  it('adds the values of the active rules', () => {
    const rules = [rule('Status', 'Open'), rule('Status', 'Blocked')]
    expect(chipLabel(_, status, rules)).toBe('Status: Open, Blocked')
    expect(chipLabel(_, tagFilter(_), [rule('HasTag', 'ToDo')])).toBe(
      'Tags: ToDo'
    )
  })

  it('shows a span of years and a single year', () => {
    const span = {name: 'HasBirth', values: ['between 1800 and 1850', '', '']}
    const year = {name: 'HasBirth', values: ['between 1800 and 1800', '', '']}
    expect(chipLabel(_, birth, [span])).toBe('Birth year: 1800-1850')
    expect(chipLabel(_, birth, [year])).toBe('Birth year: 1800')
  })
})

describe('barSections', () => {
  const sections = [name, birth, associations, privacy]

  it('offers the rarely used sections in the menu', () => {
    const {chips, more} = barSections(sections, [])
    expect(chips).toEqual([name, birth])
    expect(more).toEqual([associations, privacy])
  })

  it('shows a rarely used section with rules as a chip', () => {
    const pills = [{sectionId: 'privacy', rule: {name: 'PeoplePrivate'}}]
    const {chips, more} = barSections(sections, pills)
    expect(chips).toEqual([name, birth, privacy])
    expect(more).toEqual([associations])
  })
})

describe('withCounts', () => {
  const task = (s, p) => ({
    attribute_list: [
      {type: 'Status', value: s},
      {type: 'Priority', value: p},
    ],
  })
  const tasks = [task('Open', '1'), task('Open', '9'), task('Done', '1')]
  const countOf = rules => filterTasks(tasks, rules).length

  it('counts the objects of each entry', () => {
    const counts = withCounts(status, [], countOf).entries.map(e => e.count)
    expect(counts).toEqual([2, 0, 0, 1])
  })

  it('applies the rules of the other sections but not its own', () => {
    const rules = [rule('Status', 'Done'), rule('Priority', 'High')]
    const counts = withCounts(status, rules, countOf).entries.map(e => e.count)
    expect(counts).toEqual([1, 0, 0, 1])
  })
})

describe('filter checkboxes', () => {
  const entries = status.entries

  it('finds the entries containing the search text', () => {
    expect(matchingEntries(entries, '')).toEqual([0, 1, 2, 3])
    expect(matchingEntries(entries, ' DONE ')).toEqual([3])
    expect(matchingEntries(entries, 'pro')).toEqual([1])
    expect(matchingEntries(entries, 'xyz')).toEqual([])
  })

  it('toggles an entry and keeps the order of the entries', () => {
    const done = [entries[3].rule]
    expect(toggleEntry(entries, done, 0, true)).toEqual([
      entries[0].rule,
      entries[3].rule,
    ])
    expect(toggleEntry(entries, done, 3, false)).toEqual([])
  })
})

describe('popoverLeft', () => {
  it('starts at the anchor while the popover fits', () => {
    expect(popoverLeft(100, 300, 800)).toBe(100)
  })

  it('moves left to stay inside the container', () => {
    expect(popoverLeft(600, 300, 800)).toBe(500)
    expect(popoverLeft(50, 400, 360)).toBe(0)
  })
})
