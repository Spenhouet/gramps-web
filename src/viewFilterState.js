/*
The active filters and sort order of each list view on this device, per tree,
so that they survive switching views and reloading the app.

`localStorage` holds `{[treeId]: {[view]: state}}` under
`grampsjs_view_filters`, where `view` names the list, e.g. 'people' or
'tasks', and `state` is `{pills, tree, sort, group}`: the pills of
<grampsjs-filters> (see filterDefinitions.js), the filter of the condition
builder or null (see filterBuilder.js), the view's sort order and what the
view groups its objects by (see mediaGrouping.js). Each part is optional.
*/

import {getTreeId} from './api.js'

const STORAGE_KEY = 'grampsjs_view_filters'

function treeKey() {
  return getTreeId() || 'unknown'
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readAll() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return isObject(data) ? data : {}
  } catch (_) {
    return {}
  }
}

function isValidPill(pill) {
  return (
    isObject(pill) &&
    typeof pill.sectionId === 'string' &&
    isObject(pill.rule) &&
    typeof pill.rule.name === 'string'
  )
}

// The stored state of a view, with only the parts that are valid
export function loadViewState(view) {
  const state = readAll()[treeKey()]?.[view]
  if (!isObject(state)) {
    return {}
  }
  const result = {}
  if (Array.isArray(state.pills)) {
    result.pills = state.pills.filter(isValidPill)
  }
  if (isObject(state.tree)) {
    result.tree = state.tree
  }
  if (typeof state.sort === 'string') {
    result.sort = state.sort
  }
  if (typeof state.group === 'string') {
    result.group = state.group
  }
  return result
}

// Stores parts of a view's state, keeping the other parts. A part that is
// empty, i.e. no pills, a null tree or an empty sort, is removed. Returns
// whether the state was stored.
export function saveViewState(view, parts) {
  try {
    const data = readAll()
    const tree = isObject(data[treeKey()]) ? data[treeKey()] : {}
    const state = {...(isObject(tree[view]) ? tree[view] : {}), ...parts}
    for (const [key, value] of Object.entries(state)) {
      if (
        value === null ||
        value === undefined ||
        value === '' ||
        (Array.isArray(value) && value.length === 0)
      ) {
        delete state[key]
      }
    }
    if (Object.keys(state).length === 0) {
      delete tree[view]
    } else {
      tree[view] = state
    }
    data[treeKey()] = tree
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch (_) {
    return false
  }
}
