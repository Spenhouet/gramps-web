/*
The saved views of a list: "All" first, then the user's views, each with the
number of matching objects if known. A "+" button saves the active filters
and sort order as a new view and asks only for a name. While they differ
from the selected view, the view is marked with a dot and gets two icon
buttons: one saves the changes into the view, the other discards them. "All"
can't be saved, so it only offers "+". The selected view's menu renames and
deletes it.

The views show as a row of tabs, or with `menu` as a compact "View: name"
button whose menu lists them and offers "+", for pages that have tabs
already.

A view with `readonly`, e.g. one shared by the tree that this user can't
change, can only be selected and reset.

With `reorderable`, the views can be dragged to another position, the tabs
sideways and the items of the menu up and down, on touch screens after a
long press. "All" stays first. The selected view's menu moves it by one
position too, for the keyboard. With `shared`, new views are saved
for all users of the tree, which the save dialog says.

The component only shows the views and asks for names; <grampsjs-filters>
stores the views and applies their filters.
*/

import {LitElement, css, html, nothing} from 'lit'
import {classMap} from 'lit/directives/class-map.js'
import {
  mdiCheck,
  mdiContentSaveOutline,
  mdiDotsVertical,
  mdiMenuDown,
  mdiPlus,
  mdiUndoVariant,
} from '@mdi/js'

import '@material/web/button/text-button'
import '@material/web/button/filled-tonal-button'
import '@material/web/dialog/dialog'
import '@material/web/iconbutton/icon-button'
import '@material/web/divider/divider'
import '@material/web/menu/menu'
import '@material/web/menu/menu-item'
import '@material/web/textfield/outlined-text-field'

import './GrampsjsIcon.js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent} from '../util.js'
import {ALL_VIEW_ID, dropGap, gapToIndex, viewNameTaken} from '../savedViews.js'

const LONG_PRESS_MS = 400
const TOUCH_SLOP_PX = 8
const MOUSE_SLOP_PX = 4

function isIconButton(el) {
  return el.localName === 'md-icon-button'
}

// whether the text of `el` is cut off
export function isTruncated(el) {
  return !!el && el.scrollWidth > el.clientWidth
}

// Shows the full name as a tooltip on hover, only when it is cut off
function titleIfTruncated(e) {
  const button = e.currentTarget
  const name = button.querySelector('.name')
  if (isTruncated(name)) {
    button.title = name.textContent
  } else {
    button.removeAttribute('title')
  }
}

export class GrampsjsSavedViews extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: block;
        }

        :host([menu]) {
          display: contents;
        }

        .row {
          display: flex;
          align-items: flex-end;
          column-gap: 4px;
          border-bottom: 1px solid var(--md-sys-color-outline-variant);
        }

        /* scrolls sideways without a scrollbar when the tabs don't fit,
           with faded edges where more tabs are */
        .tabs {
          display: flex;
          align-items: stretch;
          flex: 0 1 auto;
          min-width: 0;
          max-width: 100%;
          overflow-x: auto;
          overflow-y: hidden;
          scrollbar-width: none;
          user-select: none;
          -webkit-user-select: none;
        }

        .tabs::-webkit-scrollbar {
          display: none;
        }

        .tabs.fade-start {
          mask-image: linear-gradient(to right, transparent, #000 24px);
        }

        .tabs.fade-end {
          mask-image: linear-gradient(to left, transparent, #000 24px);
        }

        .tabs.fade-start.fade-end {
          mask-image: linear-gradient(
            to right,
            transparent,
            #000 24px,
            #000 calc(100% - 24px),
            transparent
          );
        }

        /* clip keeps the 48px touch target of the icon buttons inside the
           tab, which would let the row scroll otherwise */
        .tab {
          position: relative;
          display: inline-flex;
          align-items: center;
          flex: none;
          height: 40px;
          overflow: clip;
          color: var(--md-sys-color-on-surface-variant);
        }

        .dragging {
          opacity: 0.4;
        }

        /* where a dragged view goes */
        .tab.drop-before::before,
        .tab.drop-after::before {
          content: '';
          position: absolute;
          top: 6px;
          bottom: 6px;
          width: 3px;
          border-radius: 2px;
          background-color: var(--md-sys-color-primary);
        }

        .tab.drop-before::before {
          left: 0;
        }

        .tab.drop-after::before {
          right: 0;
        }

        md-menu-item.drop-before,
        md-menu-item.drop-after {
          position: relative;
        }

        md-menu-item.drop-before::after,
        md-menu-item.drop-after::after {
          content: '';
          position: absolute;
          left: 8px;
          right: 8px;
          height: 3px;
          border-radius: 2px;
          z-index: 1;
          background-color: var(--md-sys-color-primary);
        }

        md-menu-item.drop-before::after {
          top: -1px;
        }

        md-menu-item.drop-after::after {
          bottom: -1px;
        }

        /* the selected tab is one unit: name, count and its buttons */
        .tab {
          border-radius: 8px 8px 0 0;
        }

        .tab:hover {
          background-color: color-mix(
            in srgb,
            var(--md-sys-color-on-surface) 6%,
            transparent
          );
        }

        .tab.selected {
          color: var(--md-sys-color-primary);
          background-color: color-mix(
            in srgb,
            var(--md-sys-color-primary) 8%,
            transparent
          );
        }

        .tab.selected::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 3px;
          border-radius: 3px 3px 0 0;
          background-color: var(--md-sys-color-primary);
        }

        .tab button {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 100%;
          padding: 0 12px;
          margin: 0;
          border: none;
          border-radius: 8px 8px 0 0;
          background: none;
          color: inherit;
          font-family: inherit;
          font-size: 14px;
          font-weight: 500;
          line-height: 20px;
          white-space: nowrap;
          cursor: pointer;
        }

        .tab.has-menu button {
          padding-right: 0;
        }

        .tab button:focus-visible {
          outline: 2px solid var(--md-sys-color-primary);
          outline-offset: -2px;
        }

        .name {
          max-width: 200px;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .count {
          min-width: 20px;
          padding: 0 6px;
          box-sizing: border-box;
          border-radius: 10px;
          font-size: 12px;
          line-height: 20px;
          text-align: center;
          background-color: var(--md-sys-color-surface-container-highest);
          color: var(--md-sys-color-on-surface-variant);
        }

        .tab.selected .count {
          background-color: var(--md-sys-color-secondary-container);
          color: var(--md-sys-color-on-secondary-container);
        }

        md-icon-button.action {
          --md-icon-button-icon-size: 18px;
          --md-icon-button-state-layer-height: 28px;
          --md-icon-button-state-layer-width: 28px;
          width: 28px;
          height: 28px;
          margin: 0 2px;
          flex: none;
          color: inherit;
        }

        .tab md-icon-button.action:last-child {
          margin-right: 4px;
        }

        .row > md-icon-button.action {
          align-self: center;
          color: var(--md-sys-color-on-surface-variant);
        }

        :host([menu]) md-icon-button.action {
          align-self: center;
          color: var(--md-sys-color-on-surface-variant);
        }

        /* marks a view whose filters differ from what it saved */
        .dot {
          width: 6px;
          height: 6px;
          flex: none;
          border-radius: 50%;
          background-color: var(--md-sys-color-tertiary, currentColor);
        }

        .tab.modified .name,
        .menu-button.modified .name {
          font-style: italic;
        }

        .menu-button {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 36px;
          max-width: 100%;
          box-sizing: border-box;
          padding: 0 8px 0 14px;
          margin: 0;
          border: 1px solid var(--md-sys-color-outline-variant);
          border-radius: 8px;
          background: none;
          color: var(--md-sys-color-on-surface);
          font-family: inherit;
          font-size: 14px;
          font-weight: 500;
          line-height: 20px;
          white-space: nowrap;
          cursor: pointer;
        }

        .menu-button:hover {
          background-color: color-mix(in srgb, currentColor 8%, transparent);
        }

        .menu-button:focus-visible {
          outline: 2px solid var(--md-sys-color-primary);
          outline-offset: 2px;
        }

        .menu-button .prefix {
          color: var(--md-sys-color-on-surface-variant);
          font-weight: 400;
        }

        .menu-button .name {
          max-width: 160px;
        }

        .menu-anchor {
          position: relative;
          display: inline-flex;
          max-width: 100%;
        }

        md-menu-item .count {
          margin-left: 12px;
        }

        .hint {
          margin: 12px 0 0 0;
          font-size: 13px;
          color: var(--grampsjs-text-secondary-color);
        }

        md-dialog {
          max-width: min(420px, calc(100vw - 32px));
        }

        md-dialog md-outlined-text-field {
          width: 100%;
        }
      `,
    ]
  }

  static get properties() {
    return {
      // the saved views, each `{id, name}`
      views: {type: Array},
      selectedId: {type: String},
      // whether the active filters differ from the selected view
      modified: {type: Boolean},
      // the number of matching objects of each view by id, if known
      counts: {type: Object},
      // shows the views as a menu instead of tabs, see above
      menu: {type: Boolean, reflect: true},
      // whether new views are shared with all users of the tree
      shared: {type: Boolean},
      // names no new view can take, e.g. of the views of another list kept
      // with the same custom filters
      takenNames: {type: Array},
      // whether the views can be moved, see above
      reorderable: {type: Boolean},
      // the id of the view being dragged, and the gap it would go to
      _dragId: {type: String},
      _dropGap: {type: Number},
      _fade: {type: String},
      // the dialog: '', 'save', 'rename' or 'delete'
      _dialog: {type: String},
      _name: {type: String},
    }
  }

  constructor() {
    super()
    this.views = []
    this.selectedId = ALL_VIEW_ID
    this.modified = false
    this.counts = {}
    this.menu = false
    this.shared = false
    this.takenNames = []
    this.reorderable = false
    this._dragId = ''
    this._dropGap = -1
    this._fade = ''
    this._drag = null
    this._dialog = ''
    this._name = ''
    // the menu action to run once the menu has closed
    this._pendingAction = ''
    this._handleDragMove = this._handleDragMove.bind(this)
    this._handleDragEnd = this._handleDragEnd.bind(this)
    this._updateFade = this._updateFade.bind(this)
    // no scrolling while a view is dragged on a touch screen
    this.addEventListener(
      'touchmove',
      e => {
        if (this._drag?.active) {
          e.preventDefault()
        }
      },
      {passive: false}
    )
    // no context menu after a long press
    this.addEventListener('contextmenu', e => {
      if (this._drag?.touch) {
        e.preventDefault()
      }
    })
    this._resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => this._revealSelected())
  }

  disconnectedCallback() {
    this._endDrag()
    this._resizeObserver?.disconnect()
    super.disconnectedCallback()
  }

  // whether the selected view can be renamed, deleted and updated
  get _editable() {
    const view = this._selectedView
    return view !== undefined && !view.readonly
  }

  // the names a new view or a renamed view can't take
  _nameTaken(name, exceptId = '') {
    const key = name.trim().toLocaleLowerCase()
    return (
      viewNameTaken(this.views, name, exceptId) ||
      (this.takenNames ?? []).some(n => n.trim().toLocaleLowerCase() === key)
    )
  }

  get _selectedView() {
    return this.views.find(view => view.id === this.selectedId)
  }

  get _tabs() {
    return [{id: ALL_VIEW_ID, name: this._('All')}, ...this.views]
  }

  render() {
    if (this.menu) {
      return this._renderMenuMode()
    }
    return html`
      <div class="row">
        <div
          class="tabs ${this._fade}"
          role="tablist"
          aria-label="${this._('Views')}"
          @keydown="${this._handleTabKey}"
          @scroll="${this._updateFade}"
          @pointerdown="${this._handlePointerDown}"
        >
          ${this._tabs.map(view => this._renderTab(view))}
        </div>
        ${this._renderNewButton()}
      </div>
      ${this._renderMenu()} ${this._renderDialog()}
    `
  }

  _renderIconButton(id, path, label, onClick) {
    return html`<md-icon-button
      id="${id}"
      class="action"
      title="${label}"
      aria-label="${label}"
      @click="${onClick}"
    >
      <grampsjs-icon
        path="${path}"
        color="currentColor"
        width="18"
        height="18"
      ></grampsjs-icon>
    </md-icon-button>`
  }

  _renderNewButton() {
    return this._renderIconButton(
      'new-view-button',
      mdiPlus,
      this._('New view from the current filters'),
      () => this._openDialog('save')
    )
  }

  // the save and discard buttons of the modified selected view; "All" has
  // none
  _renderChangeButtons() {
    const view = this._selectedView
    if (!this.modified || view === undefined) {
      return nothing
    }
    return html`${view.readonly
      ? nothing
      : this._renderIconButton(
          'save-view-button',
          mdiContentSaveOutline,
          this._('Save changes to %s', view.name),
          this._update
        )}
    ${this._renderIconButton(
      'reset-view-button',
      mdiUndoVariant,
      this._('Discard changes'),
      this._reset
    )}`
  }

  // "View: name" with the menu of the views, and the buttons of a modified
  // view
  _renderMenuMode() {
    const selected = this._tabs.find(view => view.id === this.selectedId)
    const count = this.counts?.[this.selectedId]
    const modified = this.modified && this.selectedId !== ALL_VIEW_ID
    return html`
      <span class="menu-anchor">
        <button
          type="button"
          class="${classMap({'menu-button': true, modified})}"
          id="views-button"
          aria-haspopup="menu"
          aria-label="${this._('View')}: ${selected?.name ?? ''}${modified
            ? ` (${this._('Modified')})`
            : ''}"
          @mouseenter="${titleIfTruncated}"
          @click="${() => this._toggleMenu('views-menu')}"
        >
          <span class="prefix">${this._('View')}:</span>
          <span class="name">${selected?.name ?? ''}</span>
          ${modified ? html`<span class="dot"></span>` : nothing}
          ${typeof count === 'number'
            ? html`<span class="count">${count}</span>`
            : nothing}
          <grampsjs-icon
            path="${mdiMenuDown}"
            width="18"
            height="18"
            color="currentColor"
          ></grampsjs-icon>
        </button>
        <md-menu
          id="views-menu"
          anchor="views-button"
          positioning="fixed"
          @closed="${this._handleMenuClosed}"
          @pointerdown="${this._handlePointerDown}"
        >
          ${this._tabs.map(view => this._renderViewItem(view))}
          <md-divider></md-divider>
          <md-menu-item
            @click="${() => {
              this._pendingAction = 'save'
            }}"
          >
            <grampsjs-icon
              slot="start"
              path="${mdiPlus}"
              color="currentColor"
            ></grampsjs-icon>
            <div slot="headline">${this._('New view')}</div>
          </md-menu-item>
          ${this._editable ? this._renderEditItems() : nothing}
        </md-menu>
      </span>
      ${this._renderChangeButtons()} ${this._renderDialog()}
    `
  }

  _renderViewItem(view) {
    const selected = view.id === this.selectedId
    const count = this.counts?.[view.id]
    return html`
      <md-menu-item
        class="${classMap(this._dragClasses(view))}"
        data-drag="${view.id === ALL_VIEW_ID ? nothing : view.id}"
        ?selected="${selected}"
        @click="${() => this._select(view.id)}"
      >
        <grampsjs-icon
          slot="start"
          path="${selected ? mdiCheck : ''}"
          color="currentColor"
        ></grampsjs-icon>
        <div slot="headline">${view.name}</div>
        ${typeof count === 'number'
          ? html`<span slot="end" class="count">${count}</span>`
          : nothing}
      </md-menu-item>
    `
  }

  // "Move left" and "Move right" for the selected view, or up and down in
  // the menu of the views
  _renderMoveItems() {
    const index = this.views.findIndex(view => view.id === this.selectedId)
    if (!this.reorderable || index === -1 || this.views.length < 2) {
      return nothing
    }
    const [back, forward] = this.menu
      ? [this._('Move up'), this._('Move down')]
      : [this._('Move left'), this._('Move right')]
    return html`
      ${index > 0
        ? html`<md-menu-item
            @click="${() => {
              this._pendingAction = 'move-back'
            }}"
          >
            <div slot="headline">${back}</div>
          </md-menu-item>`
        : nothing}
      ${index < this.views.length - 1
        ? html`<md-menu-item
            @click="${() => {
              this._pendingAction = 'move-forward'
            }}"
          >
            <div slot="headline">${forward}</div>
          </md-menu-item>`
        : nothing}
    `
  }

  _renderEditItems() {
    return html`
      ${this._renderMoveItems()}
      <md-menu-item
        @click="${() => {
          this._pendingAction = 'rename'
        }}"
      >
        <div slot="headline">${this._('_Rename')}</div>
      </md-menu-item>
      <md-menu-item
        @click="${() => {
          this._pendingAction = 'delete'
        }}"
      >
        <div slot="headline">${this._('Delete')}</div>
      </md-menu-item>
    `
  }

  _renderTab(view) {
    const selected = view.id === this.selectedId
    const isView = view.id !== ALL_VIEW_ID
    const hasMenu = selected && isView && !view.readonly
    const modified = selected && isView && this.modified
    const count = this.counts?.[view.id]
    return html`
      <span
        class="${classMap({
          tab: true,
          selected,
          'has-menu': hasMenu,
          modified,
          ...this._dragClasses(view),
        })}"
        data-drag="${isView ? view.id : nothing}"
      >
        <button
          type="button"
          role="tab"
          data-id="${view.id}"
          aria-selected="${selected ? 'true' : 'false'}"
          aria-label="${modified
            ? `${view.name} (${this._('Modified')})`
            : nothing}"
          tabindex="${selected ? '0' : '-1'}"
          @mouseenter="${titleIfTruncated}"
          @click="${() => this._select(view.id)}"
        >
          <span class="name">${view.name}</span>
          ${modified ? html`<span class="dot"></span>` : nothing}
          ${typeof count === 'number'
            ? html`<span class="count">${count}</span>`
            : nothing}
        </button>
        ${selected ? this._renderChangeButtons() : nothing}
        ${hasMenu
          ? html`<md-icon-button
              id="view-menu-button"
              class="action"
              title="${this._('View options')}"
              aria-label="${this._('View options')}"
              aria-haspopup="menu"
              @click="${this._openMenu}"
            >
              <grampsjs-icon
                path="${mdiDotsVertical}"
                color="currentColor"
                width="18"
                height="18"
              ></grampsjs-icon>
            </md-icon-button>`
          : nothing}
      </span>
    `
  }

  _renderMenu() {
    return html`
      <md-menu
        id="view-menu"
        anchor="view-menu-button"
        positioning="fixed"
        @closed="${this._handleMenuClosed}"
      >
        ${this._renderEditItems()}
      </md-menu>
    `
  }

  _renderDialog() {
    const isDelete = this._dialog === 'delete'
    const name = this._name.trim()
    const exceptId = this._dialog === 'rename' ? this.selectedId : ''
    const taken = !isDelete && this._nameTaken(name, exceptId)
    const headline = {
      save: this._('New view'),
      rename: this._('Rename view'),
      delete: this._('Delete view'),
    }[this._dialog]
    return html`
      <md-dialog
        ?open="${this._dialog !== ''}"
        @closed="${this._handleDialogClosed}"
      >
        <div slot="headline">${headline ?? ''}</div>
        <form slot="content" id="view-form" method="dialog">
          ${isDelete
            ? html`<p>
                  ${this._('Delete the view "%s"?', this._selectedView?.name)}
                </p>
                ${this._selectedView?.shared
                  ? html`<p class="hint">
                      ${this._('It is deleted for all users of this tree.')}
                    </p>`
                  : nothing}`
            : html`<md-outlined-text-field
                  id="view-name"
                  label="${this._('Name')}"
                  .value="${this._name}"
                  ?error="${taken}"
                  error-text="${taken
                    ? this._('A view with this name already exists')
                    : ''}"
                  @input="${e => {
                    this._name = e.target.value
                  }}"
                  @keydown="${this._handleNameKey}"
                ></md-outlined-text-field>
                ${this._dialog === 'save'
                  ? html`<p class="hint">
                      ${this.shared
                        ? this._('Visible to all users of this tree.')
                        : this._('Saved in this browser only.')}
                    </p>`
                  : nothing}`}
        </form>
        <div slot="actions">
          <md-text-button form="view-form" value="cancel">
            ${this._('Cancel')}
          </md-text-button>
          <md-filled-tonal-button
            ?disabled="${!isDelete && (name === '' || taken)}"
            @click="${this._confirmDialog}"
          >
            ${isDelete ? this._('Delete') : this._('_Save')}
          </md-filled-tonal-button>
        </div>
      </md-dialog>
    `
  }

  firstUpdated(changed) {
    super.firstUpdated(changed)
    const tabs = this.renderRoot.querySelector('.tabs')
    if (tabs) {
      this._resizeObserver?.observe(tabs)
    }
  }

  // The selected tab scrolls into view, e.g. on a phone, but not the page
  updated(changed) {
    super.updated(changed)
    if (changed.has('selectedId') || changed.has('views')) {
      this._revealSelected()
    }
  }

  // Scrolls the tabs so that the selected one shows, also once the tabs
  // get narrower
  _revealSelected() {
    const tabs = this.renderRoot?.querySelector('.tabs')
    const tab = tabs?.querySelector('.tab.selected')
    if (tabs && tab && !this._drag) {
      const tabRect = tab.getBoundingClientRect()
      const left =
        tabRect.left - tabs.getBoundingClientRect().left + tabs.scrollLeft
      const right = left + tabRect.width
      if (left < tabs.scrollLeft) {
        tabs.scrollLeft = left
      } else if (right > tabs.scrollLeft + tabs.clientWidth) {
        tabs.scrollLeft = right - tabs.clientWidth
      }
    }
    this._updateFade()
  }

  // Fades the edges of the tabs where more tabs are scrolled out of view
  _updateFade() {
    const tabs = this.renderRoot?.querySelector('.tabs')
    if (!tabs) {
      return
    }
    const start = tabs.scrollLeft > 1
    const end = tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1
    const fade = [start ? 'fade-start' : '', end ? 'fade-end' : '']
      .filter(Boolean)
      .join(' ')
    if (fade !== this._fade) {
      this._fade = fade
    }
  }

  // the classes of a view while a view is dragged: faded if it is the
  // dragged one, and with the drop indicator before or after it
  _dragClasses(view) {
    if (!this._dragId || view.id === ALL_VIEW_ID) {
      return {}
    }
    const index = this.views.findIndex(v => v.id === view.id)
    const from = this.views.findIndex(v => v.id === this._dragId)
    const gap = this._dropGap
    // a gap next to the dragged view doesn't move it
    const moves = gap !== from && gap !== from + 1
    return {
      dragging: view.id === this._dragId,
      'drop-before': moves && gap === index,
      'drop-after': moves && gap === this.views.length && index === gap - 1,
    }
  }

  // A view is dragged once the mouse moves with the button down, or after
  // a long press on a touch screen. The action buttons of a tab don't drag.
  _handlePointerDown(e) {
    if (!this.reorderable || e.button !== 0 || this._drag) {
      return
    }
    const path = e.composedPath()
    const at = path.findIndex(el => el.dataset?.drag)
    if (at === -1 || path.slice(0, at).some(isIconButton)) {
      return
    }
    const item = path[at]
    const touch = e.pointerType === 'touch'
    this._drag = {
      id: item.dataset.drag,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch,
      active: false,
      timer: touch ? setTimeout(() => this._startDrag(), LONG_PRESS_MS) : null,
    }
    window.addEventListener('pointermove', this._handleDragMove)
    window.addEventListener('pointerup', this._handleDragEnd)
    window.addEventListener('pointercancel', this._handleDragEnd)
  }

  _startDrag() {
    const drag = this._drag
    if (!drag) {
      return
    }
    drag.active = true
    drag.timer = null
    this._dragId = drag.id
    this._dropGap = this.views.findIndex(view => view.id === drag.id)
    if (drag.touch) {
      navigator.vibrate?.(20)
    }
  }

  _handleDragMove(e) {
    const drag = this._drag
    if (!drag || e.pointerId !== drag.pointerId) {
      return
    }
    if (!drag.active) {
      const distance = Math.hypot(e.clientX - drag.x, e.clientY - drag.y)
      if (drag.touch) {
        // a swipe before the long press scrolls instead
        if (distance > TOUCH_SLOP_PX) {
          this._endDrag()
        }
        return
      }
      if (distance < MOUSE_SLOP_PX) {
        return
      }
      this._startDrag()
    }
    const items = [...this.renderRoot.querySelectorAll('[data-drag]')]
    const rects = items.map(item => {
      const rect = item.getBoundingClientRect()
      return this.menu
        ? {start: rect.top, size: rect.height}
        : {start: rect.left, size: rect.width}
    })
    this._dropGap = dropGap(rects, this.menu ? e.clientY : e.clientX)
  }

  _handleDragEnd(e) {
    const drag = this._drag
    if (!drag || e.pointerId !== drag.pointerId) {
      return
    }
    if (drag.active && e.type === 'pointerup') {
      const from = this.views.findIndex(view => view.id === drag.id)
      const index = gapToIndex(from, this._dropGap)
      if (from !== -1 && index !== from) {
        fireEvent(this, 'saved-views:move', {id: drag.id, index})
      }
      // the click that ends the drag doesn't select the view
      const swallow = event => {
        event.stopPropagation()
        event.preventDefault()
      }
      window.addEventListener('click', swallow, {capture: true, once: true})
      setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    }
    this._endDrag()
  }

  _endDrag() {
    if (this._drag?.timer) {
      clearTimeout(this._drag.timer)
    }
    this._drag = null
    this._dragId = ''
    this._dropGap = -1
    window.removeEventListener('pointermove', this._handleDragMove)
    window.removeEventListener('pointerup', this._handleDragEnd)
    window.removeEventListener('pointercancel', this._handleDragEnd)
  }

  // Moves the selected view by one position
  _moveSelected(step) {
    const index = this.views.findIndex(view => view.id === this.selectedId)
    if (index !== -1) {
      fireEvent(this, 'saved-views:move', {
        id: this.selectedId,
        index: index + step,
      })
    }
  }

  _select(id) {
    if (id !== this.selectedId) {
      fireEvent(this, 'saved-views:select', {id})
    }
  }

  // Arrow keys, Home and End move the focus between the tabs, and Enter or
  // Space selects the focused one
  _handleTabKey(e) {
    const tabs = [...this.renderRoot.querySelectorAll('[role="tab"]')]
    const index = tabs.indexOf(e.composedPath()[0])
    if (index === -1) {
      return
    }
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: tabs.length - 1,
    }[e.key]
    if (next === undefined) {
      return
    }
    e.preventDefault()
    const tab = tabs[(next + tabs.length) % tabs.length]
    tabs.forEach(t => t.setAttribute('tabindex', t === tab ? '0' : '-1'))
    tab.focus()
  }

  _openMenu() {
    this._toggleMenu('view-menu')
  }

  _toggleMenu(id) {
    const menu = this.renderRoot.querySelector(`#${id}`)
    if (menu) {
      menu.open = !menu.open
    }
  }

  // Opens the dialog of the chosen action once the menu has closed
  _handleMenuClosed() {
    const action = this._pendingAction
    this._pendingAction = ''
    if (action === 'move-back' || action === 'move-forward') {
      this._moveSelected(action === 'move-back' ? -1 : 1)
    } else if (action) {
      this._openDialog(action)
    }
  }

  async _openDialog(dialog) {
    this._name = dialog === 'rename' ? this._selectedView?.name ?? '' : ''
    this._dialog = dialog
    if (dialog === 'delete') {
      return
    }
    await this.updateComplete
    const field = this.renderRoot.querySelector('#view-name')
    await field?.updateComplete
    // md-dialog focuses its content once it has opened
    setTimeout(() => field?.focus(), 100)
  }

  _handleNameKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      this._confirmDialog()
    }
  }

  _confirmDialog() {
    const name = this._name.trim()
    const dialog = this._dialog
    if (dialog === 'delete') {
      fireEvent(this, 'saved-views:delete', {id: this.selectedId})
    } else {
      const exceptId = dialog === 'rename' ? this.selectedId : ''
      if (name === '' || this._nameTaken(name, exceptId)) {
        return
      }
      if (dialog === 'save') {
        fireEvent(this, 'saved-views:save-as', {name})
      } else if (dialog === 'rename') {
        fireEvent(this, 'saved-views:rename', {id: this.selectedId, name})
      }
    }
    this.renderRoot.querySelector('md-dialog')?.close()
  }

  _handleDialogClosed() {
    this._dialog = ''
  }

  _reset() {
    fireEvent(this, 'saved-views:reset')
  }

  _update() {
    fireEvent(this, 'saved-views:update', {id: this.selectedId})
  }
}

window.customElements.define('grampsjs-saved-views', GrampsjsSavedViews)
