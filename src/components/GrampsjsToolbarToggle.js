/*
Icon buttons that switch between layouts at the end of the filter bar,
e.g. gallery and list, or list and board. The pressed one shows the
current `value`; each has a tooltip.

Fires `toolbar-toggle:select` with the `value` of the pressed option.
*/

import {LitElement, css, html} from 'lit'
import '@material/web/iconbutton/icon-button'

import './GrampsjsIcon.js'
import './GrampsjsTooltip.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent} from '../util.js'

export class GrampsjsToolbarToggle extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return css`
      :host {
        display: inline-flex;
        align-items: center;
      }
    `
  }

  static get properties() {
    return {
      // [{value, label, icon}], label untranslated
      options: {type: Array},
      value: {type: String},
    }
  }

  constructor() {
    super()
    this.options = []
    this.value = ''
  }

  render() {
    return this.options.map(({value, label, icon}) => {
      const pressed = value === this.value
      return html`<md-icon-button
          id="btn-view-${value}"
          data-value="${value}"
          aria-label="${this._(label)}"
          aria-pressed="${pressed ? 'true' : 'false'}"
          @click="${() => fireEvent(this, 'toolbar-toggle:select', {value})}"
        >
          <grampsjs-icon
            path="${icon}"
            color="${pressed
              ? 'var(--grampsjs-color-icon-selected)'
              : 'var(--grampsjs-color-icon-default)'}"
          ></grampsjs-icon>
        </md-icon-button>
        <grampsjs-tooltip for="btn-view-${value}" .appState="${this.appState}"
          >${this._(label)}</grampsjs-tooltip
        >`
    })
  }
}

window.customElements.define('grampsjs-toolbar-toggle', GrampsjsToolbarToggle)
