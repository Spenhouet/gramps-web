/*
Filters saved on this device, per tree.

`localStorage` holds `{[treeId]: [filter, ...]}` under `grampsjs_saved_filters`,
each filter `{id, namespace, name, rules}`. `namespace` is the endpoint name
of the list's object type, e.g. 'people', and `rules` the builder's top group
in the backend `rules` JSON (see `serializeNode` in filterBuilder.js).

Saved views (see savedViews.js) are saved filters that also keep the pills
and the condition builder's tree of the filter bar and the list's sort order
and layout, and their position among the views of the list, `{..., pills,
tree, sort, layout, order}`, so
that rules only the view applies, e.g. the status of tasks, survive. Their
`namespace` is the list's storage key, e.g. 'people' or 'tasks'. `rules`
holds their server rules for the condition builder, and filters saved before
views existed have `rules` only.

Users who may edit the custom filters of the tree keep their views on the
server instead (see sharedViews.js). This storage holds the views of the
other users, and views saved while the server could not take them, which
move to the server later.
*/

import {getTreeId} from './api.js'

const STORAGE_KEY = 'grampsjs_saved_filters'

function treeKey() {
  return getTreeId() || 'unknown'
}

function readAll() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return data !== null && typeof data === 'object' && !Array.isArray(data)
      ? data
      : {}
  } catch (_) {
    return {}
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isValid(filter) {
  return (
    isObject(filter) &&
    typeof filter.id === 'string' &&
    typeof filter.namespace === 'string' &&
    typeof filter.name === 'string' &&
    (isObject(filter.rules) || Array.isArray(filter.pills))
  )
}

function readTree() {
  const filters = readAll()[treeKey()]
  return Array.isArray(filters) ? filters.filter(isValid) : []
}

// Returns whether the filters were stored
function writeTree(filters) {
  try {
    const data = readAll()
    data[treeKey()] = filters
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch (_) {
    return false
  }
}

export function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

// The saved filters of an object type, sorted by name
export function loadSavedFilters(namespace) {
  return readTree()
    .filter(filter => filter.namespace === namespace)
    .sort((a, b) => a.name.localeCompare(b.name))
}

// Saves a filter and returns it, or null if storage failed. A filter of the
// same object type and name is replaced.
export function saveFilter(namespace, name, rules) {
  const filters = readTree()
  const existing = filters.find(
    filter => filter.namespace === namespace && filter.name === name
  )
  const filter = {id: existing?.id ?? newId(), namespace, name, rules}
  const others = filters.filter(f => f !== existing)
  return writeTree([...others, filter]) ? filter : null
}

// Saves a view and returns it, or null if storage failed. `filters` is
// `{pills, tree, rules}`, see above, with the list's `sort` order and
// `layout` if they are not the default ones. With `id`, the view of that id is
// updated and keeps its name unless `name` is given; a view that no longer
// exists is not saved again. Without `id`, a view of the same list and name
// is replaced.
export function saveView(namespace, name, filters, id = '') {
  const stored = readTree()
  const existing = id
    ? stored.find(filter => filter.id === id)
    : stored.find(f => f.namespace === namespace && f.name === name)
  if (id && !existing) {
    return null
  }
  const view = {
    id: existing?.id ?? newId(),
    namespace,
    name: name || existing.name,
    rules: filters.rules ?? null,
    pills: filters.pills ?? [],
    tree: filters.tree ?? null,
    sort: filters.sort ?? '',
    layout: filters.layout ?? '',
    order: existing?.order,
  }
  for (const key of ['rules', 'sort', 'layout']) {
    if (!view[key]) {
      delete view[key]
    }
  }
  if (typeof view.order !== 'number') {
    delete view.order
  }
  const others = stored.filter(f => f !== existing)
  return writeTree([...others, view]) ? view : null
}

// Renames a saved filter or view and returns it, or null if it does not
// exist or storage failed
export function renameSavedFilter(id, name) {
  const filters = readTree()
  const existing = filters.find(filter => filter.id === id)
  if (!existing) {
    return null
  }
  const renamed = {...existing, name}
  return writeTree(filters.map(f => (f === existing ? renamed : f)))
    ? renamed
    : null
}

// Returns whether the filter was removed from storage
export function deleteSavedFilter(id) {
  return writeTree(readTree().filter(filter => filter.id !== id))
}

// Stores the positions of views of this browser, `{[id]: order}`, and
// returns whether storage succeeded
export function saveViewOrder(orders) {
  return writeTree(
    readTree().map(filter =>
      filter.id in orders ? {...filter, order: orders[filter.id]} : filter
    )
  )
}
