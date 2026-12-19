/*
Grouping of the media list by source, person or place.

Most media in a family tree are scans of records, attached to citations
rather than to people. The groups therefore follow the citations of each
media object:

- source: media -> citation -> source
- person: media -> citation -> event or family -> person, plus the people a
  media object or its citations are attached to directly
- place: media -> citation -> event -> place, taken up to the city, town
  or village it is in, so that a street or a farm counts as its village

Media that don't reach a group go to one of a few special groups at the end.
All functions here are pure; the view fetches the data, see
GrampsjsViewMediaObjects.js.

Expected shapes (only the keys used here):

- media: {handle, gramps_id, desc, profile: {date}, backlinks: {citation,
  person, ...}}
- citations: {handle, source_handle, backlinks: {event, person, family},
  profile: {page, source: {title, author, pubinfo, gramps_id}}}
- events: {handle, place, backlinks: {person, family}, profile: {summary,
  date, place, place_name}}
- families: {handle, father_handle, mother_handle}
- people: {handle, gramps_id, profile: {name_display, birth: {date},
  death: {date}}}
- places: {handle, place_type, name: {value}, placeref_list: [{ref}]}
*/

export const GROUP_MODES = ['source', 'person', 'place', 'none']

export const DEFAULT_GROUP_MODE = 'none'

// keys of the special groups, which always come after the others
export const PHOTOS_GROUP = '_photos'
export const OTHER_GROUP = '_other'
export const UNLINKED_GROUP = '_unlinked'

// Places that are part of a settlement, as Gramps place types. A media
// object cited for such a place is grouped under the enclosing place.
const PARTS_OF_SETTLEMENTS = new Set([
  'Address',
  'Borough',
  'Building',
  'District',
  'Farm',
  'Neighborhood',
  'Number',
  'Street',
  'Unknown',
])

export function isGroupMode(value) {
  return GROUP_MODES.includes(value)
}

function byHandle(objects) {
  return new Map((objects || []).map(obj => [obj.handle, obj]))
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function compareText(a, b) {
  return `${a}`.localeCompare(`${b}`, undefined, {sensitivity: 'base'})
}

function hasBacklinks(media) {
  return Object.values(media.backlinks || {}).some(
    handles => handles?.length > 0
  )
}

// The first year in a date string like "1889-04-21" or "um 1900"
export function yearOf(date) {
  return `${date || ''}`.match(/\d{3,4}/)?.[0] || ''
}

// The display name of a person without the comma of a missing surname or
// given name
function personName(person) {
  return `${person?.profile?.name_display || ''}`
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .trim()
}

function hasSurname(person) {
  return (
    !!person?.profile?.name_surname ||
    !/^\s*,/.test(person?.profile?.name_display || '')
  )
}

// "Maier, Johann Georg (1792–1831)"
export function personLabel(person) {
  const name = personName(person) || person?.gramps_id || ''
  const birth = yearOf(person?.profile?.birth?.date)
  const death = yearOf(person?.profile?.death?.date)
  return birth || death ? `${name} (${birth}–${death})` : name
}

// "Tod - Maier, Johann Georg (1831-03-02)"
export function eventLabel(event) {
  const {summary, date} = event?.profile || {}
  if (!summary) {
    return ''
  }
  return date ? `${summary} (${date})` : summary
}

// The objects the grouping is computed from, looked up by handle
export function indexGroupData({
  citations = [],
  events = [],
  families = [],
  people = [],
  places = [],
} = {}) {
  return {
    citations: byHandle(citations),
    events: byHandle(events),
    families: byHandle(families),
    people: byHandle(people),
    places: byHandle(places),
    settlements: new Map(),
  }
}

function placeName(place) {
  return place?.name?.value || ''
}

function placeType(place) {
  const type = place?.place_type
  return typeof type === 'string' ? type : type?.string || ''
}

/*
The place an event is grouped under, `{handle, name, title}`: the event's
place, or the first enclosing place that is not part of a settlement. The
title names the place and the places enclosing it. Without the places,
the event's own place.
*/
export function settlementOf(event, index) {
  const handle = event?.place
  if (!handle) {
    return null
  }
  if (index.settlements.has(handle)) {
    return index.settlements.get(handle)
  }
  const chain = []
  const seen = new Set()
  let place = index.places.get(handle)
  while (place && !seen.has(place.handle)) {
    seen.add(place.handle)
    chain.push(place)
    place = index.places.get(place.placeref_list?.[0]?.ref)
  }
  let result
  if (chain.length === 0) {
    result = {
      handle,
      name: event.profile?.place_name || event.profile?.place || '',
      title: event.profile?.place || '',
    }
  } else {
    const level = chain.findIndex(p => !PARTS_OF_SETTLEMENTS.has(placeType(p)))
    const at = level < 0 ? 0 : level
    result = {
      handle: chain[at].handle,
      name: placeName(chain[at]),
      title: chain.slice(at).map(placeName).filter(Boolean).join(', '),
    }
  }
  index.settlements.set(handle, result)
  return result
}

function citationsOf(media, index) {
  return (media.backlinks?.citation || [])
    .map(handle => index.citations.get(handle))
    .filter(Boolean)
}

function eventsOf(citation, index) {
  return (citation.backlinks?.event || [])
    .map(handle => index.events.get(handle))
    .filter(Boolean)
}

function parentsOf(familyHandles, index) {
  return (familyHandles || []).flatMap(handle => {
    const family = index.families.get(handle)
    return family ? [family.father_handle, family.mother_handle] : []
  })
}

// The people a citation is about: those it is attached to, the parents of
// the families it is attached to, and the people and families of the events
// it is attached to
function peopleOfCitation(citation, index) {
  const events = eventsOf(citation, index)
  return unique([
    ...(citation.backlinks?.person || []),
    ...parentsOf(citation.backlinks?.family, index),
    ...events.flatMap(event => [
      ...(event.backlinks?.person || []),
      ...parentsOf(event.backlinks?.family, index),
    ]),
  ])
}

// Caption of a media object reached through citations: the pages, and the
// first cited event with the number of further ones
function citationCaption(citations, index) {
  const pages = unique(citations.map(c => c.profile?.page))
  const events = unique(
    citations.flatMap(c => eventsOf(c, index).map(eventLabel))
  )
  return {
    caption: pages.join('; '),
    detail:
      events.length > 1
        ? `${events[0]} +${events.length - 1}`
        : events[0] || '',
  }
}

function mediaCaption(media) {
  return {caption: media.desc || media.gramps_id || '', detail: ''}
}

// A group under construction, keeps its media in the order of the list
function newGroup(key, props) {
  return {key, ...props, items: [], _seen: new Set()}
}

function addItem(group, media, caption) {
  if (group._seen.has(media.handle)) {
    return
  }
  group._seen.add(media.handle)
  group.items.push({media, ...caption})
}

function finishGroup(group) {
  const {_seen, ...rest} = group
  return {...rest, count: group.items.length}
}

// The special group a media object goes to when it reaches no regular group
function fallbackGroupKey(media) {
  if (!hasBacklinks(media)) {
    return UNLINKED_GROUP
  }
  return OTHER_GROUP
}

function specialGroups(mode) {
  return {
    [PHOTOS_GROUP]: newGroup(PHOTOS_GROUP, {
      special: true,
      title: 'Photos of people',
      meta: 'Linked directly to people',
    }),
    [OTHER_GROUP]: newGroup(OTHER_GROUP, {
      special: true,
      title: {
        source: 'Without source',
        person: 'Without person',
        place: 'Without place',
      }[mode],
    }),
    [UNLINKED_GROUP]: newGroup(UNLINKED_GROUP, {
      special: true,
      title: 'Not linked',
    }),
  }
}

function peopleNames(handles, index) {
  return handles
    .map(handle => index.people.get(handle)?.profile?.name_display)
    .filter(Boolean)
    .join('; ')
}

function groupBySource(mediaList, index) {
  const groups = new Map()
  const special = specialGroups('source')
  for (const media of mediaList) {
    const citations = citationsOf(media, index)
    const bySource = new Map()
    for (const citation of citations) {
      const key = citation.source_handle || ''
      if (!bySource.has(key)) bySource.set(key, [])
      bySource.get(key).push(citation)
    }
    for (const [key, sourceCitations] of bySource) {
      if (!groups.has(key)) {
        const source = sourceCitations[0].profile?.source || {}
        groups.set(
          key,
          newGroup(key, {
            title: source.title || source.gramps_id || '',
            meta: source.author || source.pubinfo || '',
            path: source.gramps_id ? `source/${source.gramps_id}` : '',
            events: new Set(),
            places: new Map(),
          })
        )
      }
      const group = groups.get(key)
      addItem(group, media, citationCaption(sourceCitations, index))
      for (const citation of sourceCitations) {
        for (const event of eventsOf(citation, index)) {
          group.events.add(event.handle)
          const place = settlementOf(event, index)?.name
          if (place) {
            group.places.set(place, (group.places.get(place) || 0) + 1)
          }
        }
      }
    }
    const direct = media.backlinks?.person || []
    if (direct.length > 0) {
      addItem(special[PHOTOS_GROUP], media, {
        caption: peopleNames(direct, index) || mediaCaption(media).caption,
        detail: media.profile?.date || '',
      })
    }
    if (bySource.size === 0 && direct.length === 0) {
      addItem(special[fallbackGroupKey(media)], media, mediaCaption(media))
    }
  }
  const regular = [...groups.values()].map(group => {
    const {events, places, ...rest} = group
    // the place most of the cited events took place at
    const place =
      [...places.entries()].sort(
        (a, b) => b[1] - a[1] || compareText(a[0], b[0])
      )[0]?.[0] || ''
    return {...rest, _seen: group._seen, eventCount: events.size, place}
  })
  regular.sort(
    (a, b) =>
      !a.place - !b.place ||
      compareText(a.place, b.place) ||
      compareText(a.title, b.title)
  )
  return [...regular, ...Object.values(special)]
}

function groupByPerson(mediaList, index) {
  const groups = new Map()
  const special = specialGroups('person')
  const groupOf = handle => {
    if (!groups.has(handle)) {
      const person = index.people.get(handle)
      groups.set(
        handle,
        newGroup(handle, {
          title: person ? personLabel(person) : handle,
          // people without surname come last
          sortName: person && hasSurname(person) ? personName(person) : '',
          path: person?.gramps_id ? `person/${person.gramps_id}` : '',
        })
      )
    }
    return groups.get(handle)
  }
  for (const media of mediaList) {
    let reached = false
    for (const handle of unique(media.backlinks?.person || [])) {
      addItem(groupOf(handle), media, {
        caption: mediaCaption(media).caption,
        detail: media.profile?.date || '',
      })
      reached = true
    }
    for (const citation of citationsOf(media, index)) {
      for (const handle of peopleOfCitation(citation, index)) {
        addItem(groupOf(handle), media, {
          caption: citation.profile?.source?.title || '',
          detail: citation.profile?.page || '',
        })
        reached = true
      }
    }
    if (!reached) {
      addItem(special[fallbackGroupKey(media)], media, mediaCaption(media))
    }
  }
  const regular = [...groups.values()].sort(
    (a, b) =>
      !a.sortName - !b.sortName ||
      compareText(a.sortName, b.sortName) ||
      compareText(a.title, b.title)
  )
  return [...regular, special[OTHER_GROUP], special[UNLINKED_GROUP]]
}

function groupByPlace(mediaList, index) {
  const groups = new Map()
  const special = specialGroups('place')
  for (const media of mediaList) {
    let reached = false
    for (const citation of citationsOf(media, index)) {
      for (const event of eventsOf(citation, index)) {
        const settlement = settlementOf(event, index)
        if (!settlement) continue
        const key = settlement.handle
        if (!groups.has(key)) {
          groups.set(
            key,
            newGroup(key, {
              title: settlement.name || settlement.title || key,
              tooltip: settlement.title,
              sources: new Set(),
            })
          )
        }
        const group = groups.get(key)
        addItem(group, media, {
          caption: eventLabel(event),
          detail: citation.profile?.source?.title || '',
        })
        group.sources.add(citation.source_handle)
        reached = true
      }
    }
    if (!reached) {
      addItem(special[fallbackGroupKey(media)], media, mediaCaption(media))
    }
  }
  const regular = [...groups.values()]
    .map(group => {
      const {sources, ...rest} = group
      return {...rest, _seen: group._seen, sourceCount: sources.size}
    })
    .sort((a, b) => compareText(a.title, b.title))
  return [...regular, special[OTHER_GROUP], special[UNLINKED_GROUP]]
}

/*
Groups the media by `mode`, keeping their order within each group. A media
object is in every group it reaches. Returns a list of groups
`{key, title, meta, path, special, count, items: [{media, caption, detail}]}`
without empty ones. Source groups also have `place` and `eventCount`, place
groups `sourceCount` and `tooltip`. Titles of special groups are untranslated.
*/
export function groupMedia(mode, mediaList, index) {
  const grouper = {
    source: groupBySource,
    person: groupByPerson,
    place: groupByPlace,
  }[mode]
  if (!grouper) {
    return []
  }
  return grouper(mediaList || [], index || indexGroupData())
    .map(finishGroup)
    .filter(group => group.count > 0)
}

function initial(text) {
  return `${text || ''}`.trim().charAt(0).toLocaleUpperCase() || '#'
}

/*
The part of the labels that all of them start with, up to and including the
last ", " in it, e.g. "Greenhill, parish book, " of "Greenhill, parish
book, Baptisms I" and "Greenhill, parish book, Banns
I". Empty for fewer than two labels or if it would leave a label empty.
*/
export function commonLabelPrefix(labels) {
  if (labels.length < 2) {
    return ''
  }
  let prefix = labels[0]
  for (const label of labels.slice(1)) {
    let i = 0
    while (i < prefix.length && i < label.length && prefix[i] === label[i]) {
      i += 1
    }
    prefix = prefix.slice(0, i)
  }
  const cut = prefix.lastIndexOf(', ')
  if (cut < 0) {
    return ''
  }
  prefix = prefix.slice(0, cut + 2)
  return labels.every(label => label.length > prefix.length) ? prefix : ''
}

/*
The entries of the jump list for the groups of `mode`, in the order of the
groups. Regular groups are nested under a heading: source groups under the
place of their events, person groups under the initial of the name. Places
are few enough to list without headings. Each entry is
`{label, count, level, target}`, where `target` is the key of the group to
scroll to and `count` the number of distinct media below it. Headings of
sources without place and of people without surname have an empty label.
Sources below a heading also have a `short` label without the start they
all share.
*/
export function jumpList(mode, groups) {
  const entries = []
  let heading = null
  let headingMedia = null
  const closeHeading = () => {
    if (heading) heading.count = headingMedia.size
  }
  for (const group of groups) {
    let headingLabel = null
    if (!group.special && mode === 'source') {
      headingLabel = group.place || ''
    } else if (!group.special && mode === 'person') {
      headingLabel = group.sortName ? initial(group.sortName) : ''
    }
    if (headingLabel === null) {
      closeHeading()
      heading = null
      entries.push({
        label: group.title,
        count: group.count,
        level: 0,
        target: group.key,
        special: !!group.special,
      })
      continue
    }
    if (!heading || heading.label !== headingLabel) {
      closeHeading()
      heading = {label: headingLabel, count: 0, level: 0, target: group.key}
      headingMedia = new Set()
      entries.push(heading)
    }
    group.items.forEach(item => headingMedia.add(item.media.handle))
    entries.push({
      label: group.title,
      count: group.count,
      level: 1,
      target: group.key,
    })
  }
  closeHeading()
  if (mode === 'source') {
    shortenNested(entries)
  }
  return entries
}

/*
Short labels for sibling entries: each label loses the longest start, up to
a ", ", that it shares with at least one sibling, so that "Greenhill, par.
book, Baptisms I" and "Greenhill, par. book, Burials I" show
"Baptisms I" and "Burials I" even next to "Stonebridge, ...".
Returns the short labels, '' where nothing is shared.
*/
export function shortLabels(labels) {
  return labels.map((label, i) => {
    let best = ''
    for (const other of labels.filter((_, j) => j !== i)) {
      const prefix = commonLabelPrefix([label, other])
      if (prefix.length > best.length) best = prefix
    }
    return best ? label.slice(best.length) : ''
  })
}

function shortenNested(entries) {
  let start = 0
  while (start < entries.length) {
    let end = start + 1
    while (end < entries.length && entries[end].level === 1) end += 1
    const nested = entries.slice(start + 1, end)
    shortLabels(nested.map(entry => entry.label)).forEach((short, i) => {
      if (short) nested[i].short = short
    })
    start = end
  }
}

// The media of the groups in the order they are shown, each once, for the
// lightbox to step through
export function groupedMediaOrder(groups) {
  const seen = new Set()
  const result = []
  for (const group of groups) {
    for (const {media} of group.items) {
      if (!seen.has(media.handle)) {
        seen.add(media.handle)
        result.push(media)
      }
    }
  }
  return result
}
