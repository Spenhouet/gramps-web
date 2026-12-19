/*
A compact dropdown for the controls at the end of the filter bar, such as
"Group by" or the sort order. Wide, it is an outlined button with an icon
and the current value. With `compact`, set by the filter bar when one line
does not fit, it is an icon button with a tooltip, and `dot` marks a value
other than the default. The menu lists the options under `heading`, with a
check mark on the selected ones; `{divider: true}` separates groups.

Fires `toolbar-menu:select` with the `value` of the chosen item.
*/

import {LitElement, css, html, nothing} from 'lit'
import {mdiCheck, mdiMenuDown} from '@mdi/js'
import '@material/web/button/outlined-button'
import '@material/web/divider/divider'
import '@material/web/iconbutton/icon-button'
import '@material/web/menu/menu'
import '@material/web/menu/menu-item'

import './GrampsjsIcon.js'
import './GrampsjsTooltip.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent} from '../util.js'

// what the wide button adds to its label: padding, icon, gaps and caret
const WIDE_EXTRA = 84

export class GrampsjsToolbarMenu extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return css`
      :host {
        display: inline-flex;
        position: relative;
      }

      md-outlined-button {
        --md-outlined-button-leading-space: 12px;
        --md-outlined-button-trailing-space: 8px;
        --md-outlined-button-label-text-size: 14px;
        white-space: nowrap;
      }

      .caret {
        margin-left: -2px;
      }

      .dot {
        position: absolute;
        top: 6px;
        right: 6px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background-color: var(--md-sys-color-primary);
        pointer-events: none;
      }

      .measure {
        position: absolute;
        visibility: hidden;
        white-space: nowrap;
        font-size: 14px;
        font-weight: 500;
        pointer-events: none;
      }

      .menu-heading {
        padding: 8px 16px 4px 16px;
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
      }
    `
  }

  static get properties() {
    return {
      // mdi path of the icon
      icon: {type: String},
      // the current value, shown next to the icon while wide
      label: {type: String},
      // menu header, aria-label and tooltip
      heading: {type: String},
      // [{value, label, selected}] or {divider: true}
      items: {type: Array},
      compact: {type: Boolean, reflect: true},
      dot: {type: Boolean},
    }
  }

  constructor() {
    super()
    this.icon = ''
    this.label = ''
    this.heading = ''
    this.items = []
    this.compact = false
    this.dot = false
    this._extra = WIDE_EXTRA
  }

  // The width of the wide button, also while compact, so that the filter
  // bar can tell whether it fits
  get naturalWidth() {
    const label = this.renderRoot?.querySelector('.measure')
    const labelWidth = label?.getBoundingClientRect().width ?? 0
    return labelWidth + this._extra
  }

  render() {
    return html`
      <span class="measure" aria-hidden="true">${this.label}</span>
      ${this.compact ? this._renderIconButton() : this._renderWideButton()}
      <md-menu id="menu" anchor="button" positioning="fixed">
        <div class="menu-heading" role="presentation">${this.heading}</div>
        ${this.items.map(item => this._renderItem(item))}
      </md-menu>
    `
  }

  _renderWideButton() {
    return html`<md-outlined-button
      id="button"
      aria-label="${this.heading}: ${this.label}"
      aria-haspopup="menu"
      @click="${this._toggle}"
    >
      <grampsjs-icon
        slot="icon"
        path="${this.icon}"
        color="currentColor"
        height="20"
        width="20"
      ></grampsjs-icon>
      ${this.label}
      <grampsjs-icon
        class="caret"
        path="${mdiMenuDown}"
        color="currentColor"
        height="20"
        width="20"
      ></grampsjs-icon>
    </md-outlined-button>`
  }

  _renderIconButton() {
    return html`<md-icon-button
        id="button"
        aria-label="${this.heading}: ${this.label}"
        aria-haspopup="menu"
        @click="${this._toggle}"
      >
        <grampsjs-icon path="${this.icon}" color="currentColor"></grampsjs-icon>
      </md-icon-button>
      ${this.dot ? html`<span class="dot"></span>` : nothing}
      <grampsjs-tooltip for="button" .appState="${this.appState}"
        >${this.heading}: ${this.label}</grampsjs-tooltip
      >`
  }

  _renderItem(item) {
    if (item.divider) {
      return html`<md-divider role="separator"></md-divider>`
    }
    return html`<md-menu-item
      type="menuitem"
      .selected="${!!item.selected}"
      @click="${() =>
        fireEvent(this, 'toolbar-menu:select', {value: item.value})}"
    >
      <div slot="headline">${item.label}</div>
      ${item.selected
        ? html`<grampsjs-icon
            slot="end"
            path="${mdiCheck}"
            color="var(--md-sys-color-primary)"
            height="20"
            width="20"
          ></grampsjs-icon>`
        : nothing}
    </md-menu-item>`
  }

  // Remembers what the wide button adds to its label
  updated(changed) {
    super.updated(changed)
    if (!this.compact) {
      const button = this.renderRoot.querySelector('#button')
      const label = this.renderRoot.querySelector('.measure')
      const width = button?.getBoundingClientRect().width ?? 0
      const labelWidth = label?.getBoundingClientRect().width ?? 0
      if (width > labelWidth && labelWidth > 0) {
        this._extra = width - labelWidth
      }
    }
  }

  _toggle() {
    const menu = this.renderRoot.querySelector('#menu')
    menu.open = !menu.open
  }
}

window.customElements.define('grampsjs-toolbar-menu', GrampsjsToolbarMenu)
