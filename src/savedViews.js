/*
Saved views: named filter sets of a list with its sort order, shown as tabs
above its filter bar or as a menu in it. A view is a saved filter, kept on
the server or on this device (see sharedViews.js and savedFilters.js). The
implicit view "All" has the id '' and no filters.

The filters of the bar are `{pills, tree}`: the pills of the facets and the
condition builder's tree, or null (see GrampsjsFilters.js).
*/

import {rulesToTree, treeToPills} from './filterBuilder.js'
import {sameFilters} from './filterUrl.js'

export const ALL_VIEW_ID = ''

// The filters of a view. A filter saved before views existed has only its
// server `rules`, which show as pills when the facets of `serverSections` can
// show them, and as the condition builder's tree otherwise.
export function viewFilters(view, serverSections) {
  if (!view) {
    return {pills: [], tree: null}
  }
  if (Array.isArray(view.pills)) {
    return {pills: view.pills, tree: view.tree ?? null}
  }
  const tree = rulesToTree(view.rules)
  if (tree === null) {
    return {pills: [], tree: null}
  }
  const pills = treeToPills(tree, serverSections)
  return pills === null ? {pills: [], tree} : {pills, tree: null}
}

// The view of `id` among `views`, or undefined for "All" and unknown ids
export function findView(views, id) {
  return id === ALL_VIEW_ID ? undefined : views.find(view => view.id === id)
}

// Whether another view than the one of `exceptId` has the name, ignoring
// case and surrounding space
export function viewNameTaken(views, name, exceptId = '') {
  const key = name.trim().toLocaleLowerCase()
  return views.some(
    view => view.id !== exceptId && view.name.trim().toLocaleLowerCase() === key
  )
}

// The sort order of a view, or `defaultSort` for "All" and views saved
// without one
export function viewSort(view, defaultSort = '') {
  return view?.sort || defaultSort
}

// The layout of a view, e.g. 'board' for the tasks, or `defaultLayout`
export function viewLayout(view, defaultLayout = '') {
  return view?.layout || defaultLayout
}

// The view of the selected `id`, and whether the active `filters`, the sort
// order `sort` or the `layout` of the list differ from it. An empty sort
// order or layout is the default one. "All" has no layout of its own, so
// any layout keeps it unchanged.
export function viewStatus(
  views,
  id,
  filters,
  serverSections,
  {sort = '', defaultSort = '', layout = '', defaultLayout = ''} = {}
) {
  const view = findView(views, id)
  const selectedId = view ? view.id : ALL_VIEW_ID
  const modified =
    !sameFilters(filters, viewFilters(view, serverSections)) ||
    viewSort(view, defaultSort) !== (sort || defaultSort) ||
    (view !== undefined &&
      viewLayout(view, defaultLayout) !== (layout || defaultLayout))
  return {selectedId, view, modified}
}

function hasOrder(view) {
  return typeof view.order === 'number' && Number.isFinite(view.order)
}

// The views in the user's order: views with an `order` by it, then the
// others, e.g. filters made in Gramps desktop, by name
export function sortViews(views) {
  return [...views].sort((a, b) => {
    if (hasOrder(a) && hasOrder(b) && a.order !== b.order) {
      return a.order - b.order
    }
    if (hasOrder(a) !== hasOrder(b)) {
      return hasOrder(a) ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })
}

// The views after moving the view of `id` to `index`, each with its
// position as its `order`, and the ones whose order changed
export function moveView(views, id, index) {
  const from = views.findIndex(view => view.id === id)
  if (from === -1) {
    return {views, changed: []}
  }
  const to = Math.min(Math.max(index, 0), views.length - 1)
  const moved = [...views]
  moved.splice(to, 0, ...moved.splice(from, 1))
  const changed = []
  const result = moved.map((view, order) => {
    if (view.order === order) {
      return view
    }
    const updated = {...view, order}
    changed.push(updated)
    return updated
  })
  return {views: result, changed}
}

// The index of the gap a pointer at `pos` points to among items at `rects`,
// each `{start, size}` along the axis of the list: 0 before the first item,
// `rects.length` after the last
export function dropGap(rects, pos) {
  const gap = rects.findIndex(rect => pos < rect.start + rect.size / 2)
  return gap === -1 ? rects.length : gap
}

// The index an item at `from` gets once dropped into gap `gap`
export function gapToIndex(from, gap) {
  return gap > from ? gap - 1 : gap
}
