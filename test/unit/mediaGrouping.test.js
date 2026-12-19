import {describe, it, expect} from 'vitest'
import {
  OTHER_GROUP,
  PHOTOS_GROUP,
  UNLINKED_GROUP,
  commonLabelPrefix,
  shortLabels,
  groupMedia,
  groupedMediaOrder,
  indexGroupData,
  jumpList,
  personLabel,
  settlementOf,
  yearOf,
} from '../../src/mediaGrouping.js'

// A small tree: two church books of Greenhill and a civil register of
// Brookfield, a baptism and a burial in Greenhill (one at a farm there), a
// marriage in Brookfield, and photos linked to people
const places = [
  {handle: 'pDE', place_type: 'Country', name: {value: 'Countryland'}},
  {
    handle: 'pGreen',
    place_type: 'Village',
    name: {value: 'Greenhill'},
    placeref_list: [{ref: 'pDE'}],
  },
  {
    handle: 'pFarm',
    place_type: 'Farm',
    name: {value: 'Hill Farm'},
    placeref_list: [{ref: 'pGreen'}],
  },
  {
    handle: 'pBrook',
    place_type: 'City',
    name: {value: 'Brookfield'},
    placeref_list: [{ref: 'pDE'}],
  },
]

const people = [
  {
    handle: 'hMaier',
    gramps_id: 'I1',
    profile: {
      name_display: 'Maier, Johann',
      name_surname: 'Maier',
      birth: {date: '1792-03-01'},
      death: {date: '1831'},
    },
  },
  {
    handle: 'hRoth',
    gramps_id: 'I2',
    profile: {name_display: 'Roth, Anna', name_surname: 'Roth'},
  },
  {
    handle: 'hKind',
    gramps_id: 'I3',
    profile: {name_display: 'Maier, Jakob', name_surname: 'Maier'},
  },
  {
    handle: 'hNoSurname',
    gramps_id: 'I4',
    profile: {name_display: ', Perrine', name_surname: ''},
  },
]

const families = [
  {handle: 'fMR', father_handle: 'hMaier', mother_handle: 'hRoth'},
]

const events = [
  {
    handle: 'eBapt',
    place: 'pGreen',
    backlinks: {person: ['hKind']},
    profile: {summary: 'Baptism - Maier, Jakob', date: '1820-05-01'},
  },
  {
    handle: 'eBurial',
    place: 'pFarm',
    backlinks: {person: ['hMaier']},
    profile: {summary: 'Burial - Maier, Johann', date: '1831-02-02'},
  },
  {
    handle: 'eMarr',
    place: 'pBrook',
    backlinks: {family: ['fMR']},
    profile: {summary: 'Marriage', date: '1819'},
  },
]

const source = (title, id) => ({title, gramps_id: id, author: 'Parish office'})
const citations = [
  {
    handle: 'cBapt',
    source_handle: 'sBapt',
    backlinks: {event: ['eBapt']},
    profile: {page: 'p. 3', source: source('Greenhill, Baptisms', 'S1')},
  },
  {
    handle: 'cBurial',
    source_handle: 'sBur',
    backlinks: {event: ['eBurial'], person: ['hMaier']},
    profile: {page: 'p. 41', source: source('Greenhill, Burials', 'S2')},
  },
  {
    handle: 'cMarr',
    source_handle: 'sMarr',
    backlinks: {event: ['eMarr']},
    profile: {page: 'No. 12', source: source('Brookfield, Marriages', 'S3')},
  },
  {
    handle: 'cBapt2',
    source_handle: 'sBapt',
    backlinks: {event: ['eBapt']},
    profile: {page: 'p. 4', source: source('Greenhill, Baptisms', 'S1')},
  },
]

const media = [
  {handle: 'm1', gramps_id: 'O1', backlinks: {citation: ['cBapt']}},
  // one scan, two pages of the same book
  {handle: 'm2', gramps_id: 'O2', backlinks: {citation: ['cBapt', 'cBapt2']}},
  {handle: 'm3', gramps_id: 'O3', backlinks: {citation: ['cBurial']}},
  // cited by two sources
  {
    handle: 'm4',
    gramps_id: 'O4',
    backlinks: {citation: ['cMarr', 'cBurial']},
  },
  {
    handle: 'm5',
    gramps_id: 'O5',
    desc: 'Portrait',
    profile: {date: 'um 1830'},
    backlinks: {person: ['hMaier']},
  },
  {handle: 'm6', gramps_id: 'O6', desc: 'Memo', backlinks: {note: ['n1']}},
  {handle: 'm7', gramps_id: 'O7', desc: 'Lose', backlinks: {}},
  {
    handle: 'm8',
    gramps_id: 'O8',
    backlinks: {person: ['hNoSurname']},
  },
]

const index = () =>
  indexGroupData({citations, events, families, people, places})

const keys = groups => groups.map(group => group.key)
const handles = group => group.items.map(item => item.media.handle)
const byKey = (groups, key) => groups.find(group => group.key === key)

describe('grouping media by source', () => {
  const groups = groupMedia('source', media, index())

  it('makes a group per source, sorted by place, then title', () => {
    expect(keys(groups)).toEqual([
      'sMarr',
      'sBapt',
      'sBur',
      PHOTOS_GROUP,
      OTHER_GROUP,
      UNLINKED_GROUP,
    ])
    expect(groups.map(group => group.place).slice(0, 3)).toEqual([
      'Brookfield',
      'Greenhill',
      'Greenhill',
    ])
  })

  it('keeps the order of the list and puts a media object in each of its sources', () => {
    expect(handles(byKey(groups, 'sBapt'))).toEqual(['m1', 'm2'])
    expect(handles(byKey(groups, 'sBur'))).toEqual(['m3', 'm4'])
    expect(handles(byKey(groups, 'sMarr'))).toEqual(['m4'])
  })

  it('captions a media object with its pages and the cited event', () => {
    const [, second] = byKey(groups, 'sBapt').items
    expect(second.caption).toBe('p. 3; p. 4')
    expect(second.detail).toBe('Baptism - Maier, Jakob (1820-05-01)')
  })

  it('describes the source and counts its media and cited events', () => {
    const group = byKey(groups, 'sBur')
    expect(group).toMatchObject({
      title: 'Greenhill, Burials',
      meta: 'Parish office',
      path: 'source/S2',
      count: 2,
      eventCount: 1,
    })
  })

  it('collects photos of people, other links and unlinked media apart', () => {
    expect(handles(byKey(groups, PHOTOS_GROUP))).toEqual(['m5', 'm8'])
    expect(byKey(groups, PHOTOS_GROUP).items[0]).toMatchObject({
      caption: 'Maier, Johann',
      detail: 'um 1830',
    })
    expect(handles(byKey(groups, OTHER_GROUP))).toEqual(['m6'])
    expect(handles(byKey(groups, UNLINKED_GROUP))).toEqual(['m7'])
  })

  it('leaves out empty groups', () => {
    const only = groupMedia('source', [media[0]], index())
    expect(keys(only)).toEqual(['sBapt'])
  })
})

describe('grouping media by person', () => {
  const groups = groupMedia('person', media, index())

  it('reaches people through events, families and direct links', () => {
    // m3: burial of Johann; m4: marriage of Johann and Anna, and the burial
    // m5: portrait of Johann
    expect(handles(byKey(groups, 'hMaier'))).toEqual(['m3', 'm4', 'm5'])
    expect(handles(byKey(groups, 'hRoth'))).toEqual(['m4'])
    expect(handles(byKey(groups, 'hKind'))).toEqual(['m1', 'm2'])
  })

  it('sorts by name and puts people without surname last', () => {
    expect(keys(groups)).toEqual([
      'hKind',
      'hMaier',
      'hRoth',
      'hNoSurname',
      OTHER_GROUP,
      UNLINKED_GROUP,
    ])
  })

  it('titles a group with the name and life years', () => {
    expect(byKey(groups, 'hMaier')).toMatchObject({
      title: 'Maier, Johann (1792–1831)',
      path: 'person/I1',
    })
    expect(byKey(groups, 'hNoSurname').title).toBe('Perrine')
  })

  it('captions scans with the source and page', () => {
    expect(byKey(groups, 'hKind').items[0]).toMatchObject({
      caption: 'Greenhill, Baptisms',
      detail: 'p. 3',
    })
  })
})

describe('grouping media by place', () => {
  const groups = groupMedia('place', media, index())

  it('groups a farm under its village', () => {
    expect(keys(groups)).toEqual([
      'pBrook',
      'pGreen',
      OTHER_GROUP,
      UNLINKED_GROUP,
    ])
    expect(handles(byKey(groups, 'pGreen'))).toEqual(['m1', 'm2', 'm3', 'm4'])
    expect(byKey(groups, 'pGreen')).toMatchObject({
      title: 'Greenhill',
      tooltip: 'Greenhill, Countryland',
      sourceCount: 2,
    })
  })

  it('puts media of people without events in the fallback group', () => {
    expect(handles(byKey(groups, OTHER_GROUP))).toEqual(['m5', 'm6', 'm8'])
  })
})

describe('the place of an event', () => {
  it('falls back to the event profile without places', () => {
    const bare = indexGroupData({})
    expect(
      settlementOf(
        {place: 'pX', profile: {place_name: 'Nantes', place: 'Nantes, FR'}},
        bare
      )
    ).toEqual({handle: 'pX', name: 'Nantes', title: 'Nantes, FR'})
    expect(settlementOf({place: ''}, bare)).toBe(null)
  })

  it('survives a cycle of enclosing places', () => {
    const idx = indexGroupData({
      places: [
        {
          handle: 'a',
          place_type: 'Street',
          name: {value: 'A'},
          placeref_list: [{ref: 'b'}],
        },
        {
          handle: 'b',
          place_type: 'Street',
          name: {value: 'B'},
          placeref_list: [{ref: 'a'}],
        },
      ],
    })
    expect(settlementOf({place: 'a'}, idx).handle).toBe('a')
  })
})

describe('the jump list', () => {
  it('nests sources under their place with distinct media counts', () => {
    const groups = groupMedia('source', media, index())
    const entries = jumpList('source', groups)
    expect(entries.map(e => [e.level, e.short || e.label, e.count])).toEqual([
      [0, 'Brookfield', 1],
      [1, 'Brookfield, Marriages', 1],
      [0, 'Greenhill', 4],
      [1, 'Baptisms', 2],
      [1, 'Burials', 2],
      [0, 'Photos of people', 2],
      [0, 'Without source', 1],
      [0, 'Not linked', 1],
    ])
    expect(entries[0].target).toBe('sMarr')
  })

  it('nests people under the initial of their name', () => {
    const groups = groupMedia('person', media, index())
    const entries = jumpList('person', groups)
    expect(entries.map(e => [e.level, e.label])).toEqual([
      [0, 'M'],
      [1, 'Maier, Jakob'],
      [1, 'Maier, Johann (1792–1831)'],
      [0, 'R'],
      [1, 'Roth, Anna'],
      [0, ''],
      [1, 'Perrine'],
      [0, 'Without person'],
      [0, 'Not linked'],
    ])
  })

  it('lists places without headings', () => {
    const groups = groupMedia('place', media, index())
    expect(jumpList('place', groups).every(e => e.level === 0)).toBe(true)
  })
})

describe('helpers', () => {
  it('finds the shared start of labels up to a comma', () => {
    expect(
      commonLabelPrefix([
        'Greenhill, par. book, Baptisms I',
        'Greenhill, par. book, Burials I',
      ])
    ).toBe('Greenhill, par. book, ')
    expect(commonLabelPrefix(['Brookfield 1897', 'Brookfield 1920'])).toBe('')
    expect(commonLabelPrefix(['A, B', 'A, '])).toBe('')
    expect(commonLabelPrefix(['A, B'])).toBe('')
  })

  it('shortens labels by the start they share with a sibling', () => {
    const kb = 'Greenhill (Ashford), parish register copy, '
    expect(
      shortLabels([
        `${kb}Banns I 1808-1875`,
        `${kb}Burials I 1808-1854`,
        'Stonebridge (Ashton), parish register copy, Banns I',
        'Brookfield directory 1897',
      ])
    ).toEqual(['Banns I 1808-1875', 'Burials I 1808-1854', '', ''])
  })

  it('lists each media object once in the order of the groups', () => {
    const groups = groupMedia('source', media, index())
    expect(groupedMediaOrder(groups).map(m => m.handle)).toEqual([
      'm4',
      'm1',
      'm2',
      'm3',
      'm5',
      'm8',
      'm6',
      'm7',
    ])
  })

  it('reads years and labels people', () => {
    expect(yearOf('um 1900')).toBe('1900')
    expect(yearOf('')).toBe('')
    expect(personLabel({gramps_id: 'I9', profile: {}})).toBe('I9')
  })

  it('groups nothing for an unknown mode', () => {
    expect(groupMedia('none', media, index())).toEqual([])
  })
})
