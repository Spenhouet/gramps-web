/*
Definitions of the filters offered in the filter panel of list views.

A view passes a list of sections to <grampsjs-filters>. Each section is
one collapsible part of the panel, with a `label` for its header, an
optional `pillLabel` for its pills, and an `editor` for its rules:

- 'years', 'text', 'type': one rule `rule` with parameters, where `index`
  and `numArgs` place the value among them; a 'years' section with an
  `endpoint`, e.g. 'people', shows how many objects match its input
- 'mime', 'objectType': one rule `rule` with parameters
- 'tags': one `HasTag` rule per selected tag
- 'object': one rule `rule` with the values `[objectType, handle, label]`
  of an object of one of the `objectTypes`, chosen in the object picker
- 'checkboxes': fixed rules, one per checked `entries` item,
  each an object `{label, rule}`; their pills show the entry label alone,
  or after the section's `pillLabel` if it has one

A section with `local: true` filters the loaded list in the view. Its rules
are never sent to the server, reported as `localFilters` next to `filters`.
The entries of a 'checkboxes' section may carry a `count` of the matching
objects, which the list shows next to them.

The filter bar shows a chip for each section. A section with `more: true`
is rarely used and offered in the bar's menu, until it has active rules.

All builders take the translation function `_` and return translated labels.

The active filters are pills, each an object `{sectionId, rule}`.
*/

import {filterMime} from './util.js'

export function yearsFilter(
  _,
  {label, rule, index = 0, numArgs = 3, endpoint = ''}
) {
  return {
    id: `${rule}:${index}`,
    label: _(label),
    editor: 'years',
    rule,
    index,
    numArgs,
    endpoint,
  }
}

export function textFilter(_, {label, rule, index = 0, numArgs = 1}) {
  return {
    id: `${rule}:${index}`,
    label: _(label),
    editor: 'text',
    rule,
    index,
    numArgs,
  }
}

export function typeFilter(
  _,
  {label, typeName, rule = 'HasType', index = 0, numArgs = 1}
) {
  return {
    id: `${rule}:${index}`,
    label: _(label).replace(/:$/, ''),
    editor: 'type',
    rule,
    typeName,
    index,
    numArgs,
  }
}

export function tagFilter(_) {
  return {
    id: 'HasTag',
    label: _('Tags'),
    pillLabel: _('Tag'),
    editor: 'tags',
    rule: 'HasTag',
  }
}

export function mimeFilter(_) {
  return {
    id: 'HasMedia:mime',
    label: _('_Media Type:').replace(/:$/, ''),
    editor: 'mime',
    rule: 'HasMedia',
  }
}

export function objectTypeFilter(_) {
  return {
    id: 'IsReferencedByObjectType',
    label: _('Subject'),
    editor: 'objectType',
    more: true,
    rule: 'IsReferencedByObjectType',
  }
}

// Rules without parameters from a `{rule: label}` map
export function propertiesFilter(_, props) {
  return {
    id: 'properties',
    label: _('Properties'),
    editor: 'checkboxes',
    more: true,
    entries: Object.entries(props).map(([name, label]) => ({
      label: _(label),
      rule: {name},
    })),
  }
}

// Rules for objects with at least one associated object, from a
// `{rule: label}` map where the label contains a `<count>` placeholder
export function associationsFilter(_, props) {
  return {
    id: 'associations',
    label: _('Associations'),
    editor: 'checkboxes',
    more: true,
    entries: Object.entries(props).map(([name, label]) => ({
      label: _(label)
        .replace(/<[^>]+>/, '')
        .replace(/\s+/g, ' ')
        .trim(),
      rule: {name, values: ['0', 'greater than']},
    })),
  }
}

export function privacyFilter(_, {rule, publicRule = ''}) {
  const entries = [{label: _('Private'), rule: {name: rule}}]
  if (publicRule) {
    entries.push({label: _('Not private'), rule: {name: publicRule}})
  }
  return {
    id: 'privacy',
    label: _('Privacy'),
    editor: 'checkboxes',
    more: true,
    entries,
  }
}

export function rulesEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

// A rule with `value` at the section's parameter index and empty strings
// for all other parameters
export function indexedRule(section, value) {
  const values = Array(section.numArgs).fill('')
  values[section.index] = value
  return {name: section.rule, values}
}

// The ways to filter by year: before or after a year, between two years
// and in one year
export const YEAR_MODES = ['before', 'after', 'between', 'exact']

// Gramps reads "before 1850" as the 50 years up to 1850, so open spans of
// years are spans from or to these years
const YEAR_MIN = 1
const YEAR_MAX = 9999

// The date of a years rule, in the English date syntax of the server.
// Before and after leave out the year itself.
export function yearsValue(mode, year, yearUntil = '') {
  switch (mode) {
    case 'before':
      return `between ${YEAR_MIN} and ${Number(year) - 1}`
    case 'after':
      return `between ${Number(year) + 1} and ${YEAR_MAX}`
    case 'exact':
      return `${year}`
    default:
      return `between ${year} and ${yearUntil}`
  }
}

// The rule for a span of years
export function yearsRule(section, yearFrom, yearUntil) {
  return indexedRule(section, yearsValue('between', yearFrom, yearUntil))
}

// The rule for a year in a mode of YEAR_MODES, or null while the input
// doesn't make one
export function yearsModeRule(section, mode, year, yearUntil = '') {
  const isYear = value => /^\d+$/.test(`${value}`.trim())
  if (!isYear(year)) {
    return null
  }
  if (mode === 'between') {
    if (!isYear(yearUntil) || Number(yearUntil) < Number(year)) {
      return null
    }
    return yearsRule(section, year, yearUntil)
  }
  if (mode === 'before' && Number(year) <= YEAR_MIN) {
    return null
  }
  return indexedRule(section, yearsValue(mode, year))
}

// The first and last year of a span in a years rule, or empty strings
export function parseYears(rule, index) {
  const match = (rule?.values?.[index] ?? '').match(/(\d+)\D+(\d+)/)
  return match ? [match[1], match[2]] : ['', '']
}

// The mode and years of a years rule as {mode, year, yearUntil}, where
// `year` is the year the user entered, also for before and after. A rule
// without years gives the mode between without years.
export function parseYearsRule(rule, index) {
  const value = rule?.values?.[index] ?? ''
  const [yearFrom, yearUntil] = parseYears(rule, index)
  if (yearFrom) {
    if (Number(yearFrom) === YEAR_MIN) {
      return {mode: 'before', year: `${Number(yearUntil) + 1}`, yearUntil: ''}
    }
    if (Number(yearUntil) === YEAR_MAX) {
      return {mode: 'after', year: `${Number(yearFrom) - 1}`, yearUntil: ''}
    }
    return {mode: 'between', year: yearFrom, yearUntil}
  }
  const single = value.match(/(\d+)/)
  if (!single) {
    return {mode: 'between', year: '', yearUntil: ''}
  }
  // Gramps' own before and after, e.g. from the condition builder
  const modifier = value.match(/^\s*(before|after)\b/i)?.[1]?.toLowerCase()
  return {mode: modifier ?? 'exact', year: single[1], yearUntil: ''}
}

// The value of a rule as shown to the user, without the section label
export function ruleSummary(_, section, rule) {
  const values = rule.values ?? []
  switch (section.editor) {
    case 'years': {
      const {mode, year, yearUntil} = parseYearsRule(rule, section.index)
      if (mode === 'before' || mode === 'after') {
        return `${_(mode)} ${year}`
      }
      return mode === 'exact' || year === yearUntil
        ? year
        : `${year}-${yearUntil}`
    }
    case 'text':
      return values[section.index]
    case 'type':
      return _(values[section.index])
    case 'mime':
      return _(filterMime[values[1]] ?? values[1])
    case 'tags':
      return values[0]
    case 'objectType':
      return _(values[0])
    case 'object':
      return values[2] ?? ''
    case 'checkboxes':
      return section.entries.find(e => rulesEqual(e.rule, rule))?.label ?? ''
    default:
      return ''
  }
}

export function pillLabel(_, section, rule) {
  const summary = ruleSummary(_, section, rule)
  return section.editor === 'checkboxes' && !section.pillLabel
    ? summary
    : `${section.pillLabel ?? section.label}: ${summary}`
}

// The label of a section's chip in the filter bar: the section label, and
// the values of its active rules after a colon
export function chipLabel(_, section, rules) {
  if (rules.length === 0) {
    return section.label
  }
  const values = rules.map(rule => ruleSummary(_, section, rule))
  return `${section.label}: ${values.join(', ')}`
}

// The sections of the filter bar: `chips` are shown as chips, i.e. the
// sections with active rules and the ones without `more`, and `more` are
// offered in the menu
export function barSections(sections, pills) {
  const isActive = section => pills.some(pill => pill.sectionId === section.id)
  return {
    chips: sections.filter(section => !section.more || isActive(section)),
    more: sections.filter(section => section.more && !isActive(section)),
  }
}

// The section with the `count` of each entry: the number of objects that
// match the entry and the active `rules` of the other sections, from
// `countOf(rules)`
export function withCounts(section, rules, countOf) {
  const isOwn = rule => section.entries.some(e => rulesEqual(e.rule, rule))
  const others = rules.filter(rule => !isOwn(rule))
  return {
    ...section,
    entries: section.entries.map(entry => ({
      ...entry,
      count: countOf([...others, entry.rule]),
    })),
  }
}

export function findSection(sections, sectionId) {
  return sections.find(section => section.id === sectionId)
}

export function sectionRules(pills, sectionId) {
  return pills.filter(pill => pill.sectionId === sectionId).map(p => p.rule)
}

// The pills after replacing the rules of a section. The new pills take the
// place of the first old pill of the section, or go last if it had none.
export function setSectionRules(pills, sectionId, rules) {
  const newPills = rules.map(rule => ({sectionId, rule}))
  const index = pills.findIndex(pill => pill.sectionId === sectionId)
  const others = pills.filter(pill => pill.sectionId !== sectionId)
  if (index === -1) {
    return [...others, ...newPills]
  }
  return [...others.slice(0, index), ...newPills, ...others.slice(index)]
}

export function removePill(pills, index) {
  return pills.filter((_pill, i) => i !== index)
}

// "18 of 505": how many objects match the filters of how many there are, or
// '' while either is unknown. `lang` is the app's language code.
export function resultCountLabel(_, count, total, lang = 'en') {
  if (!(count >= 0 && total >= 0)) {
    return ''
  }
  const {format} = new Intl.NumberFormat(lang.replace('_', '-'))
  return _('%(current)d of %(total)d')
    .replace('%(current)d', format(count))
    .replace('%(total)d', format(total))
}
