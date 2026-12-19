/*
Round avatars with the initials of people, such as the assignee of a task,
with the full name as tooltip
*/

import {html, css, LitElement, nothing} from 'lit'
import {styleMap} from 'lit/directives/style-map.js'

import './GrampsjsTooltip.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {avatarColor, initial} from '../taskAssignee.js'

class GrampsjsAssigneeAvatars extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return css`
      :host {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        vertical-align: middle;
      }

      .avatar {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--grampsjs-avatar-size, 24px);
        height: var(--grampsjs-avatar-size, 24px);
        border-radius: 50%;
        color: #fff;
        font-family: var(--grampsjs-body-font-family);
        font-size: calc(var(--grampsjs-avatar-size, 24px) * 0.5);
        font-weight: 500;
        line-height: 1;
        user-select: none;
      }
    `
  }

  static get properties() {
    return {
      // the people as [{name, label}]: the user name picks the colour, the
      // label is shown
      people: {type: Array},
      // leaves out the tooltips, e.g. in a button with its own
      noTooltip: {type: Boolean, attribute: 'no-tooltip'},
    }
  }

  constructor() {
    super()
    this.people = []
    this.noTooltip = false
  }

  render() {
    return this.people.map(
      ({name, label}, i) => html`<span
          id="avatar-${i}"
          class="avatar"
          role="img"
          aria-label="${this.noTooltip
            ? nothing
            : `${this._('Assignee')}: ${label}`}"
          aria-hidden="${this.noTooltip ? 'true' : nothing}"
          style="${styleMap({backgroundColor: avatarColor(name)})}"
          >${initial(label)}</span
        >${this.noTooltip
          ? nothing
          : html`<grampsjs-tooltip
              for="avatar-${i}"
              .appState="${this.appState}"
              >${label}</grampsjs-tooltip
            >`}`
    )
  }
}

window.customElements.define(
  'grampsjs-assignee-avatars',
  GrampsjsAssigneeAvatars
)
