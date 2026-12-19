import {describe, it, expect} from 'vitest'

import {
  decodeFilterParams,
  decodePill,
  encodeFilterParams,
  encodePill,
  replaceFilterParams,
} from '../../src/filterUrl.js'
import {newCondition, newGroup, serializeNode} from '../../src/filterBuilder.js'

const openPill = {
  sectionId: 'taskStatus',
  rule: {name: 'Status', values: ['Open']},
}
const namePill = {
  sectionId: 'SearchName:0',
  rule: {name: 'SearchName', values: ['Dunn, Christina']},
}
const birthPill = {
  sectionId: 'HasBirth:0',
  rule: {name: 'HasBirth', values: ['between 1800 and 1900', '', '']},
}

function orTree() {
  const group = newGroup('or')
  group.children = [
    newCondition('HasTag', ['ToDo']),
    newCondition('HasTag', ['Done']),
  ]
  return group
}

describe('filter URL', () => {
  it('writes pills readably', () => {
    expect(encodePill(openPill)).toBe('taskStatus~Status~Open')
    expect(encodePill(namePill)).toBe('SearchName:0~SearchName~Dunn,+Christina')
    expect(encodePill(birthPill)).toBe(
      'HasBirth:0~HasBirth~between+1800+and+1900~~'
    )
  })

  it('reads back pills with any characters', () => {
    const odd = {
      sectionId: 'MatchesQuery:0',
      rule: {name: 'MatchesQuery', values: ['name ~ "a+b & c=d" 50% ü']},
    }
    for (const pill of [openPill, namePill, birthPill, odd]) {
      expect(decodePill(encodePill(pill))).toEqual(pill)
    }
  })

  it('skips invalid pills', () => {
    expect(decodePill('taskStatus')).toBe(null)
    expect(decodePill('~Status~Open')).toBe(null)
    expect(decodePill('a~b~%E0%A4%A')).toBe(null)
  })

  it('encodes and decodes all parts', () => {
    const tree = orTree()
    const params = encodeFilterParams(
      {pills: [openPill, birthPill], tree, view: 'v1', sort: 'priority'},
      {defaultSort: 'status'}
    )
    const decoded = decodeFilterParams(`?${params.join('&')}`)
    expect(decoded).toMatchObject({
      present: true,
      pills: [openPill, birthPill],
      view: 'v1',
      sort: 'priority',
    })
    expect(serializeNode(decoded.tree)).toEqual(serializeNode(tree))
  })

  it('leaves out empty parts and the default sort order', () => {
    expect(
      encodeFilterParams(
        {pills: [], tree: null, view: '', sort: 'status'},
        {
          defaultSort: 'status',
        }
      )
    ).toEqual([])
    expect(decodeFilterParams('')).toEqual({
      present: false,
      pills: [],
      tree: null,
      view: '',
      sort: '',
    })
  })

  it('ignores other parameters and broken trees', () => {
    const decoded = decodeFilterParams(
      '?x=1&tree=%7Bnot+json&f=taskStatus~Status~Done'
    )
    expect(decoded.present).toBe(true)
    expect(decoded.tree).toBe(null)
    expect(decoded.pills).toEqual([
      {sectionId: 'taskStatus', rule: {name: 'Status', values: ['Done']}},
    ])
  })

  it('replaces the filter parameters and keeps the others', () => {
    expect(replaceFilterParams('?x=1&f=a~b&view=v', ['f=c~d'])).toBe(
      '?x=1&f=c~d'
    )
    expect(replaceFilterParams('?f=a~b', [])).toBe('')
    expect(replaceFilterParams('', ['sort=-name'])).toBe('?sort=-name')
  })
})
