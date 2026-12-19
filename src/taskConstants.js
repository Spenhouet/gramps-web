/*
Statuses and priorities of tasks, which are sources with the ToDo tag and
the attributes "Status" and "Priority"
*/

import {
  mdiAdjust,
  mdiCheckCircle,
  mdiChevronDoubleDown,
  mdiChevronDoubleUp,
  mdiHelp,
  mdiMinusCircle,
  mdiRadioboxBlank,
  mdiTimelapse,
} from '@mdi/js'

import {countValues, isUser, taskAssignee, userLabel} from './taskAssignee.js'
import {taskCreator} from './taskCreators.js'

export const TASK_STATUSES = ['Open', 'In Progress', 'Blocked', 'Done']

// the values the app sets; any number below 5 counts as high and any number
// above as low
export const TASK_PRIORITIES = [
  {label: 'High', value: '1'},
  {label: 'Medium', value: '5'},
  {label: 'Low', value: '9'},
]

// icons of the statuses and priority labels, as {path, color}
export const STATUS_ICONS = {
  Open: {path: mdiRadioboxBlank, color: 'var(--grampsjs-task-open)'},
  'In Progress': {path: mdiTimelapse, color: 'var(--grampsjs-task-progress)'},
  Blocked: {
    path: mdiMinusCircle,
    color: 'var(--grampsjs-alert-error-font-color)',
  },
  Done: {path: mdiCheckCircle, color: 'var(--grampsjs-task-done)'},
}

export const PRIORITY_ICONS = {
  High: {
    path: mdiChevronDoubleUp,
    color: 'var(--grampsjs-alert-error-font-color)',
  },
  Medium: {path: mdiAdjust},
  Low: {
    path: mdiChevronDoubleDown,
    color: 'var(--grampsjs-alert-success-font-color)',
  },
}

// The icon of a status, also of one outside TASK_STATUSES. Done tasks fade
// in the list; elsewhere, e.g. as an option in a menu, `solid` keeps the
// icon in full color.
export function statusIcon(status, {solid = false} = {}) {
  if (status === 'Done' && solid) {
    return {...STATUS_ICONS.Done, color: 'var(--grampsjs-task-done-solid)'}
  }
  return STATUS_ICONS[status] ?? {path: mdiHelp}
}

export function taskAttribute(task, type) {
  return task?.attribute_list?.find(att => att.type === type)?.value
}

// The description of a task: the first note in its note list that exists,
// or undefined. Needs the task's extended notes.
export function taskNote(task) {
  const notes = task?.extended?.notes ?? []
  return (task?.note_list ?? [])
    .map(handle => notes.find(note => note?.handle === handle))
    .find(Boolean)
}

// The tags of a task to show as chips: all but the ToDo tag every task has
export function visibleTaskTags(task) {
  return (task?.extended?.tags ?? []).filter(
    tag => tag?.name && tag.name !== 'ToDo'
  )
}

// The text of a task's age, with %s for how long ago it was done or last
// changed, or '' for a task without a change time
export function taskAgeLabel(task) {
  if (typeof task?.change !== 'number' || task.change <= 0) {
    return ''
  }
  return taskAttribute(task, 'Status') === 'Done' ? 'done %s' : 'changed %s'
}

// The short age of a task for narrow places like the board cards, e.g.
// "16 min" or "3 days", from its change time in seconds; `now` is a time in
// milliseconds. '' for a task without a change time.
export function shortTaskAge(task, locale = 'en', now = Date.now()) {
  if (typeof task?.change !== 'number' || task.change <= 0) {
    return ''
  }
  const minutes = Math.max(1, Math.floor((now / 1000 - task.change) / 60))
  const steps = [
    ['year', 365 * 24 * 60],
    ['month', 30 * 24 * 60],
    ['day', 24 * 60],
    ['hour', 60],
  ]
  const [unit, size] = steps.find(([, n]) => minutes >= n) ?? ['minute', 1]
  let format
  try {
    format = new Intl.NumberFormat(locale, {
      style: 'unit',
      unit,
      unitDisplay: 'short',
    })
  } catch {
    format = new Intl.NumberFormat('en', {
      style: 'unit',
      unit,
      unitDisplay: 'short',
    })
  }
  return format.format(Math.floor(minutes / size))
}

// 'High', 'Medium', 'Low', or '' for a missing or non-numeric priority
export function priorityLabel(priority) {
  if (priority === undefined || priority === null || priority === '') {
    return ''
  }
  const value = Number(priority)
  if (Number.isNaN(value)) {
    return ''
  }
  if (value < 5) {
    return 'High'
  }
  return value === 5 ? 'Medium' : 'Low'
}

// order of the statuses in the list; any other status comes before Done
const STATUS_ORDER = {Open: 1, 'In Progress': 2, Blocked: 3, Done: 5}
const OTHER_STATUS = 4

// Gramps priorities run from 0 to 9, so this sorts after all of them
const NO_PRIORITY = 10

function statusRank(task) {
  return STATUS_ORDER[taskAttribute(task, 'Status')] ?? OTHER_STATUS
}

function priorityRank(task) {
  const priority = taskAttribute(task, 'Priority')
  return priorityLabel(priority) ? Number(priority) : NO_PRIORITY
}

const byStatus = (a, b) => statusRank(a) - statusRank(b)
const byPriority = (a, b) => priorityRank(a) - priorityRank(b)

// the orders of the task list, by key, with their labels; Last changed
// shows the newest first
export const TASK_SORT_ORDERS = {
  status: {
    label: 'Status',
    compare: (a, b) => byStatus(a, b) || byPriority(a, b),
  },
  priority: {
    label: 'Priority',
    compare: (a, b) => byPriority(a, b) || byStatus(a, b),
  },
  title: {
    label: 'Title',
    compare: (a, b, locale) =>
      (a.title ?? '').localeCompare(b.title ?? '', locale),
  },
  change: {
    label: 'Last changed',
    compare: (a, b) => (b.change ?? 0) - (a.change ?? 0),
  },
}

// Sorts by one of TASK_SORT_ORDERS, by status and then with the highest
// priority first by default. The sort is stable, so tasks that tie keep
// their order.
export function sortTasks(tasks, key = 'status', locale = undefined) {
  const {compare} = TASK_SORT_ORDERS[key] ?? TASK_SORT_ORDERS.status
  return [...tasks].sort((a, b) => compare(a, b, locale))
}

// A regular expression matching exactly one of `values`
function anyOf(values) {
  const escaped = values.map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return `^(?:${escaped.join('|')})$`
}

// The values of the Priority attribute of each priority label, see
// priorityLabel
const PRIORITY_PATTERNS = {High: '[0-4]', Medium: '5', Low: '[6-9]'}

// The Gramps rule of the tasks with one of the values of `rules` for an
// attribute, which a saved view keeps for Gramps desktop (see
// sharedViews.js), or null if Gramps can't match them; `pattern` gives the
// pattern of the values
function attributeRules(attribute, rules, pattern = anyOf) {
  const values = rules.map(rule => rule.values?.[0]).filter(Boolean)
  if (values.length === 0) {
    return []
  }
  const value = pattern(values)
  return value === null
    ? null
    : [{name: 'HasAttribute', values: [attribute, value], regex: true}]
}

// Filter sections of the task list, which filter the loaded tasks. Their
// rules are {name: 'Status' | 'Priority', values: [label]},
// {name: 'Assignee', values: [user name, or '' for none]},
// {name: 'AssignedToMe', values: []} and {name: 'Creator', values: [user name]}.
export function taskStatusFilter(_) {
  return {
    id: 'taskStatus',
    label: _('Status'),
    pillLabel: _('Status'),
    editor: 'checkboxes',
    local: true,
    entries: TASK_STATUSES.map(status => ({
      label: _(status),
      rule: {name: 'Status', values: [status]},
    })),
    grampsRules: rules => attributeRules('Status', rules),
  }
}

export function taskPriorityFilter(_) {
  return {
    id: 'taskPriority',
    label: _('Priority'),
    pillLabel: _('Priority'),
    editor: 'checkboxes',
    local: true,
    entries: TASK_PRIORITIES.map(({label}) => ({
      label: _(label),
      rule: {name: 'Priority', values: [label]},
    })),
    grampsRules: rules =>
      attributeRules('Priority', rules, labels => {
        const patterns = labels.map(label => PRIORITY_PATTERNS[label] ?? null)
        return patterns.includes(null) ? null : `^(?:${patterns.join('|')})$`
      }),
  }
}

export const ASSIGNED_TO_ME_RULE = {name: 'AssignedToMe', values: []}

function ruleValues(rules, name) {
  return rules.filter(rule => rule.name === name).map(rule => rule.values[0])
}

// The values with their counts, with those of `selected` that no task has
// added with a count of 0, so their pills keep a label
function countWithSelected(values, selected, label, locale) {
  const counts = countValues(values, label, locale)
  for (const value of selected) {
    if (!counts.some(entry => entry.value === value)) {
      counts.push({value, count: 0})
    }
  }
  return counts
}

// The signed-in user first, as "Me (<full name>)" with the rule that always
// means whoever is signed in, so saved views work for everyone; then the
// other assignees of the tasks and "Unassigned", each with its number of
// tasks. The values that name the signed-in user are counted by the first
// entry and not listed again, unless a saved filter selects one of them.
// `users` gives the full names; values that are no user are shown as they are.
export function taskAssigneeFilter(
  _,
  tasks,
  {users = [], me = null, selected = [], locale = undefined} = {}
) {
  const assignees = tasks.map(taskAssignee)
  const label = value => userLabel(value, users)
  const selectedValues = ruleValues(selected, 'Assignee').filter(Boolean)
  const counts = countWithSelected(
    assignees.filter(value => value && !isUser(value, me)),
    selectedValues,
    label,
    locale
  )
  return {
    id: 'taskAssignee',
    label: _('Assignee'),
    pillLabel: _('Assignee'),
    editor: 'checkboxes',
    local: true,
    entries: [
      ...(me
        ? [
            {
              label: _('Me (%s)', me.full_name?.trim() || me.name),
              count: assignees.filter(value => isUser(value, me)).length,
              rule: ASSIGNED_TO_ME_RULE,
            },
          ]
        : []),
      ...counts.map(({value, count}) => ({
        label: label(value),
        count,
        rule: {name: 'Assignee', values: [value]},
      })),
      {
        label: _('Unassigned'),
        count: assignees.filter(value => !value).length,
        rule: {name: 'Assignee', values: ['']},
      },
    ],
    // the assignee is the Assignee attribute, which holds a user name; Gramps
    // can't match a missing attribute or the signed-in user, so Unassigned
    // and "Me" have no Gramps rule
    grampsRules: rules => {
      if (
        rules.some(
          rule => rule.name === ASSIGNED_TO_ME_RULE.name || !rule.values?.[0]
        )
      ) {
        return null
      }
      return attributeRules('Assignee', rules)
    },
  }
}

// The creators of the tasks with their number of tasks, or null if the
// creators are unknown
export function taskCreatorFilter(
  _,
  tasks,
  creators,
  {selected = [], locale = undefined} = {}
) {
  if (!creators) {
    return null
  }
  const names = new Map()
  for (const task of tasks) {
    const user = taskCreator(task, creators)
    if (user) {
      names.set(user.name, user.full_name || user.name)
    }
  }
  const label = name => names.get(name) ?? name
  const counts = countWithSelected(
    tasks.map(task => taskCreator(task, creators)?.name).filter(Boolean),
    ruleValues(selected, 'Creator'),
    label,
    locale
  )
  return {
    id: 'taskCreator',
    label: _('Created by'),
    pillLabel: _('Created by'),
    editor: 'checkboxes',
    local: true,
    entries: counts.map(({value, count}) => ({
      label: label(value),
      count,
      rule: {name: 'Creator', values: [value]},
    })),
  }
}

// Filter section of the task list by the time of the last change. Its rules
// are {name: 'ChangedWithin' | 'ChangedBefore', values: [days]}.
export function taskChangedFilter(_) {
  return {
    id: 'taskChanged',
    label: _('Last changed'),
    editor: 'checkboxes',
    local: true,
    more: true,
    entries: [
      {label: _('Last 7 days'), rule: {name: 'ChangedWithin', values: ['7']}},
      {
        label: _('Last 30 days'),
        rule: {name: 'ChangedWithin', values: ['30']},
      },
      {
        label: _('Older than 30 days'),
        rule: {name: 'ChangedBefore', values: ['30']},
      },
    ],
  }
}

// The object types a task can be linked to
export const TASK_LINK_TYPES = ['person', 'family', 'event', 'place']

// Filter section of the task list by an object the task is linked to: a
// note of the task links to it, or it cites the task. Its rule is
// {name: 'LinkedObject', values: [objectType, handle, label]}.
export function taskLinkedFilter(_) {
  return {
    id: 'taskLinked',
    label: _('Linked object'),
    editor: 'object',
    objectTypes: TASK_LINK_TYPES,
    rule: 'LinkedObject',
    local: true,
    more: true,
  }
}

// The key of the object of a LinkedObject rule
export function linkedObjectKey(rule) {
  const [objectType, handle] = rule.values ?? []
  return `${objectType}:${handle}`
}

// The handles of the notes and sources that link to an object, from the
// object with its backlinks and extended citations
export function linkingHandles(object) {
  const notes = object?.backlinks?.note ?? []
  const sources = (object?.extended?.citations ?? [])
    .map(citation => citation?.source_handle)
    .filter(Boolean)
  return {notes, sources}
}

// Whether a task is one of `linking`, as from linkingHandles
function isLinked(task, linking) {
  if (!linking) {
    return false
  }
  return (
    linking.sources.includes(task.handle) ||
    (task.note_list ?? []).some(handle => linking.notes.includes(handle))
  )
}

const SECONDS_PER_DAY = 24 * 60 * 60

function isChanged(task, rule, now) {
  const age = now - (task.change ?? 0)
  const seconds = Number(rule.values[0]) * SECONDS_PER_DAY
  return rule.name === 'ChangedWithin' ? age <= seconds : age > seconds
}

// The tasks with any of the filtered statuses, any of the filtered
// priorities, any of the filtered assignees, any of the filtered creators,
// any of the filtered times of the last change and a link to any of the
// filtered objects. `me` is the signed-in user; without `creators`, the
// creator rules are ignored. `now` is in seconds, like a task's change;
// `linked` holds what linkingHandles gives for each linkedObjectKey.
export function filterTasks(
  tasks,
  rules,
  {me = null, creators = null, now = Date.now() / 1000, linked = {}} = {}
) {
  const statuses = ruleValues(rules, 'Status')
  const priorities = ruleValues(rules, 'Priority')
  const assignees = ruleValues(rules, 'Assignee')
  const toMe = rules.some(rule => rule.name === ASSIGNED_TO_ME_RULE.name)
  const creatorNames = creators ? ruleValues(rules, 'Creator') : []
  const changed = rules.filter(rule =>
    ['ChangedWithin', 'ChangedBefore'].includes(rule.name)
  )
  const links = rules.filter(rule => rule.name === 'LinkedObject')
  const assigneeMatches = task => {
    const value = taskAssignee(task)
    return assignees.includes(value) || (toMe && isUser(value, me))
  }
  return tasks.filter(
    task =>
      (statuses.length === 0 ||
        statuses.includes(taskAttribute(task, 'Status'))) &&
      (priorities.length === 0 ||
        priorities.includes(priorityLabel(taskAttribute(task, 'Priority')))) &&
      ((assignees.length === 0 && !toMe) || assigneeMatches(task)) &&
      (creatorNames.length === 0 ||
        creatorNames.includes(taskCreator(task, creators)?.name)) &&
      (changed.length === 0 ||
        changed.some(rule => isChanged(task, rule, now))) &&
      (links.length === 0 ||
        links.some(rule => isLinked(task, linked[linkedObjectKey(rule)])))
  )
}
