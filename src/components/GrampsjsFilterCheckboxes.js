import {LitElement, css, html, nothing} from 'lit'
import {mdiMagnify} from '@mdi/js'
import '@material/web/checkbox/checkbox'
import '@material/web/textfield/outlined-text-field'

import './GrampsjsIcon.js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent} from '../util.js'
import {rulesEqual} from '../filterDefinitions.js'

// Lists with more entries than this get a search field
const SEARCH_MIN_ENTRIES = 8

// The indices of the entries whose label contains the search text
export function matchingEntries(entries, search) {
  const text = search.trim().toLocaleLowerCase()
  return entries
    .map((_entry, i) => i)
    .filter(i => !text || entries[i].label.toLocaleLowerCase().includes(text))
}

// The checked rules after checking or unchecking the entry at `index`, in
// the order of the entries
export function toggleEntry(entries, rules, index, checked) {
  const {rule} = entries[index]
  const others = rules.filter(r => !rulesEqual(r, rule))
  const result = checked ? [...others, rule] : others
  return entries
    .map(entry => entry.rule)
    .filter(r => result.some(other => rulesEqual(other, r)))
}

export class GrampsjsFilterCheckboxes extends GrampsjsAppStateMixin(
  LitElement
) {
  static get styles() {
    return [
      sharedStyles,
      css`
        label {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0.5em 0;
          cursor: pointer;
        }

        .count {
          margin-left: auto;
          padding-left: 16px;
          font-size: 13px;
          color: var(--md-sys-color-on-surface-variant);
          font-variant-numeric: tabular-nums;
        }

        .zero {
          opacity: 0.6;
        }

        md-outlined-text-field {
          width: 100%;
          margin-bottom: 4px;
          --md-outlined-text-field-top-space: 8px;
          --md-outlined-text-field-bottom-space: 8px;
        }

        /* only long lists scroll: the checkboxes' touch targets reach past
        the rows, so a short list with overflow would show a scrollbar */
        .entries.long {
          max-height: 320px;
          overflow-x: hidden;
          overflow-y: auto;
        }

        .empty {
          font-size: 14px;
          color: var(--md-sys-color-on-surface-variant);
          margin: 0.5em 0;
        }
      `,
    ]
  }

  static get properties() {
    return {
      section: {type: Object},
      rules: {type: Array},
      _search: {type: String},
    }
  }

  constructor() {
    super()
    this.section = {entries: []}
    this.rules = []
    this._search = ''
  }

  render() {
    const {entries} = this.section
    const shown = matchingEntries(entries, this._search)
    return html`
      ${entries.length > SEARCH_MIN_ENTRIES
        ? html`<md-outlined-text-field
            type="search"
            aria-label="${this._('Search')}"
            placeholder="${this._('Search')}"
            .value="${this._search}"
            @input="${e => {
              this._search = e.target.value
            }}"
          >
            <grampsjs-icon
              slot="leading-icon"
              path="${mdiMagnify}"
              color="currentColor"
            ></grampsjs-icon>
          </md-outlined-text-field>`
        : nothing}
      <div class="entries ${shown.length > SEARCH_MIN_ENTRIES ? 'long' : ''}">
        ${shown.map(i => this._renderEntry(entries[i], i))}
        ${shown.length === 0 && entries.length > 0
          ? html`<p class="empty">${this._('None')}</p>`
          : nothing}
      </div>
    `
  }

  _renderEntry(entry, i) {
    const checked = this.rules.some(rule => rulesEqual(rule, entry.rule))
    return html`
      <label class="${entry.count === 0 && !checked ? 'zero' : ''}">
        <md-checkbox
          data-index="${i}"
          .checked="${checked}"
          @change="${this._handleChange}"
        ></md-checkbox>
        <span>${entry.label}</span>
        ${entry.count === undefined
          ? nothing
          : html`<span class="count">${entry.count}</span>`}
      </label>
    `
  }

  // Entries hidden by the search keep their state
  _handleChange(e) {
    const rules = toggleEntry(
      this.section.entries,
      this.rules,
      Number(e.target.dataset.index),
      e.target.checked
    )
    fireEvent(this, 'filter-section:change', {rules})
  }
}

window.customElements.define(
  'grampsjs-filter-checkboxes',
  GrampsjsFilterCheckboxes
)
