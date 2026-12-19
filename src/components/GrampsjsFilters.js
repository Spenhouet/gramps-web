/*
The filter bar of a list: a chip for each section of the filters, which
opens the section's editor in a popover, and a menu with the rarely used
sections, the GOQL expression, the condition builder and the saved filters.

With `urlsync`, the filters and the list's `sort` are also kept in the
query string of the page's URL (see filterUrl.js). A URL with filter
parameters wins over the stored filters. Changes of the filters replace
the URL, so that "back" leaves the list instead of undoing them one by
one.
*/

import {LitElement, css, html, nothing} from 'lit'
import {classMap} from 'lit/directives/class-map.js'
import {styleMap} from 'lit/directives/style-map.js'
import {
  mdiAlertCircleOutline,
  mdiClose,
  mdiFilterCogOutline,
  mdiFilterOff,
  mdiMenuDown,
  mdiPlus,
} from '@mdi/js'

import {sharedStyles} from '../SharedStyles.js'
import '@material/web/button/filled-button'
import '@material/web/button/filled-tonal-button'
import '@material/web/button/text-button'
import '@material/web/divider/divider'
import '@material/web/menu/menu'
import '@material/web/menu/menu-item'

import './GrampsjsFilterBuilder.js'
import './GrampsjsFilterCheckboxes.js'
import './GrampsjsFilterMime.js'
import './GrampsjsFilterObject.js'
import './GrampsjsFilterObjectType.js'
import './GrampsjsFilterTags.js'
import './GrampsjsFilterText.js'
import './GrampsjsFilterType.js'
import './GrampsjsFilterYears.js'
import './GrampsjsGoqlInput.js'
import './GrampsjsHelpButton.js'
import './GrampsjsIcon.js'
import {renderIconSvg} from '../icons.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fireEvent, clickKeyHandler} from '../util.js'
import {
  barSections,
  chipLabel,
  findSection,
  indexedRule,
  removePill,
  rulesEqual,
  sectionRules,
  setSectionRules,
  textFilter,
} from '../filterDefinitions.js'
import {
  pillsToTree,
  rulesToTree,
  treeToFilters,
  treeToPills,
} from '../filterBuilder.js'
import {loadSavedFilters} from '../savedFilters.js'
import {
  decodeFilterParams,
  encodeFilterParams,
  replaceFilterParams,
  sameFilters,
} from '../filterUrl.js'
import {loadViewState, saveViewState} from '../viewFilterState.js'

// The section of the GOQL expression, which has its own field applied on
// demand
const GOQL_SECTION = {
  ...textFilter(s => s, {label: 'GOQL', rule: 'MatchesQuery'}),
  more: true,
}

// The left edge of a popover below an anchor at `anchorLeft`, moved left as
// far as needed to keep it inside a container of `containerWidth`
export function popoverLeft(anchorLeft, popoverWidth, containerWidth) {
  return Math.max(0, Math.min(anchorLeft, containerWidth - popoverWidth))
}

// the gap between the items of the filter bar, in px
const BAR_GAP = 8

// The width the bar needs on one line: the widths of its items with `gap`
// between them. Items without width (hidden, empty) take no space.
export function barWidth(widths, gap) {
  const shown = widths.filter(w => w > 0)
  if (shown.length === 0) {
    return 0
  }
  return shown.reduce((sum, w) => sum + w, 0) + gap * (shown.length - 1)
}

// Whether the controls of the bar turn compact: when one line needs more
// than the `available` width. Once compact, they turn wide again only with
// `slack` to spare, so that a scrollbar coming and going with the bar's
// height does not make them flip back and forth.
export function compactBar(needed, available, compact, slack = 16) {
  if (available <= 0) {
    return compact
  }
  return compact ? needed > available - slack : needed > available
}

// How many of the items with `widths` fit in a row of `available` width,
// with `gap` between them, in their order. Items without width always fit.
export function firstRowItems(widths, available, gap) {
  let used = 0
  let count = 0
  for (const width of widths) {
    if (width > 0) {
      const next = used + (used > 0 ? gap : 0) + width
      if (next > available) {
        break
      }
      used = next
    }
    count += 1
  }
  return count
}

// The first element matching `selector` in `root` or the shadow roots
// below it
function deepQuery(root, selector, depth = 5) {
  if (!root || depth < 0) {
    return null
  }
  const found = root.querySelector?.(selector)
  if (found) {
    return found
  }
  for (const el of root.querySelectorAll?.('*') ?? []) {
    const inner = deepQuery(el.shadowRoot, selector, depth - 1)
    if (inner) {
      return inner
    }
  }
  return null
}

// Whether a key event with the composed `path` comes from a dialog inside
// `container`, e.g. an object picker opened by a filter editor
export function keyFromNestedDialog(path, container) {
  const end = path.indexOf(container)
  const inside = end === -1 ? path : path.slice(0, end)
  return inside.some(
    node =>
      node?.localName === 'dialog' ||
      node?.localName === 'md-dialog' ||
      node?.getAttribute?.('role') === 'dialog'
  )
}

// the controls an open popover focuses first
const FOCUSABLE =
  'md-outlined-text-field, grampsjs-goql-input, md-checkbox, md-radio, md-outlined-select, md-filled-select'

export class GrampsjsFilters extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: block;
          position: relative;
        }

        /* Filters on the left, controls on the right of the first
           row. When one line does not fit, the controls turn compact
           (host attribute "compact"). If that is not enough, the filters
           that do not fit next to the controls move to the next rows
           (CSS order 2, set by _layoutBar), across the full width. */
        .filtermenu {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }

        .filters {
          display: contents;
        }

        .controls {
          display: flex;
          align-items: center;
          flex: none;
          gap: 4px;
          margin-left: auto;
          order: 1;
        }

        /* ends the first row after the controls */
        .row-break {
          order: 1;
          flex-basis: 100%;
          height: 0;
          margin-top: -8px;
        }

        .controls[hidden],
        .row-break[hidden] {
          display: none;
        }

        .bar > *,
        ::slotted(*) {
          flex-shrink: 0;
        }

        .bar {
          display: contents;
        }

        .chip {
          display: inline-flex;
          align-items: stretch;
          height: 36px;
          max-width: 100%;
          box-sizing: border-box;
          border: 1px solid var(--md-sys-color-outline-variant);
          border-radius: 18px;
          color: var(--md-sys-color-on-surface-variant);
          background-color: transparent;
          overflow: hidden;
        }

        .chip.active {
          border-color: transparent;
          background-color: var(--md-sys-color-secondary-container);
          color: var(--md-sys-color-on-secondary-container);
        }

        .chip.more {
          border-style: dashed;
          border-color: var(--md-sys-color-outline);
        }

        .chip button {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          min-width: 0;
          margin: 0;
          border: none;
          background: none;
          color: inherit;
          font-family: inherit;
          font-size: 14px;
          font-weight: 500;
          line-height: 20px;
          cursor: pointer;
        }

        .chip button:hover {
          background-color: color-mix(in srgb, currentColor 8%, transparent);
        }

        .chip button:focus-visible {
          outline: 2px solid var(--md-sys-color-primary);
          outline-offset: -2px;
          border-radius: 18px;
        }

        .chip .open {
          padding: 0 8px 0 16px;
        }

        .chip.more .open {
          padding: 0 16px 0 10px;
        }

        .chip.active .open {
          padding-right: 4px;
        }

        .chip .clear {
          padding: 0 10px 0 4px;
        }

        .chip .label {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          max-width: 260px;
        }

        .chip .mono {
          font-family: var(--grampsjs-mono-font-family);
          font-weight: 400;
        }

        #clear-all {
          --md-text-button-label-text-size: 14px;
        }

        .popover {
          position: absolute;
          z-index: 20;
          box-sizing: border-box;
          width: max-content;
          min-width: 260px;
          max-width: min(420px, 100%);
          padding: 12px 16px 8px 16px;
          border-radius: 12px;
          background-color: var(--md-sys-color-surface-container);
          color: var(--md-sys-color-on-surface);
          box-shadow: 0 2px 6px 2px rgba(0, 0, 0, 0.15),
            0 1px 2px rgba(0, 0, 0, 0.3);
        }

        .popover:focus {
          outline: none;
        }

        .popover-title {
          font-size: 14px;
          font-weight: 500;
          margin-bottom: 8px;
          color: var(--md-sys-color-on-surface-variant);
        }

        .popover-content grampsjs-filter-years {
          flex-wrap: nowrap;
        }

        .popover-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 8px;
        }

        #input-goql-container {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        #input-goql {
          flex: 1;
          min-width: 200px;
        }

        md-menu-item grampsjs-icon {
          flex: none;
        }

        .menu-heading {
          padding: 8px 16px 4px 16px;
          font-size: 12px;
          font-weight: 500;
          color: var(--md-sys-color-on-surface-variant);
        }
      `,
    ]
  }

  static get properties() {
    return {
      // sections of the filter bar, see filterDefinitions.js
      definitions: {type: Array},
      // endpoint name of the list's object type, e.g. 'people'; enables the
      // condition builder
      namespace: {type: String},
      // hides the GOQL section, e.g. for a list that is only filtered
      // locally and has no server query the expression could go to
      nogoql: {type: Boolean},
      // names the list, e.g. 'people', to keep its filters on this device
      // across views and reloads; see viewFilterState.js
      storageKey: {type: String, attribute: 'storagekey', noAccessor: true},
      // set by the view while its last request failed
      errorGoql: {type: Boolean},
      // hides the error while the expression is edited
      _goqlErrorHidden: {type: Boolean},
      _pills: {type: Array},
      // the filter of the condition builder while the facets can't show it
      _tree: {type: Object},
      // the id of the section whose popover is open, or ''
      _openId: {type: String},
      _popoverStyle: {type: Object},
      _savedFilters: {type: Array},
      // keeps the filters in the URL, see above
      urlSync: {type: Boolean, attribute: 'urlsync'},
      // the sort order of the list, kept in the URL with `urlsync`; the
      // list gets the sort order of a URL with the restored filters
      sort: {type: String},
      // the sort order the URL leaves out
      defaultSort: {type: String, attribute: 'defaultsort'},
    }
  }

  constructor() {
    super()
    this.definitions = []
    this.namespace = ''
    this.nogoql = false
    this.errorGoql = false
    this._goqlErrorHidden = false
    this._pills = []
    this._tree = null
    this._storageKey = ''
    // whether restored filters still have to be reported
    this._restorePending = false
    this._openId = ''
    // the chip the open popover belongs to, which gets the focus back
    this._anchor = null
    this._popoverStyle = {}
    this._savedFilters = []
    this.urlSync = false
    this.sort = ''
    this.defaultSort = ''
    // the path of the page whose URL holds the filters, set with `urlsync`
    this._urlPage = ''
    // the sort order of the URL, reported with the restored filters
    this._restoreSort = ''
    // the section to open once the menu has closed
    this._pendingId = ''
    this._handleOutsidePointer = this._handleOutsidePointer.bind(this)
    this._handlePopState = this._handlePopState.bind(this)
  }

  connectedCallback() {
    super.connectedCallback()
    document.addEventListener('pointerdown', this._handleOutsidePointer)
    window.addEventListener('popstate', this._handlePopState)
  }

  disconnectedCallback() {
    this._barObserver?.disconnect()
    document.removeEventListener('pointerdown', this._handleOutsidePointer)
    window.removeEventListener('popstate', this._handlePopState)
    super.disconnectedCallback()
  }

  get storageKey() {
    return this._storageKey
  }

  // Restores the stored filters right away, so that the view's first
  // request already applies them
  set storageKey(value) {
    const old = this._storageKey
    if (value === old) {
      return
    }
    this._storageKey = value ?? ''
    if (this._storageKey) {
      const {pills = [], tree = null} = loadViewState(this._storageKey)
      this._pills = pills
      this._tree = tree
      // the static attribute is there before the bindings are set
      if (this.urlSync || this.hasAttribute('urlsync')) {
        this._restoreFromUrl()
      }
      this._restorePending =
        this._pills.length > 0 ||
        this._tree !== null ||
        this._restoreSort !== ''
    }
    this.requestUpdate('storageKey', old)
  }

  // Reports restored filters, e.g. for the rules of local sections, which
  // only the parent applies. Keeps the open popover at its chip, which
  // moves when chips come and go.
  updated(changed) {
    super.updated(changed)
    this._observeBar()
    if (this._openId && this._anchor) {
      this._anchorToChip()
      this._placePopover()
    }
    if (this._restorePending) {
      this._restorePending = false
      const sort = this._restoreSort
      this._restoreSort = ''
      fireEvent(this, 'filters:changed', {
        filters: this.filters,
        localFilters: this.localFilters,
        restored: true,
        ...(sort ? {sort} : {}),
      })
    }
  }

  // Watches the size of the bar and of everything in it, to make the
  // controls compact when one line does not fit. Runs after each
  // render and slot change, as items come and go.
  _observeBar() {
    if (typeof ResizeObserver === 'undefined') {
      return
    }
    const menu = this.renderRoot?.querySelector('.filtermenu')
    if (!menu) {
      return
    }
    if (!this._barObserver) {
      this._barObserver = new ResizeObserver(() => this._layoutBar())
    }
    this._barObserver.disconnect()
    const {filters, controls} = this._barItems()
    for (const el of [menu, ...filters, ...controls]) {
      this._barObserver.observe(el)
    }
    this._layoutBar()
  }

  _barItems() {
    const root = this.renderRoot
    const assigned = name =>
      root.querySelector(`slot[name="${name}"]`)?.assignedElements() ?? []
    return {
      filters: [
        ...assigned('leading'),
        ...root.querySelectorAll('.bar > :not(md-menu)'),
        ...assigned('count'),
      ],
      controls: assigned('trailing'),
    }
  }

  // Turns the controls compact when the bar does not fit on one line,
  // and if that is not enough, moves the filters that do not fit next to
  // the controls to the rows below. It decides from the widths the items
  // have on one line (the controls report their wide width also while
  // compact), which do not depend on the layout, so it settles at once
  // and before the browser paints (resize observers run before painting).
  _layoutBar() {
    const menu = this.renderRoot?.querySelector('.filtermenu')
    if (!menu) {
      return
    }
    const {filters, controls} = this._barItems()
    const controlsEl = menu.querySelector('.controls')
    controlsEl.hidden = controls.length === 0
    const natural = el => el.naturalWidth ?? el.getBoundingClientRect().width
    const available = menu.clientWidth
    const widths = filters.map(natural)
    const needed = barWidth([...widths, ...controls.map(natural)], BAR_GAP)
    const compact =
      controls.some(el => 'compact' in el) &&
      compactBar(needed, available, this.hasAttribute('compact'))
    this.toggleAttribute('compact', compact)
    for (const el of controls) {
      if ('compact' in el) {
        el.compact = compact
      }
    }
    const controlsWidth = controls.length
      ? controlsEl.getBoundingClientRect().width + BAR_GAP
      : 0
    const first = firstRowItems(widths, available - controlsWidth, BAR_GAP)
    filters.forEach((el, index) => {
      el.style.order = index < first ? '' : '2'
    })
    menu.querySelector('.row-break').hidden = first >= filters.length
  }

  // The URL gets the restored filters, or the sort order once it changes
  firstUpdated(changed) {
    super.firstUpdated(changed)
    this._writeUrl()
  }

  // the view's sections and the GOQL section
  get _sections() {
    return [...this.definitions, GOQL_SECTION]
  }

  // the sections whose rules go to the server
  get _serverSections() {
    return this._sections.filter(section => !section.local)
  }

  // the sections the bar offers: while the condition builder holds the
  // filter, only the local ones
  get _barSections() {
    const sections = this.nogoql ? this.definitions : this._sections
    return this._tree === null
      ? sections
      : sections.filter(section => section.local)
  }

  _isLocal(pill) {
    return findSection(this.definitions, pill.sectionId)?.local === true
  }

  // the active rules for the server
  get filters() {
    if (this._tree !== null) {
      return treeToFilters(this._tree)
    }
    return this._pills.filter(pill => !this._isLocal(pill)).map(p => p.rule)
  }

  // the active rules of the local sections
  get localFilters() {
    return this._pills.filter(pill => this._isLocal(pill)).map(p => p.rule)
  }

  get _hasChips() {
    return this._pills.length > 0 || this._tree !== null
  }

  render() {
    const {chips, more} = barSections(this._barSections, this._pills)
    return html`
      <div class="filtermenu">
        <div class="filters">
          <slot name="leading" @slotchange="${this._observeBar}"></slot>
          <div class="bar" role="group" aria-label="${this._('Filter')}">
            ${chips.map(section => this._renderChip(section))}
            ${this._tree === null ? nothing : this._renderTreeChip()}
            ${this._renderMoreChip(more)}
            ${this._hasChips
              ? html`<md-text-button
                  id="clear-all"
                  @click="${this._handleFilterOff}"
                >
                  <grampsjs-icon
                    slot="icon"
                    path="${mdiFilterOff}"
                    color="currentColor"
                  ></grampsjs-icon>
                  ${this._('Clear all filters')}
                </md-text-button>`
              : nothing}
          </div>
          <slot name="count" @slotchange="${this._observeBar}"></slot>
        </div>
        <div class="controls">
          <slot name="trailing" @slotchange="${this._observeBar}"></slot>
        </div>
        <div class="row-break" hidden></div>
      </div>
      ${this._openId ? this._renderPopover() : nothing}
      ${this.namespace
        ? html`<grampsjs-filter-builder
            .appState="${this.appState}"
            namespace="${this.namespace}"
            @filter-builder:apply="${this._handleBuilderApply}"
          ></grampsjs-filter-builder>`
        : nothing}
    `
  }

  _renderChip(section) {
    const rules = sectionRules(this._pills, section.id)
    const active = rules.length > 0
    const label = chipLabel(s => this._(s), section, rules)
    const isOpen = this._openId === section.id
    return html`
      <span class="${classMap({chip: true, active})}">
        <button
          class="open"
          type="button"
          data-section="${section.id}"
          aria-haspopup="dialog"
          aria-expanded="${isOpen ? 'true' : 'false'}"
          title="${active ? label : ''}"
          @click="${e => this._toggleSection(section.id, e.currentTarget)}"
        >
          <span class="label"
            >${active && section === GOQL_SECTION
              ? html`${section.label}: <span class="mono">${this._goql}</span>`
              : label}</span
          >
          ${active
            ? nothing
            : html`<grampsjs-icon
                path="${mdiMenuDown}"
                width="18"
                height="18"
                color="currentColor"
              ></grampsjs-icon>`}
        </button>
        ${active
          ? html`<button
              class="clear"
              type="button"
              aria-label="${this._('Clear')}: ${section.label}"
              @click="${() => this._clearSection(section.id)}"
            >
              <grampsjs-icon
                path="${mdiClose}"
                width="18"
                height="18"
                color="currentColor"
              ></grampsjs-icon>
            </button>`
          : nothing}
      </span>
    `
  }

  _renderTreeChip() {
    return html`
      <span class="chip active">
        <button
          class="open"
          type="button"
          aria-haspopup="dialog"
          @click="${this._openBuilder}"
        >
          <grampsjs-icon
            path="${mdiFilterCogOutline}"
            width="18"
            height="18"
            color="currentColor"
          ></grampsjs-icon>
          <span class="label">${this._('Advanced filter')}</span>
        </button>
        <button
          class="clear"
          type="button"
          aria-label="${this._('Clear')}: ${this._('Advanced filter')}"
          @click="${this._clearTree}"
        >
          <grampsjs-icon
            path="${mdiClose}"
            width="18"
            height="18"
            color="currentColor"
          ></grampsjs-icon>
        </button>
      </span>
    `
  }

  _renderMoreChip(more) {
    const hasBuilder = this.namespace && this._tree === null
    if (more.length === 0 && !hasBuilder) {
      return nothing
    }
    return html`
      <span class="chip more">
        <button
          class="open"
          id="more-button"
          type="button"
          aria-haspopup="menu"
          @click="${this._openMoreMenu}"
        >
          <grampsjs-icon
            path="${mdiPlus}"
            width="18"
            height="18"
            color="currentColor"
          ></grampsjs-icon>
          <span class="label">${this._('Filter')}</span>
        </button>
      </span>
      <md-menu
        id="more-menu"
        anchor="more-button"
        positioning="fixed"
        @closed="${this._handleMoreMenuClosed}"
      >
        ${more.map(
          section => html`
            <md-menu-item
              @click="${() => {
                this._pendingId = section.id
              }}"
            >
              <div slot="headline">${section.label}</div>
            </md-menu-item>
          `
        )}
        ${hasBuilder
          ? html`
              ${more.length > 0 ? html`<md-divider></md-divider>` : nothing}
              <md-menu-item @click="${this._openBuilder}">
                <grampsjs-icon
                  slot="start"
                  path="${mdiFilterCogOutline}"
                  color="currentColor"
                ></grampsjs-icon>
                <div slot="headline">${this._('Advanced filter')}</div>
              </md-menu-item>
              ${this._savedFilters.length > 0
                ? html`<md-divider></md-divider>
                    <div class="menu-heading">${this._('Saved filters')}</div>
                    ${this._savedFilters.map(
                      filter => html`
                        <md-menu-item
                          @click="${() => this._applySavedFilter(filter)}"
                        >
                          <div slot="headline">${filter.name}</div>
                        </md-menu-item>
                      `
                    )}`
                : nothing}
            `
          : nothing}
      </md-menu>
    `
  }

  _renderPopover() {
    const section = findSection(this._sections, this._openId)
    if (!section) {
      return nothing
    }
    const rules = sectionRules(this._pills, section.id)
    const isGoql = section === GOQL_SECTION
    return html`
      <div
        class="popover"
        role="dialog"
        aria-label="${section.label}"
        tabindex="-1"
        style="${styleMap(this._popoverStyle)}"
        @keydown="${this._handlePopoverKey}"
        @filter-section:change="${this._handleSectionChange}"
      >
        <div class="popover-title">${section.label}</div>
        <div class="popover-content">
          ${isGoql
            ? this._renderGoql()
            : this._renderSectionContent(section, rules)}
        </div>
        <div class="popover-actions">
          <md-text-button
            ?disabled="${rules.length === 0}"
            @click="${() => this._clearSection(section.id)}"
          >
            ${this._('Clear')}
          </md-text-button>
          <md-filled-tonal-button @click="${() => this._closePopover(true)}">
            ${this._('Done')}
          </md-filled-tonal-button>
        </div>
      </div>
    `
  }

  _renderSectionContent(section, rules) {
    switch (section.editor) {
      case 'years':
        return html`<grampsjs-filter-years
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-years>`
      case 'text':
        return html`<grampsjs-filter-text
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-text>`
      case 'type':
        return html`<grampsjs-filter-type
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-type>`
      case 'tags':
        return html`<grampsjs-filter-tags
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-tags>`
      case 'mime':
        return html`<grampsjs-filter-mime
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-mime>`
      case 'objectType':
        return html`<grampsjs-filter-object-type
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-object-type>`
      case 'object':
        return html`<grampsjs-filter-object
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-object>`
      case 'checkboxes':
        return html`<grampsjs-filter-checkboxes
          .appState="${this.appState}"
          .section="${section}"
          .rules="${rules}"
        ></grampsjs-filter-checkboxes>`
      default:
        return nothing
    }
  }

  _renderGoql() {
    return html`
      <div id="input-goql-container">
        <grampsjs-goql-input
          id="input-goql"
          label="${GOQL_SECTION.label}"
          @keydown="${this._handleGoqlKey}"
          @input="${this._hideGoqlError}"
          .value="${this._goql}"
          ?error="${this._hasGoqlError}"
        >
          ${this._hasGoqlError
            ? renderIconSvg(mdiAlertCircleOutline, null, 0, 'trailing-icon')
            : ''}
        </grampsjs-goql-input>
        <md-filled-button
          @click="${this._applyGoql}"
          @keydown="${clickKeyHandler}"
          >${this._('Apply')}</md-filled-button
        >
        <grampsjs-help-button
          path="user-guide/goql/"
          .appState="${this.appState}"
        ></grampsjs-help-button>
      </div>
    `
  }

  // Opens the section's popover below `anchor`, or closes it if it is open
  _toggleSection(id, anchor) {
    if (this._openId === id) {
      this._closePopover(true)
      return
    }
    this._openSection(id, anchor)
  }

  async _openSection(id, anchor) {
    if (this._openId) {
      this._closePopover(true, {focus: false})
    }
    this._openId = id
    this._anchor = anchor
    // measured while hidden, then placed
    this._popoverStyle = {visibility: 'hidden', left: '0px', top: '0px'}
    await this.updateComplete
    this._placePopover()
    await this.updateComplete
    // the editors render their controls after the popover
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })
    const popover = this.renderRoot.querySelector('.popover')
    const target = deepQuery(popover, FOCUSABLE)
    ;(target ?? popover)?.focus()
  }

  // A section opened from the menu gets a chip once it has rules
  _anchorToChip() {
    const chip = this.renderRoot.querySelector(
      `button.open[data-section="${CSS.escape(this._openId)}"]`
    )
    if (chip) {
      this._anchor = chip
    }
  }

  _placePopover() {
    const popover = this.renderRoot.querySelector('.popover')
    if (!popover || !this._anchor) {
      return
    }
    const host = this.getBoundingClientRect()
    const anchor = this._anchor.getBoundingClientRect()
    const left = popoverLeft(
      anchor.left - host.left,
      popover.offsetWidth,
      host.width
    )
    const style = {
      left: `${left}px`,
      top: `${anchor.bottom - host.top + 4}px`,
    }
    if (!rulesEqual(style, this._popoverStyle)) {
      this._popoverStyle = style
    }
  }

  // Closes the popover. With `apply`, input the editor has not applied
  // yet, e.g. while it waits for the typing to end, applies first.
  _closePopover(apply = true, {focus = true} = {}) {
    if (!this._openId) {
      return
    }
    if (apply) {
      this._flushEditor()
    }
    const anchor = this._anchor
    this._openId = ''
    this._anchor = null
    if (focus && anchor?.isConnected) {
      anchor.focus()
    } else if (focus) {
      this.renderRoot.querySelector('#more-button')?.focus()
    }
  }

  _flushEditor() {
    const content = this.renderRoot?.querySelector('.popover-content')
    if (!content) {
      return
    }
    if (this._openId === GOQL_SECTION.id) {
      const value = this.renderRoot.querySelector('#input-goql')?.value ?? ''
      if (value.trim() !== this._goql) {
        this._applyGoql()
      }
      return
    }
    // the text and years editors apply their input after a delay
    content.firstElementChild?._applyInput?.()
  }

  // Escape closes the popover, and so does Enter in a text field. Keys
  // pressed in a dialog the editor opened, e.g. an object picker, are the
  // dialog's own.
  _handlePopoverKey(e) {
    const path = e.composedPath()
    if (keyFromNestedDialog(path, e.currentTarget)) {
      return
    }
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.stopPropagation()
      this._closePopover(true)
    } else if (
      e.key === 'Enter' &&
      this._openId !== GOQL_SECTION.id &&
      path[0]?.tagName === 'INPUT'
    ) {
      // the focus goes back to the chip, which Enter would click and so
      // open the popover again
      e.preventDefault()
      this._closePopover(true)
    }
  }

  // A click outside the popover and its chip closes the popover
  _handleOutsidePointer(e) {
    if (!this._openId) {
      return
    }
    const path = e.composedPath()
    const popover = this.renderRoot?.querySelector('.popover')
    if (path.includes(popover) || path.includes(this._anchor)) {
      return
    }
    this._closePopover(true, {focus: false})
  }

  _openMoreMenu() {
    this._savedFilters = this.namespace ? loadSavedFilters(this.namespace) : []
    this._closePopover(true, {focus: false})
    const menu = this.renderRoot.querySelector('#more-menu')
    if (menu) {
      menu.open = !menu.open
    }
  }

  // Opens the section chosen in the menu once the menu has given the focus
  // back to its button
  _handleMoreMenuClosed() {
    const id = this._pendingId
    this._pendingId = ''
    if (id) {
      this._openSection(id, this.renderRoot.querySelector('#more-button'))
    }
  }

  _applySavedFilter(filter) {
    const tree = rulesToTree(filter.rules)
    if (tree !== null) {
      this._handleBuilderApply({detail: {tree}})
    }
  }

  _handleSectionChange(e) {
    e.stopPropagation()
    const id = this._openId
    if (!id || rulesEqual(e.detail.rules, sectionRules(this._pills, id))) {
      return
    }
    this._setPills(setSectionRules(this._pills, id, e.detail.rules))
  }

  _clearSection(id) {
    if (id === GOQL_SECTION.id) {
      this._clearGoqlForm()
      this._hideGoqlError()
    }
    if (sectionRules(this._pills, id).length > 0) {
      this._setPills(setSectionRules(this._pills, id, []))
    }
    if (this._openId !== id) {
      // the chip's clear button is gone, so the focus goes to its chip
      this.updateComplete.then(() => {
        this.renderRoot
          ?.querySelector(`button.open[data-section="${CSS.escape(id)}"]`)
          ?.focus()
      })
    }
  }

  _removePill(i) {
    this._setPills(removePill(this._pills, i))
  }

  _setPills(pills) {
    this._pills = pills
    this._fireFiltersChanged()
  }

  _openBuilder() {
    this._closePopover(true, {focus: false})
    const serverPills = this._pills.filter(pill => !this._isLocal(pill))
    this.renderRoot
      .querySelector('grampsjs-filter-builder')
      ?.open(this._tree ?? pillsToTree(serverPills))
  }

  // Shows the builder's filter in the facets when they can show it. The
  // builder only edits the server rules, so the local pills stay.
  _handleBuilderApply(e) {
    const {tree} = e.detail
    const pills = treeToPills(tree, this._serverSections)
    const localPills = this._pills.filter(pill => this._isLocal(pill))
    this._pills = [...(pills ?? []), ...localPills]
    this._tree = pills === null ? tree : null
    this._fireFiltersChanged()
  }

  _clearTree() {
    this._tree = null
    this._fireFiltersChanged()
  }

  // the applied GOQL expression
  get _goql() {
    return sectionRules(this._pills, GOQL_SECTION.id)[0]?.values?.[0] ?? ''
  }

  _handleGoqlKey(event) {
    if (event.code === 'Enter') {
      this._applyGoql()
    }
  }

  _clearGoqlForm() {
    const input = this.renderRoot?.querySelector('#input-goql')
    if (input) {
      input.value = ''
    }
  }

  _applyGoql() {
    this._goqlErrorHidden = false
    const input = this.renderRoot.querySelector('#input-goql')
    if (input !== null) {
      const value = input.value.trim()
      const rules = value ? [indexedRule(GOQL_SECTION, value)] : []
      this._setPills(setSectionRules(this._pills, GOQL_SECTION.id, rules))
    }
  }

  // Views report any failed request as a GOQL error, which only concerns
  // the GOQL field while an expression is applied
  get _hasGoqlError() {
    return this.errorGoql && !this._goqlErrorHidden && this._goql !== ''
  }

  _hideGoqlError() {
    this._goqlErrorHidden = true
  }

  // Every failed request shows the error again. The URL gets a new sort
  // order.
  willUpdate(changed) {
    super.willUpdate(changed)
    if (changed.has('errorGoql') && this.errorGoql) {
      this._goqlErrorHidden = false
    }
    if (changed.has('sort') && this.hasUpdated) {
      this._writeUrl()
    }
  }

  _handleFilterOff() {
    this._closePopover(false, {focus: false})
    this._pills = []
    this._tree = null
    this._clearGoqlForm()
    this._hideGoqlError()
    this._fireFiltersChanged()
  }

  _fireFiltersChanged({sort = ''} = {}) {
    this._writeUrl()
    if (this._storageKey) {
      saveViewState(this._storageKey, {pills: this._pills, tree: this._tree})
    }
    fireEvent(this, 'filters:changed', {
      filters: this.filters,
      localFilters: this.localFilters,
      ...(sort ? {sort} : {}),
    })
  }

  // The filters of the URL, with the pills of known sections only
  _urlFilters() {
    const url = decodeFilterParams(window.location.search)
    return {
      ...url,
      pills: url.pills.filter(pill =>
        findSection(this._sections, pill.sectionId)
      ),
    }
  }

  // Takes the filters of the URL of the page, if it has any
  _restoreFromUrl() {
    this._urlPage = window.location.pathname
    const url = this._urlFilters()
    if (!url.present) {
      return
    }
    this._pills = url.pills
    this._tree = url.tree
    this._restoreSort = url.sort
    saveViewState(this._storageKey, {pills: this._pills, tree: this._tree})
  }

  // Back and forward to another entry of the list apply its filters. An
  // entry without filter parameters has none.
  _handlePopState() {
    if (!this._urlPage || window.location.pathname !== this._urlPage) {
      return
    }
    const url = this._urlFilters()
    const sort = url.sort || this.defaultSort
    if (
      sameFilters(url, {pills: this._pills, tree: this._tree}) &&
      (!sort || sort === this.sort)
    ) {
      return
    }
    this._closePopover(false, {focus: false})
    this._pills = url.pills
    this._tree = url.tree
    this._clearGoqlForm()
    this._hideGoqlError()
    this._fireFiltersChanged({sort})
  }

  // Puts the filters into the URL of the page, while it is shown
  _writeUrl() {
    if (!this._urlPage || window.location.pathname !== this._urlPage) {
      return
    }
    const params = encodeFilterParams(
      {pills: this._pills, tree: this._tree, sort: this.sort},
      {defaultSort: this.defaultSort}
    )
    const {pathname, search, hash} = window.location
    const newSearch = replaceFilterParams(search, params)
    if (newSearch === search) {
      return
    }
    const url = `${pathname}${newSearch}${hash}`
    window.history.replaceState(window.history.state, '', url)
  }

  // Puts the filters into the URL again, e.g. once the list is shown again
  // after a link to it, which has no filter parameters
  syncUrl() {
    this._writeUrl()
  }
}

window.customElements.define('grampsjs-filters', GrampsjsFilters)
