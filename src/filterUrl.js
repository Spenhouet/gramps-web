/*
The filters of a list in the query string of its URL, so that a link opens
the list with the same filters.

- `f`, once per pill: the section id, the rule name and the rule values,
  joined by `~`, e.g. `f=taskStatus~Status~Open`
- `tree`: the condition builder's filter as `rules` JSON (see `serializeNode`
  in filterBuilder.js)
- `view`: the id of the selected saved view (see savedViews.js)
- `sort`: the sort order of the list

The parts of a value are percent-encoded, with `+` for a space, and with
`:`, `,`, `/` and `@`, which a query may hold, left readable, e.g.
`f=SearchName:0~SearchName~Dunn,+Christina`.
*/

import {rulesToTree, serializeNode} from './filterBuilder.js'

export const FILTER_PARAMS = ['f', 'tree', 'view', 'sort']

function encodePart(value) {
  return encodeURIComponent(value)
    .replace(/%20/g, '+')
    .replace(/%3A/gi, ':')
    .replace(/%2C/gi, ',')
    .replace(/%2F/gi, '/')
    .replace(/%40/gi, '@')
    .replace(/~/g, '%7E')
}

function decodePart(value) {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '))
  } catch (_) {
    return null
  }
}

export function encodePill(pill) {
  return [pill.sectionId, pill.rule.name, ...(pill.rule.values ?? [])]
    .map(part => encodePart(String(part)))
    .join('~')
}

// The pill of an `f` value as it stands in the query, or null if invalid
export function decodePill(value) {
  const parts = value.split('~').map(decodePart)
  if (parts.length < 2 || parts.includes(null) || !parts[0] || !parts[1]) {
    return null
  }
  const [sectionId, name, ...values] = parts
  return {sectionId, rule: {name, values}}
}

// The query parameters of the filters `{pills, tree, view, sort}`, each
// `key=value`. A sort order equal to `defaultSort` is left out.
export function encodeFilterParams(
  {pills = [], tree = null, view, sort},
  {defaultSort = ''} = {}
) {
  const params = pills.map(pill => `f=${encodePill(pill)}`)
  if (tree) {
    params.push(`tree=${encodePart(JSON.stringify(serializeNode(tree)))}`)
  }
  if (view) {
    params.push(`view=${encodePart(view)}`)
  }
  if (sort && sort !== defaultSort) {
    params.push(`sort=${encodePart(sort)}`)
  }
  return params
}

function splitQuery(search) {
  return (search ?? '')
    .replace(/^\?/, '')
    .split('&')
    .filter(param => param !== '')
    .map(param => {
      const index = param.indexOf('=')
      return index === -1
        ? [param, '']
        : [param.slice(0, index), param.slice(index + 1)]
    })
}

// The filters in a query string: `{present}` with whether it has any
// filter parameter, and the valid `pills`, `tree`, `view` and `sort`
export function decodeFilterParams(search) {
  const result = {present: false, pills: [], tree: null, view: '', sort: ''}
  for (const [key, value] of splitQuery(search)) {
    if (!FILTER_PARAMS.includes(key)) {
      continue
    }
    result.present = true
    if (key === 'f') {
      const pill = decodePill(value)
      if (pill !== null) {
        result.pills.push(pill)
      }
    } else if (key === 'tree') {
      try {
        result.tree = rulesToTree(JSON.parse(decodePart(value)))
      } catch (_) {
        result.tree = null
      }
    } else {
      result[key] = decodePart(value) ?? ''
    }
  }
  return result
}

// The query string `search` with its filter parameters replaced by
// `params`, keeping the others; '' if no parameter is left
export function replaceFilterParams(search, params) {
  const others = splitQuery(search)
    .filter(([key]) => !FILTER_PARAMS.includes(key))
    .map(([key, value]) => (value === '' ? key : `${key}=${value}`))
  const all = [...others, ...params]
  return all.length === 0 ? '' : `?${all.join('&')}`
}

function pillKey(pill) {
  return JSON.stringify([pill.sectionId, pill.rule.name, pill.rule.values])
}

// Whether two filters `{pills, tree}` of the bar are the same, regardless
// of the order of the pills and of the ids in the tree
export function sameFilters(a, b) {
  const pillsA = (a.pills ?? []).map(pillKey).sort()
  const pillsB = (b.pills ?? []).map(pillKey).sort()
  if (JSON.stringify(pillsA) !== JSON.stringify(pillsB)) {
    return false
  }
  const treeA = a.tree ? JSON.stringify(serializeNode(a.tree)) : null
  const treeB = b.tree ? JSON.stringify(serializeNode(b.tree)) : null
  return treeA === treeB
}
