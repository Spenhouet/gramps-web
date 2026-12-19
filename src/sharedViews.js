/*
Saved views shared through the server, as Gramps custom filters.

A view of a list is the custom filter of the list's object type
(`/api/filters/<namespace>`) with the view's name. Its rules are the
closest Gramps rules of the view's filters, so that the filter also works
in Gramps desktop, and its comment holds the view as the filter bar saved
it, as JSON:

  {"grampsWebView": 1, "id": "...", "list": "tasks", "pills": [...],
   "tree": {...}, "sort": "-change", "layout": "board", "order": 2}

`order` is the view's position among the views of the list, which the
users set by dragging the tabs, so the order is shared too. A filter made
in Gramps desktop gets such a comment once it is moved, with its own
comment kept as `note`.

`list` is the list's storage key, e.g. 'people', or 'tasks' for the tasks,
which are sources. A custom filter without such a comment, e.g. one made in
Gramps desktop, is a view of the list of its object type with its rules
only (see `viewFilters` in savedViews.js).

The filters of the tree are shared by all its users: everyone sees them,
and users with the EditCustomFilter permission (editors and above) change
them. The last list of each namespace is cached in this browser, so that
the views show and a view in the URL is found before the server answers.
*/

import {getTreeId} from './api.js'

export const VIEW_COMMENT_KEY = 'grampsWebView'

const CACHE_KEY = 'grampsjs_shared_views'

// The rule matching all objects of a namespace, the rules of a view whose
// filters have none for Gramps, as a custom filter needs one rule at least
export const MATCH_ALL_RULES = {
  people: 'Everyone',
  families: 'AllFamilies',
  events: 'AllEvents',
  places: 'AllPlaces',
  citations: 'AllCitations',
  sources: 'AllSources',
  repositories: 'AllRepos',
  media: 'AllMedia',
  notes: 'AllNotes',
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isRule(node) {
  return isObject(node) && typeof node.name === 'string' && !node.rules
}

// The view a filter's comment holds, or null if it holds none
export function parseViewComment(comment) {
  if (typeof comment !== 'string' || !comment.trim().startsWith('{')) {
    return null
  }
  try {
    const data = JSON.parse(comment)
    return isObject(data) && data[VIEW_COMMENT_KEY] === 1 ? data : null
  } catch (_) {
    return null
  }
}

// The comment of a view of `list`
export function encodeViewComment(view, list) {
  const data = {[VIEW_COMMENT_KEY]: 1, id: view.id, list}
  if (Array.isArray(view.pills)) {
    data.pills = view.pills
    data.tree = view.tree ?? null
  } else if (isObject(view.rules)) {
    // a filter saved before views existed keeps its rules as they were,
    // which the custom filter may hold only in part
    data.rules = view.rules
  }
  if (view.sort) {
    data.sort = view.sort
  }
  if (view.layout) {
    data.layout = view.layout
  }
  if (typeof view.order === 'number') {
    data.order = view.order
  }
  if (view.note) {
    data.note = view.note
  }
  return JSON.stringify(data)
}

// The rules of the backend `rules` JSON as the flat list of a custom filter,
// `{function, invert, rules, exact}`. Nested "and" groups merge into an
// "and" filter. Other nested groups can't be part of a flat filter, so they
// are left out and `exact` is false: the filter then matches more objects
// than the view.
export function flatRules(json) {
  if (!isObject(json) || !Array.isArray(json.rules)) {
    return {function: 'and', invert: false, rules: [], exact: true}
  }
  const func = json.function ?? 'and'
  const invert = json.invert === true
  if (json.rules.every(isRule)) {
    return {function: func, invert, rules: json.rules, exact: true}
  }
  if (func !== 'and' || invert) {
    return {function: 'and', invert: false, rules: [], exact: false}
  }
  const rules = []
  let exact = true
  for (const node of json.rules) {
    if (isRule(node)) {
      rules.push(node)
      continue
    }
    const inner = flatRules(node)
    if (inner.function === 'and' && !inner.invert) {
      rules.push(...inner.rules)
      exact = exact && inner.exact
    } else if (inner.rules.length === 1 && !inner.invert) {
      rules.push(inner.rules[0])
      exact = exact && inner.exact
    } else {
      exact = false
    }
  }
  return {function: 'and', invert: false, rules, exact}
}

// The Gramps rules of the pills of local sections, which only the web app
// applies, from the sections' `grampsRules(rules)`
function localGrampsRules(pills, sections) {
  const bySection = new Map()
  for (const pill of pills ?? []) {
    const section = sections.find(s => s.id === pill.sectionId)
    if (section?.local) {
      bySection.set(section, [...(bySection.get(section) ?? []), pill.rule])
    }
  }
  const rules = []
  let exact = true
  for (const [section, sectionRules] of bySection) {
    const grampsRules = section.grampsRules?.(sectionRules) ?? null
    if (grampsRules === null) {
      exact = false
    } else {
      rules.push(...grampsRules)
    }
  }
  return {rules, exact}
}

// The custom filter of a view of `list`, `{name, comment, function,
// invert, rules}`. `view.rules` holds its server rules (see savedFilters.js);
// `sections` are the list's filter sections, for the Gramps rules of local
// pills; `baseRules` are rules the list always applies, e.g. the ToDo tag
// of the tasks.
export function viewToCustomFilter(
  view,
  {list, namespace, sections = [], baseRules = []}
) {
  let server = flatRules(view.rules)
  const local = localGrampsRules(view.pills, sections)
  const extra = [...baseRules, ...local.rules]
  if (
    extra.length > 0 &&
    (server.function !== 'and' || server.invert) &&
    server.rules.length > 1
  ) {
    // an "or" filter can't take the extra rules
    server = {function: 'and', invert: false, rules: [], exact: false}
  }
  const rules = [...extra, ...server.rules]
  const filter = {
    name: view.name,
    comment: encodeViewComment(view, list),
    function: extra.length > 0 ? 'and' : server.function,
    invert: extra.length > 0 ? false : server.invert,
    rules,
  }
  if (rules.length === 0) {
    filter.rules = [{name: MATCH_ALL_RULES[namespace] ?? 'Everyone'}]
    filter.function = 'and'
    filter.invert = false
  }
  return filter
}

// The view of `list` a custom filter of `namespace` holds, or null if it
// belongs to another list
export function customFilterToView(filter, {list, namespace}) {
  if (!isObject(filter) || typeof filter.name !== 'string') {
    return null
  }
  const rules = {
    function: filter.function ?? 'and',
    invert: filter.invert === true,
    rules: Array.isArray(filter.rules) ? filter.rules : [],
  }
  const data = parseViewComment(filter.comment)
  if (data === null) {
    return list === namespace
      ? {id: `gramps:${filter.name}`, namespace: list, name: filter.name, rules}
      : null
  }
  if ((data.list ?? namespace) !== list) {
    return null
  }
  const view = {
    id: typeof data.id === 'string' && data.id ? data.id : filter.name,
    namespace: list,
    name: filter.name,
    rules: isObject(data.rules) ? data.rules : rules,
  }
  if (Array.isArray(data.pills)) {
    view.pills = data.pills
    view.tree = isObject(data.tree) ? data.tree : null
  }
  if (typeof data.sort === 'string' && data.sort) {
    view.sort = data.sort
  }
  if (typeof data.layout === 'string' && data.layout) {
    view.layout = data.layout
  }
  if (typeof data.order === 'number' && Number.isFinite(data.order)) {
    view.order = data.order
  }
  if (typeof data.note === 'string' && data.note) {
    view.note = data.note
  }
  return view
}

// The custom filter of a view moved to `order`: the filter as it is, with
// the order in its comment. A filter made elsewhere keeps its rules, and
// its comment as the note.
export function orderedCustomFilter(filter, view, list) {
  const note =
    parseViewComment(filter.comment) === null && filter.comment?.trim()
      ? filter.comment
      : view.note
  return {
    ...filter,
    comment: encodeViewComment({...view, ...(note ? {note} : {})}, list),
  }
}

// The names of the custom filters, which can't be taken by another one
export function filterNames(filters) {
  return (filters ?? []).map(filter => filter.name)
}

// `name`, or the first of "name (2)", "name (3)", ... that `names` doesn't
// hold, ignoring case
export function uniqueName(name, names) {
  const taken = new Set(names.map(n => n.trim().toLocaleLowerCase()))
  let candidate = name
  for (let i = 2; taken.has(candidate.trim().toLocaleLowerCase()); i += 1) {
    candidate = `${name} (${i})`
  }
  return candidate
}

function treeKey() {
  return getTreeId() || 'unknown'
}

function readCacheAll() {
  try {
    const data = JSON.parse(localStorage.getItem(CACHE_KEY))
    return isObject(data) ? data : {}
  } catch (_) {
    return {}
  }
}

// The cached custom filters of a namespace
export function cachedFilters(namespace) {
  const filters = readCacheAll()[treeKey()]?.[namespace]
  return Array.isArray(filters) ? filters.filter(isObject) : []
}

export function cacheFilters(namespace, filters) {
  try {
    const data = readCacheAll()
    const tree = treeKey()
    data[tree] = {
      ...(isObject(data[tree]) ? data[tree] : {}),
      [namespace]: filters,
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(data))
  } catch (_) {
    // the cache only speeds up the next start
  }
}

// The custom filters of a namespace from the server, or null if they could
// not be loaded. Updates the cache.
export async function fetchFilters(appState, namespace) {
  const res = await appState.apiGet(`/api/filters/${namespace}`, {
    background: true,
  })
  if ('error' in res || !Array.isArray(res.data?.filters)) {
    return null
  }
  cacheFilters(namespace, res.data.filters)
  return res.data.filters
}

// The outcome of a write: 'ok', 'denied' if the server doesn't let this user
// or this setup change the filters, 'exists' if the name is taken, or
// 'failed', e.g. while offline
function writeResult(res) {
  if (!('error' in res)) {
    return 'ok'
  }
  const status = res.errorDetail?.status
  if (status === 401 || status === 403 || status === 405) {
    return 'denied'
  }
  if (status === 422) {
    return 'exists'
  }
  return 'failed'
}

const WRITE_OPTIONS = {dbChanged: false, saving: false}

function filterUrl(namespace, name = '') {
  const base = `/api/filters/${namespace}`
  return name ? `${base}/${encodeURIComponent(name)}` : base
}

export async function createFilter(appState, namespace, filter) {
  return writeResult(
    await appState.apiPost(filterUrl(namespace), filter, WRITE_OPTIONS)
  )
}

export async function updateFilter(appState, namespace, filter) {
  return writeResult(
    await appState.apiPut(filterUrl(namespace), filter, WRITE_OPTIONS)
  )
}

export async function deleteFilter(appState, namespace, name) {
  return writeResult(
    await appState.apiDelete(filterUrl(namespace, name), WRITE_OPTIONS)
  )
}
