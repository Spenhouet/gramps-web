/*
The editor of an object section: one object of the section's `objectTypes`,
chosen in the object picker
*/

import {LitElement, css, html, nothing} from 'lit'
import {mdiLinkVariant} from '@mdi/js'
import '@material/web/button/outlined-button'

import './GrampsjsIcon.js'
import './GrampsjsObjectPickerDialog.js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent, getNameFromProfile, objectIconPath} from '../util.js'

// The label of an object from the object picker: its name and Gramps ID
export function pickedObjectLabel(picked) {
  const object = picked?.object ?? {}
  const name = getNameFromProfile(object.profile ?? {}, picked?.object_type)
  const id = object.gramps_id ?? ''
  return [name, id && `(${id})`].filter(Boolean).join(' ')
}

export class GrampsjsFilterObject extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 12px;
        }

        .object {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 15px;
        }
      `,
    ]
  }

  static get properties() {
    return {
      section: {type: Object},
      rules: {type: Array},
    }
  }

  constructor() {
    super()
    this.section = {}
    this.rules = []
  }

  render() {
    const [objectType, , label] = this.rules[0]?.values ?? []
    return html`
      ${objectType
        ? html`<div class="object">
            <grampsjs-icon
              path="${objectIconPath[objectType]}"
              color="var(--md-sys-color-on-surface-variant)"
            ></grampsjs-icon>
            <span>${label}</span>
          </div>`
        : nothing}
      <md-outlined-button @click="${this._openPicker}">
        <grampsjs-icon
          slot="icon"
          path="${mdiLinkVariant}"
          color="currentColor"
        ></grampsjs-icon>
        ${this._('Select')}
      </md-outlined-button>
      <grampsjs-object-picker-dialog
        objectType="${(this.section.objectTypes ?? []).join(',')}"
        .appState="${this.appState}"
        @select-object:selected="${this._handleSelected}"
      ></grampsjs-object-picker-dialog>
    `
  }

  _openPicker() {
    this.renderRoot.querySelector('grampsjs-object-picker-dialog')?.open()
  }

  _handleSelected(e) {
    e.stopPropagation()
    const picked = e.detail
    const handle = picked.handle ?? picked.object?.handle
    if (!handle) {
      return
    }
    const rule = {
      name: this.section.rule,
      values: [picked.object_type, handle, pickedObjectLabel(picked)],
    }
    fireEvent(this, 'filter-section:change', {rules: [rule]})
  }
}

window.customElements.define('grampsjs-filter-object', GrampsjsFilterObject)
