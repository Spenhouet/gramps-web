/*
People of tasks: the assignee is the "Assignee" attribute of a task and holds
the name of a user of the tree. Older tasks can hold any text there, which is
shown as it is.
*/

import {getTreeId} from './api.js'

export const ASSIGNEE = 'Assignee'

// the smallest contrast of white text on an avatar, as WCAG AA asks for
// normal text
const MIN_CONTRAST = 4.5

// the assignee of a task, or '' if it has none
export function taskAssignee(task) {
  const value = task?.attribute_list?.find(att => att.type === ASSIGNEE)?.value
  return typeof value === 'string' ? value.trim() : ''
}

// The attribute list with `name` as assignee, or without an assignee if
// `name` is empty
export function withAssignee(attributeList, name) {
  const rest = (attributeList ?? []).filter(att => att.type !== ASSIGNEE)
  return name
    ? [...rest, {_class: 'SrcAttribute', type: ASSIGNEE, value: name}]
    : rest
}

// the full name of the user called `name`, else the name itself
export function userLabel(name, users = []) {
  return users.find(user => user.name === name)?.full_name || name
}

// the assignee of a task for the avatars, as [] or [{name, label}]
export function assigneePeople(task, users = []) {
  const name = taskAssignee(task)
  return name ? [{name, label: userLabel(name, users)}] : []
}

// Whether an assignee is the user `me`, by user name or full name
export function isUser(value, me) {
  if (!value || !me?.name) {
    return false
  }
  if (value === me.name) {
    return true
  }
  const fullName = me.full_name?.trim()
  return (
    Boolean(fullName) &&
    value.toLocaleLowerCase() === fullName.toLocaleLowerCase()
  )
}

// The users to pick an assignee from, as [{name, label}] sorted by label.
// The current assignee is added if it is no user, so a picker can show it.
export function assigneeOptions(users, current = '', locale = undefined) {
  const options = (users ?? []).map(user => ({
    name: user.name,
    label: userLabel(user.name, users),
  }))
  if (current && !options.some(option => option.name === current)) {
    options.push({name: current, label: current})
  }
  return options.sort((a, b) => a.label.localeCompare(b.label, locale))
}

// The items of an assignee menu: the users, then "Unassigned" with an
// empty value. User names are not translated, so their items are `raw`.
export function assigneeMenuItems(users, locale = undefined) {
  return [
    ...assigneeOptions(users, '', locale).map(({name, label}) => ({
      label,
      value: name,
      avatar: {name, label},
      raw: true,
    })),
    {label: 'Unassigned', value: ''},
  ]
}

// The values with their number, as [{value, count}], sorted by `label`
export function countValues(values, label = v => v, locale = undefined) {
  const counts = new Map()
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([value, count]) => ({value, count}))
    .sort((a, b) => label(a.value).localeCompare(label(b.value), locale))
}

// The answers of the user requests, shared by the task pages, by URL. They
// are kept until logout or until another tree is opened; failed requests
// are asked again.
let usersCache = {treeId: undefined, responses: new Map()}

export function clearTaskUsersCache() {
  usersCache = {treeId: undefined, responses: new Map()}
}

// logging out does not reload the page
window.addEventListener('user:loggedout', clearTaskUsersCache)

function cachedGet(appState, url) {
  const treeId = getTreeId()
  if (usersCache.treeId !== treeId) {
    usersCache = {treeId, responses: new Map()}
  }
  const {responses} = usersCache
  if (!responses.has(url)) {
    const promise = appState.apiGet(url, {background: true}).then(res => {
      if ('error' in (res ?? {error: true}) && responses.get(url) === promise) {
        responses.delete(url)
      }
      return res
    })
    responses.set(url, promise)
  }
  return responses.get(url)
}

// The users of the tree as [{name, full_name}], and the signed-in user as
// `me`. Everyone who may view the history gets all users of the tree from
// `/api/transactions/history/users/?all=1`. Older backends refuse that
// parameter; then owners list all users and everyone else gets those with a
// change in the history, and always themselves. Without `withMe`, `me` is
// null and not asked for. The answers are cached.
export async function fetchTaskUsers(appState, {withMe = true} = {}) {
  const [meRes, usersRes] = await Promise.all([
    withMe ? cachedGet(appState, '/api/users/-/') : null,
    cachedGet(appState, '/api/transactions/history/users/?all=1').then(res =>
      Array.isArray(res?.data)
        ? res
        : cachedGet(
            appState,
            appState.permissions?.canManageUsers
              ? '/api/users/'
              : '/api/transactions/history/users/'
          )
    ),
  ])
  const me = meRes?.data?.name
    ? {name: meRes.data.name, full_name: meRes.data.full_name ?? ''}
    : null
  // disabled and unconfirmed accounts have a negative role
  const users = (Array.isArray(usersRes?.data) ? usersRes.data : [])
    .filter(user => user?.name && !(user.role < 0))
    .map(user => ({name: user.name, full_name: user.full_name ?? ''}))
  if (me && !users.some(user => user.name === me.name)) {
    users.push(me)
  }
  return {users, me}
}

// the first letter of a name, also if it is made of two code units
export function initial(name) {
  const [first = ''] = name ?? ''
  return first.toLocaleUpperCase()
}

function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16)
  // eslint-disable-next-line no-bitwise
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function rgbToHex(rgb) {
  return `#${rgb
    .map(c => Math.round(c).toString(16).padStart(2, '0'))
    .join('')}`
}

// relative luminance after WCAG 2
function luminance(rgb) {
  const [r, g, b] = rgb.map(c => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// the contrast of white text on a #rrggbb colour
export function contrastWithWhite(hex) {
  return 1.05 / (luminance(hexToRgb(hex)) + 0.05)
}

// The colour darkened just enough for white text to reach MIN_CONTRAST
export function darkenForWhiteText(hex) {
  const rgb = hexToRgb(hex)
  let factor = 1
  let darker = hex
  while (contrastWithWhite(darker) < MIN_CONTRAST && factor > 0) {
    factor = Math.max(0, factor - 0.02)
    darker = rgbToHex(rgb.map(c => c * factor))
  }
  return darker
}

const AVATAR_COLORS = [
  '#c62828',
  '#ad1457',
  '#6a1b9a',
  '#4527a0',
  '#283593',
  '#1565c0',
  '#00695c',
  '#2e7d32',
  '#6d4c41',
  '#455a64',
  '#bf360c',
  '#00838f',
]

// The background of a person's avatar as #rrggbb, which stays the same for
// a name (from its FNV-1a hash) and is dark enough for white text
export function avatarColor(name) {
  let hash = 0x811c9dc5
  for (const char of name ?? '') {
    /* eslint-disable no-bitwise */
    hash ^= char.codePointAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
    /* eslint-enable no-bitwise */
  }
  return darkenForWhiteText(AVATAR_COLORS[hash % AVATAR_COLORS.length])
}
