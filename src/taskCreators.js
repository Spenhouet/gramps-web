/*
Creators of tasks: the users that added them, from the change history.
One request lists who added each source, for all tasks at once.
*/

export const CREATORS_ENDPOINT =
  '/api/transactions/history/objects/Source/?change_type=add'

// The users that added the objects, as a Map of handle to {name, full_name}.
// Changes without a known user, e.g. from Gramps desktop or a deleted
// account, are left out. If an object was added more than once, e.g. again
// by an undo, the latest addition counts.
export function creatorsFromChanges(changes) {
  const creators = new Map()
  for (const change of changes ?? []) {
    const user = change?.connection?.user
    if (change?.obj_handle && user?.name) {
      creators.set(change.obj_handle, {
        name: user.name,
        full_name: user.full_name ?? '',
      })
    }
  }
  return creators
}

// The creators of all sources, or null if they are unknown: the user may
// not view the history, or the backend can't list it by class yet
export async function fetchTaskCreators(appState) {
  if (!appState.permissions?.canViewPrivate) {
    return null
  }
  const res = await appState.apiGet(CREATORS_ENDPOINT, {background: true})
  if (!Array.isArray(res?.data)) {
    return null
  }
  return creatorsFromChanges(res.data)
}

// the creator of a task, or undefined
export function taskCreator(task, creators) {
  return creators?.get(task?.handle)
}
