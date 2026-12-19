/*
The filter bar of a list: a chip for each section of the filters, which
opens the section's editor in a popover, and a menu with the rarely used
sections, the GOQL expression, the condition builder and the saved filters.
With `savedviews`, the saved filters of the list show as views instead:
tabs above the bar, or with `viewsmenu`, e.g. on a page that has tabs
already, a "View" menu at the start of the bar (see GrampsjsSavedViews.js).
A view keeps the filters, the list's sort order and its layout. Users who
may edit the tree's custom filters keep the views there, shared with all
users of the tree; the others keep theirs in this browser (see
sharedViews.js and savedFilters.js).

With `urlsync`, the filters, the selected view and the list's `sort` are
also kept in the query string of the page's URL (see filterUrl.js). A URL
with filter parameters wins over the stored filters. Changes of the filters
replace the URL, so that "back" leaves the list instead of undoing them one
by one, while switching views adds an entry to the browser history.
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
import './GrampsjsSavedViews.js'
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
  serializeNode,
  treeToFilters,
  treeToPills,
} from '../filterBuilder.js'
import {
  deleteSavedFilter,
  loadSavedFilters,
  newId,
  renameSavedFilter,
  saveView,
  saveViewOrder,
} from '../savedFilters.js'
import {
  ALL_VIEW_ID,
  findView,
  moveView,
  sortViews,
  viewFilters,
  viewLayout,
  viewSort,
  viewStatus,
} from '../savedViews.js'
import {
  cacheFilters,
  cachedFilters,
  createFilter,
  customFilterToView,
  deleteFilter,
  fetchFilters,
  filterNames,
  orderedCustomFilter,
  uniqueName,
  updateFilter,
  viewToCustomFilter,
} from '../sharedViews.js'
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

        grampsjs-saved-views:not([menu]) {
          margin-bottom: 12px;
        }

        /* Views and filters on the left, controls on the right of the
           first row. When one line does not fit, the controls turn compact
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

        /* a box of its own, to be measured and ordered */
        .filters > grampsjs-saved-views {
          display: block;
        }

        .filters > grampsjs-saved-views,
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
      // shows the saved filters of the list as views above the bar; needs
      // `storageKey`
      savedViews: {type: Boolean, attribute: 'savedviews'},
      // counts the objects of a view's filters: a function of
      // `{filters, localFilters}` that returns the number, a promise of it,
      // or null if unknown. A new function counts the views again.
      viewCounter: {attribute: false},
      // keeps the filters in the URL, see above
      urlSync: {type: Boolean, attribute: 'urlsync'},
      // the sort order of the list, kept in the URL with `urlsync`; the
      // list gets the sort order of a URL with the restored filters
      sort: {type: String},
      // the sort order the URL leaves out
      defaultSort: {type: String, attribute: 'defaultsort'},
      // shows the views as a menu at the start of the bar, see above
      viewsMenu: {type: Boolean, attribute: 'viewsmenu'},
      // the layout of the list, e.g. 'board', which views keep; the list
      // gets the layout of a selected view
      layout: {type: String},
      defaultLayout: {type: String, attribute: 'defaultlayout'},
      // Gramps rules the list always applies, which the custom filter of a
      // shared view holds too, e.g. the ToDo tag of the tasks
      grampsBaseRules: {attribute: false},
      _views: {type: Array},
      // the custom filters of the namespace, which hold the shared views
      _sharedFilters: {type: Array},
      // whether the server refused to store views, e.g. in a multi-tree setup
      _shareBlocked: {type: Boolean},
      // the id of the selected view, ALL_VIEW_ID for "All"
      _viewId: {type: String},
      _viewCounts: {type: Object},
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
    this.savedViews = false
    this.viewCounter = null
    this._views = []
    this._viewId = ALL_VIEW_ID
    this._viewCounts = {}
    this.urlSync = false
    this.sort = ''
    this.defaultSort = ''
    this.viewsMenu = false
    this.layout = ''
    this.defaultLayout = ''
    this.grampsBaseRules = []
    this._sharedFilters = []
    this._shareBlocked = false
    // the view of the URL or the stored state that only the server may know
    this._pendingViewId = ''
    // what the views were last loaded from the server for
    this._syncedFor = ''
    this._syncRequest = null
    // whether views of this browser are being moved to the server
    this._moving = false
    // the path of the page whose URL holds the filters, set with `urlsync`
    this._urlPage = ''
    // the sort order of the URL, reported with the restored filters
    this._restoreSort = ''
    // the latest counting of the views, to drop results of earlier ones
    this._countRequest = null
    // the counts of the current counter by filters, so that unchanged
    // views are not counted again
    this._countCache = new Map()
    this._countCacheFor = null
    // the custom filters being written, by name, which a sync keeps
    this._writing = new Map()
    // the server keeps all custom filters in one file, so writes that
    // overlap can undo each other: they wait for each other here
    this._writeQueue = Promise.resolve()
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
      const {
        pills = [],
        tree = null,
        view = ALL_VIEW_ID,
      } = loadViewState(this._storageKey)
      this._pills = pills
      this._tree = tree
      this._sharedFilters = this.namespace ? cachedFilters(this.namespace) : []
      this._views = this._collectViews()
      this._viewId = findView(this._views, view) ? view : ALL_VIEW_ID
      this._pendingViewId = this._viewId === ALL_VIEW_ID ? view : ''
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
        ...root.querySelectorAll('.filters > grampsjs-saved-views'),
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
      ${this.viewsMenu ? nothing : this._renderSavedViews()}
      <div class="filtermenu">
        <div class="filters">
          ${this.viewsMenu ? this._renderSavedViews() : nothing}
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
            @filter-builder:saved="${this._handleBuilderSaved}"
          ></grampsjs-filter-builder>`
        : nothing}
    `
  }

  get _showsViews() {
    return this.savedViews && this._storageKey !== ''
  }

  // The views, with the button that saves the current filters, sort order
  // and layout as a new view, also before there are views or filters
  _renderSavedViews() {
    if (!this._showsViews) {
      return nothing
    }
    const {selectedId, modified} = viewStatus(
      this._views,
      this._viewId,
      {pills: this._pills, tree: this._tree},
      this._serverSections,
      {
        sort: this.sort,
        defaultSort: this.defaultSort,
        layout: this.layout,
        defaultLayout: this.defaultLayout,
      }
    )
    return html`<grampsjs-saved-views
      .appState="${this.appState}"
      .views="${this._views}"
      .counts="${this._viewCounts}"
      .takenNames="${this._takenNames}"
      selectedId="${selectedId}"
      ?modified="${modified}"
      ?menu="${this.viewsMenu}"
      ?shared="${this._canShare}"
      ?reorderable="${!this._views.some(view => view.readonly)}"
      @saved-views:select="${e => this._selectView(e.detail.id)}"
      @saved-views:reset="${() => this._selectView(this._viewId)}"
      @saved-views:save-as="${e => this._saveView(e.detail.name)}"
      @saved-views:update="${e => this._saveView('', e.detail.id)}"
      @saved-views:move="${e => this._moveView(e.detail.id, e.detail.index)}"
      @saved-views:rename="${this._handleRenameView}"
      @saved-views:delete="${this._handleDeleteView}"
    ></grampsjs-saved-views>`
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
              ${this._savedFilters.length > 0 && !this._showsViews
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
    if (this._showsViews) {
      this._selectView(filter.id)
      return
    }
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
    // the builder may have saved a filter, which is a view too
    this._loadViews()
    this._fireFiltersChanged()
  }

  // A filter saved in the builder is a view, which moves to the server
  _handleBuilderSaved() {
    if (this._showsViews && this.appState?.apiGet) {
      this._syncViews()
    } else {
      this._loadViews()
    }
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

  // Every failed request shows the error again. A new counter or new views
  // are counted.
  willUpdate(changed) {
    super.willUpdate(changed)
    if (changed.has('errorGoql') && this.errorGoql) {
      this._goqlErrorHidden = false
    }
    if (
      this._showsViews &&
      (changed.has('viewCounter') || changed.has('_views'))
    ) {
      this._countViews()
    }
    if (changed.has('sort') && this.hasUpdated) {
      this._writeUrl()
    }
    if (this._showsViews && this.namespace && this.appState?.apiGet) {
      const key = `${this._storageKey}|${this.namespace}|${this._canShare}`
      if (key !== this._syncedFor) {
        this._syncedFor = key
        this._syncViews()
      }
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

  _fireFiltersChanged({push = false, sort = '', layout = ''} = {}) {
    this._writeUrl(push)
    if (this._storageKey) {
      saveViewState(this._storageKey, {
        pills: this._pills,
        tree: this._tree,
        view: this._viewId,
      })
    }
    fireEvent(this, 'filters:changed', {
      filters: this.filters,
      localFilters: this.localFilters,
      ...(sort ? {sort} : {}),
      ...(layout ? {layout} : {}),
    })
  }

  // The filters of the URL, with the pills of known sections only and the
  // view if it exists on this device
  _urlFilters() {
    const url = decodeFilterParams(window.location.search)
    return {
      ...url,
      pills: url.pills.filter(pill =>
        findSection(this._sections, pill.sectionId)
      ),
      view: findView(this._views, url.view) ? url.view : ALL_VIEW_ID,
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
    this._viewId = url.view
    this._pendingViewId =
      url.view === ALL_VIEW_ID
        ? decodeFilterParams(window.location.search).view
        : ''
    this._restoreSort = url.sort
    saveViewState(this._storageKey, {
      pills: this._pills,
      tree: this._tree,
      view: this._viewId,
    })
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
      url.view === this._viewId &&
      (!sort || sort === this.sort)
    ) {
      return
    }
    this._closePopover(false, {focus: false})
    this._pills = url.pills
    this._tree = url.tree
    this._viewId = url.view
    this._clearGoqlForm()
    this._hideGoqlError()
    this._fireFiltersChanged({sort})
  }

  // Puts the filters into the URL of the page, while it is shown. With
  // `push`, as a new entry of the browser history.
  _writeUrl(push = false) {
    if (!this._urlPage || window.location.pathname !== this._urlPage) {
      return
    }
    const params = encodeFilterParams(
      {
        pills: this._pills,
        tree: this._tree,
        view: this._viewId,
        sort: this.sort,
      },
      {defaultSort: this.defaultSort}
    )
    const {pathname, search, hash} = window.location
    const newSearch = replaceFilterParams(search, params)
    if (newSearch === search) {
      return
    }
    const url = `${pathname}${newSearch}${hash}`
    if (push) {
      window.history.pushState({}, '', url)
    } else {
      window.history.replaceState(window.history.state, '', url)
    }
  }

  // Puts the filters into the URL again, e.g. once the list is shown again
  // after a link to it, which has no filter parameters
  syncUrl() {
    this._writeUrl()
  }

  // the active filters as a view to save, with the server rules for the
  // condition builder and the sort order and layout unless default
  get _viewPayload() {
    const serverPills = this._pills.filter(pill => !this._isLocal(pill))
    return {
      pills: this._pills,
      tree: this._tree,
      rules: serializeNode(this._tree ?? pillsToTree(serverPills)),
      sort: this.sort && this.sort !== this.defaultSort ? this.sort : '',
      layout:
        this.layout && this.layout !== this.defaultLayout ? this.layout : '',
    }
  }

  // whether views are saved on the server, for all users of the tree
  get _canShare() {
    return (
      this.appState?.permissions?.canEditCustomFilter === true &&
      !this._shareBlocked
    )
  }

  // The views of the list: the shared ones, which only users who may edit
  // the custom filters change, and the ones saved in this browser
  _collectViews() {
    const options = {list: this._storageKey, namespace: this.namespace}
    const readonly = !this._canShare
    const shared = this.namespace
      ? this._sharedFilters
          .map(filter => customFilterToView(filter, options))
          .filter(view => view !== null)
          .map(view => ({
            ...view,
            shared: true,
            ...(readonly ? {readonly} : {}),
          }))
      : []
    const local = loadSavedFilters(this._storageKey)
    return sortViews([...shared, ...local])
  }

  // the names of the custom filters of other lists of the namespace, e.g.
  // of the sources for the tasks, which a new shared view can't take
  get _takenNames() {
    if (!this._canShare) {
      return []
    }
    const options = {list: this._storageKey, namespace: this.namespace}
    return filterNames(
      this._sharedFilters.filter(f => customFilterToView(f, options) === null)
    )
  }

  _customFilter(view) {
    return viewToCustomFilter(view, {
      list: this._storageKey,
      namespace: this.namespace,
      sections: this._sections,
      baseRules: this.grampsBaseRules ?? [],
    })
  }

  _setSharedFilters(filters) {
    this._sharedFilters = filters
    cacheFilters(this.namespace, filters)
    this._loadViews()
  }

  // Loads the shared views and moves the views saved in this browser to the
  // server, if this user may save them there
  async _syncViews() {
    // the latest sync wins, e.g. once the permissions are known
    const request = {}
    this._syncRequest = request
    const filters = await fetchFilters(this.appState, this.namespace)
    if (this._syncRequest !== request) {
      return
    }
    if (filters !== null) {
      // a write still on its way wins over the list the server sent
      this._sharedFilters = [
        ...filters.filter(f => !this._writing.has(f.name)),
        ...this._writing.values(),
      ]
      if (this._canShare && !this._moving) {
        this._moving = true
        try {
          await this._moveLocalViews()
        } finally {
          this._moving = false
        }
        if (this._syncRequest !== request) {
          return
        }
      }
    }
    this._loadViews()
    // a view of the URL or the stored state that the cache didn't know yet
    const pending = this._pendingViewId
    if (pending && this._viewId === ALL_VIEW_ID) {
      this._pendingViewId = ''
      if (findView(this._views, pending)) {
        this._viewId = pending
        saveViewState(this._storageKey, {view: pending})
        this._writeUrl()
      }
    }
  }

  // Saves the views of this browser on the server, once
  async _moveLocalViews() {
    const {namespace} = this
    const created = []
    for (const view of loadSavedFilters(this._storageKey)) {
      const names = filterNames([...this._sharedFilters, ...created])
      const filter = this._customFilter({
        ...view,
        name: uniqueName(view.name, names),
      })
      // eslint-disable-next-line no-await-in-loop
      const result = await this._write(null, () =>
        createFilter(this.appState, namespace, filter)
      )
      if (result === 'denied') {
        this._shareBlocked = true
      }
      if (result !== 'ok') {
        break
      }
      created.push(filter)
      deleteSavedFilter(view.id)
    }
    if (created.length > 0 && namespace === this.namespace) {
      const names = filterNames(created)
      this._setSharedFilters([
        ...this._sharedFilters.filter(f => !names.includes(f.name)),
        ...created,
      ])
    }
  }

  _loadViews() {
    if (!this._showsViews) {
      return
    }
    const views = this._collectViews()
    // unchanged views are not counted again
    if (!rulesEqual(views, this._views)) {
      this._views = views
    }
    if (!findView(this._views, this._viewId)) {
      this._viewId = ALL_VIEW_ID
    }
  }

  // Applies the filters, the sort order and the layout of the view of
  // `id`, or no filters and the default sort order for "All", which keeps
  // the current layout
  _selectView(id) {
    this._closePopover(false, {focus: false})
    this._loadViews()
    const view = findView(this._views, id)
    const {pills, tree} = viewFilters(view, this._serverSections)
    const oldId = this._viewId
    this._viewId = view ? view.id : ALL_VIEW_ID
    this._pendingViewId = ''
    this._pills = pills
    this._tree = tree === null ? null : structuredClone(tree)
    this._clearGoqlForm()
    this._hideGoqlError()
    // another view is a new entry of the browser history, a reset is not
    this._fireFiltersChanged({
      push: this._viewId !== oldId,
      sort: viewSort(view, this.defaultSort),
      layout: view ? viewLayout(view, this.defaultLayout) : '',
    })
  }

  _viewError(message = this._('The view could not be saved.')) {
    fireEvent(this, 'grampsjs:error', {message})
  }

  // Saves the active filters as a new view named `name`, or into the view
  // of `id`, and selects it. The view shows at once, with the count of the
  // objects listed now, and the server writes it in the background. A new
  // view goes to the server if this user may save it there, and to this
  // browser if not or if the server can't be reached, from where it moves
  // to the server later. A write the server refuses is undone, with an
  // error.
  async _saveView(name, id = '') {
    const existing = id ? findView(this._views, id) : undefined
    if (id && !existing) {
      return
    }
    const payload = this._viewPayload
    if (!(existing ? existing.shared : this._canShare)) {
      this._saveLocalView(name, payload, id)
      return
    }
    const view = existing
      ? {...existing, ...payload}
      : {id: newId(), namespace: this._storageKey, name, ...payload}
    const filter = this._customFilter(view)
    const old = this._sharedFilters.find(f => f.name === filter.name)
    const oldId = this._viewId
    this._seedCount(view.id)
    this._setSharedFilters([
      ...this._sharedFilters.filter(f => f.name !== filter.name),
      filter,
    ])
    this._showView(view.id)
    const result = await this._write(filter, () =>
      existing
        ? updateFilter(this.appState, this.namespace, filter)
        : createFilter(this.appState, this.namespace, filter)
    )
    if (result === 'ok') {
      return
    }
    // undo
    this._setSharedFilters([
      ...this._sharedFilters.filter(f => f.name !== filter.name),
      ...(existing && old ? [old] : []),
    ])
    if (!existing && (result === 'failed' || result === 'denied')) {
      if (result === 'denied') {
        this._shareBlocked = true
      }
      if (this._saveLocalView(name, payload) !== null) {
        return
      }
    } else {
      this._viewError(
        result === 'exists'
          ? this._('A view with this name already exists')
          : undefined
      )
    }
    if (!existing && findView(this._views, oldId)) {
      this._showView(oldId)
    }
  }

  // Runs a write of the custom filters after the earlier ones. A sync
  // keeps `filter` until it is written.
  _write(filter, write) {
    if (filter) {
      this._writing.set(filter.name, filter)
    }
    const result = this._writeQueue.then(write).finally(() => {
      if (filter && this._writing.get(filter.name) === filter) {
        this._writing.delete(filter.name)
      }
    })
    this._writeQueue = result.catch(() => null)
    return result
  }

  // Saves a view in this browser, see `saveView`, and selects it
  _saveLocalView(name, payload, id = '') {
    const view = saveView(this._storageKey, name, payload, id)
    if (view === null) {
      this._viewError()
      return null
    }
    this._seedCount(view.id)
    this._loadViews()
    this._showView(view.id)
    return view
  }

  // Selects the view of `id` without applying its filters, which are the
  // active ones
  _showView(id) {
    this._viewId = id
    this._pendingViewId = ''
    saveViewState(this._storageKey, {view: this._viewId})
    this._writeUrl()
  }

  // The view of `id` gets the count of the objects the active filters
  // match, which the list knows already
  _seedCount(id) {
    const count = this._count({
      filters: this.filters,
      localFilters: this.localFilters,
    })
    if (typeof count === 'number') {
      this._viewCounts = {...this._viewCounts, [id]: count}
    }
  }

  // Moves the view of `id` to position `index` among the views. The tabs
  // move at once; the views whose position changed are saved in the
  // background, and moved back if the server refuses.
  async _moveView(id, index) {
    const {views, changed} = moveView(this._views, id, index)
    if (changed.length === 0) {
      return
    }
    const local = changed.filter(view => !view.shared)
    if (
      local.length > 0 &&
      !saveViewOrder(Object.fromEntries(local.map(v => [v.id, v.order])))
    ) {
      this._viewError()
      return
    }
    const options = this._viewOptions
    const byId = new Map(changed.map(view => [view.id, view]))
    const writes = []
    const filters = this._sharedFilters.map(filter => {
      const view = byId.get(customFilterToView(filter, options)?.id)
      if (!view?.shared) {
        return filter
      }
      const updated = orderedCustomFilter(filter, view, this._storageKey)
      writes.push([filter, updated])
      return updated
    })
    this._views = views
    if (writes.length === 0) {
      return
    }
    this._setSharedFilters(filters)
    const results = await Promise.all(
      writes.map(([, filter]) =>
        this._write(filter, () =>
          updateFilter(this.appState, this.namespace, filter)
        )
      )
    )
    const failed = writes.filter((_w, i) => results[i] !== 'ok')
    if (failed.length === 0) {
      return
    }
    const restore = new Map(failed.map(([old, filter]) => [filter, old]))
    this._setSharedFilters(this._sharedFilters.map(f => restore.get(f) ?? f))
    this._viewError(this._('The order of the views could not be saved.'))
  }

  async _handleRenameView(e) {
    const {id, name} = e.detail
    const view = findView(this._views, id)
    if (!view?.shared) {
      if (renameSavedFilter(id, name) === null) {
        this._viewError()
      }
      this._loadViews()
      return
    }
    // a custom filter is known by its name, so it is saved under the new
    // name and the old one is deleted
    const old = this._sharedFilters.find(
      filter => customFilterToView(filter, this._viewOptions)?.id === id
    )
    const filter = {...this._customFilter({...view, name})}
    if (old && !old.comment?.trim().startsWith('{')) {
      // a filter made elsewhere keeps its rules and comment
      Object.assign(filter, {...old, name})
    }
    const result = await this._write(filter, () =>
      createFilter(this.appState, this.namespace, filter)
    )
    if (result !== 'ok') {
      this._viewError(
        result === 'exists'
          ? this._('A view with this name already exists')
          : undefined
      )
      return
    }
    const deleted = await this._write(null, () =>
      deleteFilter(this.appState, this.namespace, view.name)
    )
    this._setSharedFilters([
      ...this._sharedFilters.filter(
        f =>
          f.name !== filter.name && (deleted !== 'ok' || f.name !== view.name)
      ),
      filter,
    ])
    if (!findView(this._views, this._viewId)) {
      // a filter made elsewhere is known by its name
      this._viewId = customFilterToView(filter, this._viewOptions).id
    }
    saveViewState(this._storageKey, {view: this._viewId})
    this._writeUrl()
  }

  get _viewOptions() {
    return {list: this._storageKey, namespace: this.namespace}
  }

  // The filters of a deleted view stay active, under "All"
  async _handleDeleteView(e) {
    const view = findView(this._views, e.detail.id)
    if (view?.shared) {
      const result = await this._write(null, () =>
        deleteFilter(this.appState, this.namespace, view.name)
      )
      if (result !== 'ok') {
        this._viewError(this._('The view could not be deleted.'))
        return
      }
      this._setSharedFilters(
        this._sharedFilters.filter(filter => filter.name !== view.name)
      )
    } else {
      deleteSavedFilter(e.detail.id)
      this._loadViews()
    }
    saveViewState(this._storageKey, {view: this._viewId})
    this._writeUrl()
  }

  // The number of objects of the filters, a promise of it, or null, from
  // the counter of the list. The counts of the counter are kept.
  _count({filters, localFilters}) {
    const counter = this.viewCounter
    if (typeof counter !== 'function') {
      return null
    }
    if (this._countCacheFor !== counter) {
      this._countCacheFor = counter
      this._countCache = new Map()
    }
    const key = JSON.stringify([filters, localFilters])
    if (!this._countCache.has(key)) {
      let count
      try {
        count = counter({filters, localFilters})
      } catch (_) {
        count = null
      }
      this._countCache.set(key, count)
    }
    return this._countCache.get(key)
  }

  // Counts the objects of "All" and each view, if the view counts them
  async _countViews() {
    const request = {}
    this._countRequest = request
    const counter = this.viewCounter
    if (typeof counter !== 'function') {
      this._viewCounts = {}
      return
    }
    const tabs = [undefined, ...this._views]
    const counts = await Promise.all(
      tabs.map(view => {
        const {pills, tree} = viewFilters(view, this._serverSections)
        const isLocal = pill => this._isLocal(pill)
        const filters =
          tree === null
            ? pills.filter(pill => !isLocal(pill)).map(p => p.rule)
            : treeToFilters(tree)
        const localFilters = pills.filter(isLocal).map(p => p.rule)
        return Promise.resolve(this._count({filters, localFilters})).catch(
          () => null
        )
      })
    )
    if (this._countRequest !== request) {
      return
    }
    const result = {}
    tabs.forEach((view, i) => {
      if (typeof counts[i] === 'number') {
        result[view?.id ?? ALL_VIEW_ID] = counts[i]
      }
    })
    this._viewCounts = result
  }
}

window.customElements.define('grampsjs-filters', GrampsjsFilters)
