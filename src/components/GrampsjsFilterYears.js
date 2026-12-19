/*
The editor of a years section: before, after or in a year, or between two
years. With the section's `endpoint`, it shows how many objects match the
input, from the total count of a request for one object.
*/

import {LitElement, css, html, nothing} from 'lit'
import '@material/web/textfield/outlined-text-field'

import './GrampsjsPillToggle.js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent, debounce} from '../util.js'
import {
  YEAR_MODES,
  parseYearsRule,
  rulesEqual,
  yearsModeRule,
} from '../filterDefinitions.js'

const MODE_LABELS = {
  before: 'Before',
  after: 'After',
  between: 'Between',
  exact: 'Exact',
}

export class GrampsjsFilterYears extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        grampsjs-pill-toggle {
          --grampsjs-pill-toggle-margin: 0;
          --grampsjs-pill-toggle-padding: 6px 14px;
        }

        /* as wide in each mode as with two fields */
        .inputs {
          display: flex;
          gap: 12px;
          min-width: 332px;
        }

        md-outlined-text-field {
          width: 160px;
        }

        .count {
          min-height: 20px;
          font-size: 14px;
          color: var(--md-sys-color-on-surface-variant);
        }
      `,
    ]
  }

  static get properties() {
    return {
      section: {type: Object},
      rules: {type: Array},
      _mode: {type: String},
      // objects matching the input, -1 while unknown
      _count: {type: Number},
    }
  }

  constructor() {
    super()
    this.section = {}
    this.rules = []
    this._mode = 'between'
    this._count = -1
    // the rule whose count is shown or loading
    this._countRule = null
    this._handleInput = debounce(() => this._applyInput(), 1000)
    this._updateCount = debounce(() => this._fetchCount(), 300)
  }

  // the mode of the applied rule, until the user picks another
  willUpdate(changed) {
    super.willUpdate(changed)
    if (changed.has('rules') && this.rules[0]) {
      this._mode = parseYearsRule(this.rules[0], this.section.index).mode
    }
  }

  firstUpdated() {
    this._handleCountInput()
  }

  render() {
    const {year, yearUntil} = parseYearsRule(this.rules[0], this.section.index)
    const maxYear = new Date().getFullYear()
    const isSpan = this._mode === 'between'
    return html`
      <grampsjs-pill-toggle
        muted
        .appState="${this.appState}"
        ariaLabel="${this.section.label}"
        .options="${YEAR_MODES.map(mode => ({
          value: mode,
          label: this._(MODE_LABELS[mode]),
        }))}"
        .selected="${this._mode}"
        @pill-toggle:change="${this._handleModeChange}"
      ></grampsjs-pill-toggle>
      <div class="inputs">
        <md-outlined-text-field
          type="number"
          max="${maxYear}"
          label="${isSpan ? this._('From') : this._('Year')}"
          id="year-from"
          value="${year}"
          @input="${this._handleYearInput}"
        ></md-outlined-text-field>
        ${isSpan
          ? html`<md-outlined-text-field
              type="number"
              max="${maxYear}"
              label="${this._('To')}"
              id="year-until"
              value="${yearUntil || maxYear}"
              @input="${this._handleYearInput}"
            ></md-outlined-text-field>`
          : nothing}
      </div>
      ${this.section.endpoint
        ? html`<div class="count" aria-live="polite">
            ${this._count >= 0 ? `${this._('Matches')}: ${this._count}` : ''}
          </div>`
        : nothing}
    `
  }

  // the rule of the current input, or null
  get _inputRule() {
    const year = this.renderRoot?.querySelector('#year-from')?.value ?? ''
    const yearUntil = this.renderRoot?.querySelector('#year-until')?.value ?? ''
    return yearsModeRule(this.section, this._mode, year, yearUntil)
  }

  _handleYearInput() {
    this._handleCountInput()
    this._handleInput()
  }

  // A new mode applies to the entered year right away
  async _handleModeChange(e) {
    this._mode = e.detail.value
    await this.updateComplete
    this._applyInput()
    this._handleCountInput()
  }

  _applyInput() {
    const year = this.renderRoot.querySelector('#year-from')?.value
    if (!year) {
      fireEvent(this, 'filter-section:change', {rules: []})
      return
    }
    const rule = this._inputRule
    if (rule !== null) {
      fireEvent(this, 'filter-section:change', {rules: [rule]})
    }
  }

  _handleCountInput() {
    if (!this.section.endpoint) {
      return
    }
    const rule = this._inputRule
    if (rule !== null && rulesEqual(rule, this._countRule)) {
      return
    }
    this._countRule = rule
    this._count = -1
    if (rule !== null) {
      this._updateCount()
    }
  }

  async _fetchCount() {
    const rule = this._countRule
    if (rule === null) {
      return
    }
    const rules = encodeURIComponent(JSON.stringify({rules: [rule]}))
    const data = await this.appState.apiGet(
      `/api/${this.section.endpoint}/?keys=handle&page=1&pagesize=1&rules=${rules}`
    )
    // the input has changed meanwhile
    if (rule !== this._countRule) {
      return
    }
    const count = Number(data?.total_count)
    this._count = 'data' in data && !Number.isNaN(count) ? count : -1
  }
}

window.customElements.define('grampsjs-filter-years', GrampsjsFilterYears)
