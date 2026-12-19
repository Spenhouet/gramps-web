/*
Medias list view
*/

import {html, css, nothing} from 'lit'
import {
  mdiViewList,
  mdiViewGrid,
  mdiFormatListGroup,
  mdiChevronDown,
  mdiChevronRight,
} from '@mdi/js'
import {GrampsjsViewObjectsBase} from './GrampsjsViewObjectsBase.js'
import {
  fireEvent,
  prettyTimeDiffTimestamp,
  filterCounts,
  clickKeyHandler,
} from '../util.js'
import {
  associationsFilter,
  mimeFilter,
  objectTypeFilter,
  privacyFilter,
  tagFilter,
  textFilter,
  yearsFilter,
} from '../filterDefinitions.js'
import {renderPrivacyIcon} from '../objectRender.js'
import {loadViewState, saveViewState} from '../viewFilterState.js'
import {
  DEFAULT_GROUP_MODE,
  GROUP_MODES,
  groupMedia,
  groupedMediaOrder,
  indexGroupData,
  isGroupMode,
  jumpList,
} from '../mediaGrouping.js'
import '../components/GrampsjsIcon.js'
import '../components/GrampsjsTooltip.js'
import '../components/GrampsjsTagChips.js'
import './GrampsjsViewMediaLightbox.js'
import '../components/GrampsjsToolbarMenu.js'
import '../components/GrampsjsToolbarToggle.js'
import '@material/web/iconbutton/icon-button.js'
import '@material/web/checkbox/checkbox.js'
import '@material/web/button/text-button.js'

// media shown per group until the user asks for all of them
const GROUP_PREVIEW = 12

const hasMediaRule = encodeURIComponent(
  JSON.stringify({rules: [{name: 'HasGallery', values: ['0', 'greater than']}]})
)
const hasCitationRule = encodeURIComponent(
  JSON.stringify({
    rules: [{name: 'HasSourceCount', values: ['0', 'greater than']}],
  })
)

// The requests for the objects that group the media, by name. They don't
// depend on the filters, so they are fetched once per mode and language.
// Their keys hold only what mediaGrouping.js uses.
export function groupDataRequests(mode, lang) {
  if (!isGroupMode(mode) || mode === 'none') {
    return {}
  }
  const requests = {
    // the citations that have media
    citations: `/api/citations/?locale=${lang}&rules=${hasMediaRule}&keys=handle,source_handle,backlinks,profile&backlinks=true&profile=self`,
    // the events that cite something, for their summary, place and people
    events: `/api/events/?locale=${lang}&rules=${hasCitationRule}&keys=handle,place,backlinks,profile&backlinks=true&profile=self`,
  }
  if (mode === 'source' || mode === 'place') {
    // the places enclosing the places of events
    requests.places = '/api/places/?keys=handle,place_type,placeref_list,name'
  }
  if (mode === 'person') {
    requests.families = '/api/families/?keys=handle,father_handle,mother_handle'
    requests.people = `/api/people/?locale=${lang}&keys=handle,gramps_id,profile&profile=self`
  }
  return requests
}

export class GrampsjsViewMediaObjects extends GrampsjsViewObjectsBase {
  static get styles() {
    return [
      super.styles,
      css`
        /* Gallery (grid) view */

        .gallery {
          display: grid;
          grid-template-columns: repeat(
            auto-fill,
            minmax(max(100px, 15%), 1fr)
          );
          gap: 4px;
          margin-top: 24px;
        }

        .tile {
          position: relative;
          cursor: pointer;
          border-radius: 6px;
          overflow: hidden;
          aspect-ratio: 1;
        }

        .tile:focus-visible {
          outline: 2px solid var(--mdc-theme-primary);
          outline-offset: 2px;
        }

        .tile grampsjs-img {
          display: block;
          width: 100%;
          height: 100%;
          transition: transform 0.1s ease-in-out;
        }

        .tile.selected {
          background-color: var(
            --md-sys-color-secondary-container,
            var(--grampsjs-color-shade-240)
          );
        }

        .tile.selected grampsjs-img {
          transform: scale(0.88);
          border-radius: 4px;
          overflow: hidden;
        }

        .tile-check {
          position: absolute;
          top: 6px;
          left: 6px;
          display: flex;
          border-radius: 4px;
          background-color: var(--grampsjs-color-shade-255);
          pointer-events: none;
        }

        .tile-check md-checkbox,
        .batch-toolbar md-checkbox,
        .media-list-item md-checkbox {
          --md-checkbox-outline-color: var(--grampsjs-body-font-color-30);
          --md-checkbox-hover-outline-color: var(--grampsjs-body-font-color-50);
        }

        .media-list-item md-checkbox {
          flex-shrink: 0;
          pointer-events: none;
        }

        .media-list-item.selected {
          background-color: var(
            --md-sys-color-secondary-container,
            var(--grampsjs-color-shade-240)
          );
        }

        /* List view */

        .media-list {
          margin-top: 20px;
        }

        .media-list-item {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 8px 4px;
          border-bottom: 1px solid var(--grampsjs-divider-color);
          cursor: pointer;
        }

        .media-list-item:last-child {
          border-bottom: none;
        }

        .media-list-item:hover {
          background-color: var(--grampsjs-color-shade-240);
        }

        .media-list-item:focus-visible {
          outline: 2px solid var(--mdc-theme-primary);
          outline-offset: -2px;
          background-color: var(--grampsjs-color-shade-240);
        }

        .media-list-thumb {
          flex-shrink: 0;
          width: 88px;
          height: 88px;
          border-radius: 4px;
          overflow: hidden;
        }

        .media-list-thumb grampsjs-img {
          display: block;
          width: 100%;
          height: 100%;
        }

        .media-list-content {
          flex: 1;
          min-width: 0;
        }

        /* the lock of private media stays visible after a truncated title */
        .media-list-title {
          display: flex;
          align-items: center;
          gap: 4px;
          margin-bottom: 2px;
        }

        .media-list-title span {
          min-width: 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .media-list-title grampsjs-icon {
          flex-shrink: 0;
        }

        .media-list-meta {
          color: var(--grampsjs-text-secondary-color);
          font-size: 14px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .tags-row {
          margin-top: 4px;
        }

        /* Grouping */

        .grouped {
          display: grid;
          grid-template-columns: minmax(180px, 260px) minmax(0, 1fr);
          gap: 24px;
          align-items: start;
          margin-top: 24px;
        }

        .jump {
          position: sticky;
          top: calc(var(--grampsjs-app-bar-height, 64px) + 16px);
          box-sizing: border-box;
          border: 1px solid var(--grampsjs-divider-color);
          border-radius: 12px;
          padding: 8px;
          min-width: 0;
        }

        .jump-toggle {
          display: none;
        }

        .jump-title {
          font-size: 12px;
          font-weight: 500;
          color: var(--grampsjs-text-secondary-color);
          padding: 4px 8px 8px;
        }

        .jump-list {
          max-height: calc(100vh - var(--grampsjs-app-bar-height, 64px) - 72px);
          overflow-y: auto;
        }

        .jump-entry {
          display: flex;
          align-items: center;
          gap: 8px;
          width: 100%;
          min-height: 32px;
          box-sizing: border-box;
          padding: 0 8px;
          border: 0;
          border-radius: 8px;
          background: transparent;
          color: var(--grampsjs-body-font-color);
          font: inherit;
          font-size: 14px;
          text-align: left;
          cursor: pointer;
        }

        .jump-entry:hover,
        .jump-entry:focus-visible {
          background-color: var(--grampsjs-color-shade-240);
          outline: none;
        }

        .jump-entry.heading {
          font-weight: 500;
        }

        .jump-entry.nested {
          padding-left: 22px;
          color: var(--grampsjs-body-font-color-70);
        }

        .jump-label {
          flex-grow: 1;
          min-width: 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .jump-count,
        .group-meta {
          font-size: 12px;
          color: var(--grampsjs-text-secondary-color);
        }

        .groups {
          display: flex;
          flex-direction: column;
          gap: 24px;
          min-width: 0;
        }

        .group-header {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          scroll-margin-top: calc(var(--grampsjs-app-bar-height, 64px) + 16px);
        }

        .group-header md-icon-button {
          flex-shrink: 0;
        }

        .group-heading {
          flex-grow: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
          padding-top: 6px;
        }

        .group-title {
          margin: 0;
          font-size: 16px;
          font-weight: 500;
          overflow-wrap: anywhere;
        }

        .group-title a {
          color: inherit;
          text-decoration: none;
        }

        .group-title a:hover {
          text-decoration: underline;
        }

        .group-more {
          flex-shrink: 0;
        }

        .group-body {
          padding-left: 48px;
        }

        .group-body .gallery {
          grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
          gap: 12px;
          margin-top: 8px;
        }

        .group-body .media-list {
          margin-top: 0;
        }

        .captioned {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }

        .caption,
        .caption-detail {
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          overflow: hidden;
          overflow-wrap: anywhere;
          font-size: 13px;
          line-height: 1.3;
        }

        .caption {
          font-weight: 500;
        }

        .caption-detail {
          font-size: 12px;
          color: var(--grampsjs-text-secondary-color);
        }

        .group-loading {
          margin-top: 24px;
          color: var(--grampsjs-text-secondary-color);
        }

        @media (max-width: 768px) {
          .grouped {
            grid-template-columns: minmax(0, 1fr);
            gap: 16px;
          }

          .jump {
            position: static;
            padding: 0;
          }

          .jump-toggle {
            display: flex;
            align-items: center;
            gap: 4px;
            width: 100%;
            min-height: 40px;
            padding: 0 8px;
            border: 0;
            background: transparent;
            color: var(--grampsjs-body-font-color);
            font: inherit;
            font-weight: 500;
            cursor: pointer;
          }

          .jump-title,
          .jump:not(.open) .jump-list {
            display: none;
          }

          .jump-list {
            max-height: 50vh;
            padding: 0 8px 8px;
          }

          .group-body {
            padding-left: 0;
          }

          .group-body .gallery {
            grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
            gap: 8px;
          }
        }
      `,
    ]
  }

  static get properties() {
    return {
      _lightboxIndex: {type: Number},
      // what the media are grouped by, one of GROUP_MODES
      _groupBy: {type: String},
      // the objects that group the media, by request name
      _groupData: {attribute: false},
      _collapsedGroups: {attribute: false},
      _expandedGroups: {attribute: false},
      _jumpOpen: {type: Boolean},
    }
  }

  constructor() {
    super()
    // position on the current page of the media shown in the lightbox
    this._lightboxIndex = 0
    // 'first' or 'last' while the lightbox waits for the adjacent page
    this._lightboxPending = null
    this._columns = [
      {name: 'Gramps ID', key: 'grampsId', sortKey: 'gramps_id'},
      {name: 'Type', key: 'mime', sortKey: 'mime'},
      {name: 'Description', key: 'desc', sortKey: 'title'},
      {name: 'Date', key: 'date', sortKey: 'date'},
      {name: 'Last changed', key: 'change', sortKey: 'change'},
    ]
    this._objectsName = 'media'
    this._groupBy = DEFAULT_GROUP_MODE
    this._groupData = {}
    this._groupDataLang = ''
    // request names that are being fetched
    this._groupPending = new Set()
    // drops responses that arrive after the data has become stale
    this._groupGeneration = 0
    this._groupStateLoaded = false
    this._collapsedGroups = new Set()
    this._expandedGroups = new Set()
    this._jumpOpen = false
    this._groupCache = null
  }

  get _isGrouped() {
    return isGroupMode(this._groupBy) && this._groupBy !== 'none'
  }

  get _fetchUrl() {
    return `/api/media/?locale=${
      this.appState.i18n.lang || 'en'
    }&profile=self&keys=gramps_id,mime,desc,change,handle,private,checksum,profile,extended${
      this._isGrouped ? ',backlinks&backlinks=true' : ''
    }&extend=tag_list`
  }

  // Grouped media are all on one page
  get _fullUrl() {
    if (!this._isGrouped) {
      return super._fullUrl
    }
    const sort = this._sort ? `&sort=${this._sort}` : ''
    return `${this._fetchUrl}${sort}${this._filterQuery}`
  }

  // eslint-disable-next-line class-methods-use-this
  _getItemPath(item) {
    return `media/${item.grampsId}`
  }

  // eslint-disable-next-line class-methods-use-this
  _getAddPath() {
    return 'new_media'
  }

  renderContent() {
    return html`
      ${this._renderFilter()}
      ${this._selectionMode ? this._renderBatchToolbar() : ''}
      ${this._showGetStarted
        ? this._renderGetStarted()
        : this._isGrouped
        ? this._renderGrouped()
        : html`${this._galleryView
            ? this.renderAltView()
            : this._renderMediaList()}
          ${this._renderPagination()}`}
      ${this.canAdd ? this.renderFab() : ''}
      <grampsjs-view-media-lightbox
        active
        @lightbox:left="${this._handleLightboxLeft}"
        @lightbox:right="${this._handleLightboxRight}"
        @rect:clicked="${this._handleRectClick}"
        handle="${this._lightboxRows[this._lightboxIndex]?.handle}"
        ?hideLeftArrow="${this._lightboxIndex === 0 &&
        (this._isGrouped || this._page <= 1)}"
        ?hideRightArrow="${this._lightboxIndex >=
          this._lightboxRows.length - 1 &&
        (this._isGrouped || this._page >= this._pages)}"
        .appState="${this.appState}"
      ></grampsjs-view-media-lightbox>
    `
  }

  // The media the lightbox steps through: those of the page, or all grouped
  // media in the order they are shown
  get _lightboxRows() {
    if (!this._isGrouped) {
      return this._rawData
    }
    return this._groupView?.order ?? []
  }

  _renderToolbarTrailing() {
    return html`
      ${this._renderGroupControl()} ${this._renderSortMenu()}
      ${this._renderViewButton()}
    `
  }

  get filterDefinitions() {
    const _ = s => this._(s)
    return [
      textFilter(_, {label: 'Title', rule: 'HasMedia', numArgs: 4}),
      yearsFilter(_, {
        label: 'Date',
        rule: 'HasMedia',
        index: 3,
        numArgs: 4,
        endpoint: 'media',
      }),
      mimeFilter(_),
      associationsFilter(_, filterCounts.media),
      tagFilter(_),
      objectTypeFilter(_),
      privacyFilter(_, {rule: 'MediaPrivate'}),
    ]
  }

  _renderSelectPage() {
    const selected = this._rawData.filter(row =>
      this._isSelected(row.handle)
    ).length
    return html`
      <md-checkbox
        ?checked="${selected === this._rawData.length && selected > 0}"
        ?indeterminate="${selected > 0 && selected < this._rawData.length}"
        @change="${this._handleSelectPage}"
        aria-label="${this._('_Select All')}"
      ></md-checkbox>
    `
  }

  _isSelected(handle) {
    return this._selectedHandles.includes(handle)
  }

  _selectedIndices() {
    return this._rawData
      .map((row, i) => (this._isSelected(row.handle) ? i : -1))
      .filter(i => i >= 0)
  }

  _toggleSelected(index) {
    const indices = this._selectedIndices()
    this._handleSelectionChanged({
      detail: {
        indices: indices.includes(index)
          ? indices.filter(i => i !== index)
          : [...indices, index],
      },
    })
  }

  _handleSelectPage() {
    const allSelected = this._selectedIndices().length === this._rawData.length
    this._handleSelectionChanged({
      detail: {indices: allSelected ? [] : this._rawData.map((_, i) => i)},
    })
  }

  renderAltView() {
    return html`
      <div class="gallery">
        ${this._rawData.map((row, i) => this._renderTile(row, i))}
      </div>
    `
  }

  _renderMediaList() {
    return html`
      <div class="media-list">
        ${this._rawData.map((row, i) => this._renderMediaListItem(row, i))}
      </div>
    `
  }

  _renderMediaListItem(row, index, item = null) {
    if (!row) {
      return ''
    }
    const selected = this._selectionMode && this._isSelected(row.handle)
    return html`
      <div
        class="media-list-item${selected ? ' selected' : ''}"
        role="${this._selectionMode ? 'checkbox' : 'button'}"
        aria-checked="${this._selectionMode ? String(selected) : nothing}"
        tabindex="0"
        @click="${() =>
          this._selectionMode
            ? this._toggleSelected(index)
            : fireEvent(this, 'nav', {path: `media/${row.gramps_id}`})}"
        @keydown="${clickKeyHandler}"
      >
        ${this._selectionMode
          ? html`<md-checkbox
              ?checked="${selected}"
              tabindex="-1"
              aria-hidden="true"
            ></md-checkbox>`
          : ''}
        <div class="media-list-thumb">
          <grampsjs-img
            handle="${row.handle}"
            size="100"
            square
            mime="${row.mime}"
            checksum="${row.checksum}"
          ></grampsjs-img>
        </div>
        <div class="media-list-content">
          <div class="media-list-title">
            <span>${row.desc || row.gramps_id}</span>
            ${renderPrivacyIcon(row.private, this.appState, {inline: false})}
          </div>
          ${item?.caption
            ? html`<div class="media-list-meta" title="${item.caption}">
                ${item.caption}
              </div>`
            : ''}
          ${item?.detail
            ? html`<div class="media-list-meta" title="${item.detail}">
                ${item.detail}
              </div>`
            : ''}
          ${row.profile?.date
            ? html`<div class="media-list-meta">${row.profile.date}</div>`
            : ''}
          <div class="media-list-meta">${row.gramps_id}</div>
          <div class="media-list-meta">
            ${this._('Last changed')}:
            ${prettyTimeDiffTimestamp(row.change, this.appState.i18n.lang)}
          </div>
          ${row.extended?.tags?.length
            ? html`<div class="tags-row">
                <grampsjs-tag-chips
                  dense
                  .data="${row.extended.tags}"
                ></grampsjs-tag-chips>
              </div>`
            : ''}
        </div>
      </div>
    `
  }

  // the media sort by any column, also in the gallery
  get _sortColumns() {
    return this._columns
  }

  _renderTile(row, index) {
    if (!row) {
      return ''
    }
    const selected = this._selectionMode && this._isSelected(row.handle)
    return html`
      <div
        class="tile${selected ? ' selected' : ''}"
        role="${this._selectionMode ? 'checkbox' : 'button'}"
        aria-checked="${this._selectionMode ? String(selected) : nothing}"
        aria-label="${row.desc || row.gramps_id}"
        tabindex="0"
        @click="${() => this._handleTileClick(index)}"
        @keydown="${clickKeyHandler}"
      >
        <grampsjs-img
          handle="${row.handle}"
          size="300"
          square
          mime="${row.mime}"
          checksum="${row.checksum}"
        ></grampsjs-img>
        ${this._selectionMode
          ? html`<div class="tile-check">
              <md-checkbox
                ?checked="${selected}"
                tabindex="-1"
                aria-hidden="true"
              ></md-checkbox>
            </div>`
          : ''}
      </div>
    `
  }

  _handleTileClick(index) {
    if (this._selectionMode) {
      this._toggleSelected(index)
      return
    }
    const handle = this._rawData[index]?.handle
    this._lightboxIndex = Math.max(
      this._lightboxRows.findIndex(row => row.handle === handle),
      0
    )
    this.renderRoot.querySelector('grampsjs-view-media-lightbox')?.open()
  }

  // At either end of the page, the lightbox moves on to the adjacent page
  _handleLightboxLeft(e) {
    if (e.detail?.id !== 'gallery-lightbox' || this._lightboxPending) return
    if (this._lightboxIndex > 0) {
      this._lightboxIndex -= 1
    } else if (!this._isGrouped && this._page > 1) {
      this._lightboxPending = 'last'
      this._page -= 1
    }
  }

  _handleLightboxRight(e) {
    if (e.detail?.id !== 'gallery-lightbox' || this._lightboxPending) return
    if (this._lightboxIndex < this._lightboxRows.length - 1) {
      this._lightboxIndex += 1
    } else if (!this._isGrouped && this._page < this._pages) {
      this._lightboxPending = 'first'
      this._page += 1
    }
  }

  // Picks the media on a newly loaded page before it renders, so the
  // lightbox never receives the handle at the previous index
  willUpdate(changed) {
    // the grouping of the last visit applies until the user picks another
    if (!this._groupStateLoaded) {
      this._groupStateLoaded = true
      const {group} = loadViewState(this._objectsName)
      if (isGroupMode(group)) {
        this._groupBy = group
      }
    } else if (changed.has('_groupBy')) {
      saveViewState(this._objectsName, {
        group: this._groupBy === DEFAULT_GROUP_MODE ? '' : this._groupBy,
      })
    }
    super.willUpdate(changed)
    // the adjacent page has loaded, or failed to load
    if (this._lightboxPending && changed.has('loading') && !this.loading) {
      this._lightboxIndex =
        this._lightboxPending === 'first' ? 0 : this._rawData.length - 1
      this._lightboxPending = null
    }
  }

  _handleRectClick(e) {
    fireEvent(this, 'nav', {path: e.detail.target})
  }

  // the view mode is a setting of the browser, shared by all trees
  get _galleryView() {
    return this.appState?.settings?.mediaView !== 'list'
  }

  _setGalleryView(gallery) {
    this.appState.updateSettings({mediaView: gallery ? 'gallery' : 'list'})
  }

  _renderViewButton() {
    return html`<grampsjs-toolbar-toggle
      slot="trailing"
      .appState="${this.appState}"
      .options="${[
        {value: 'grid', label: 'Gallery view', icon: mdiViewGrid},
        {value: 'list', label: 'List view', icon: mdiViewList},
      ]}"
      value="${this._galleryView ? 'grid' : 'list'}"
      @toolbar-toggle:select="${e =>
        this._setGalleryView(e.detail.value === 'grid')}"
    ></grampsjs-toolbar-toggle>`
  }

  _renderGroupControl() {
    const labels = {
      source: 'Source',
      person: 'Person',
      place: 'Place',
      none: 'None',
    }
    return html`<grampsjs-toolbar-menu
      slot="trailing"
      class="group-menu"
      .appState="${this.appState}"
      icon="${mdiFormatListGroup}"
      label="${this._(labels[this._groupBy])}"
      heading="${this._('Group by')}"
      ?dot="${this._groupBy !== 'none'}"
      .items="${GROUP_MODES.map(mode => ({
        value: mode,
        label: this._(labels[mode]),
        selected: this._groupBy === mode,
      }))}"
      @toolbar-menu:select="${e => this._setGroupBy(e.detail.value)}"
    ></grampsjs-toolbar-menu>`
  }

  _setGroupBy(mode) {
    if (mode === this._groupBy) {
      return
    }
    this._groupBy = mode
    this._page = 1
    this._lightboxIndex = 0
    this._collapsedGroups = new Set()
    this._expandedGroups = new Set()
    this._jumpOpen = false
  }

  _fetchData() {
    super._fetchData()
    this._loadGroupData()
  }

  handleUpdateStaleData() {
    this._groupData = {}
    this._groupGeneration += 1
    this._groupPending = new Set()
    super.handleUpdateStaleData()
  }

  updated(changed) {
    super.updated?.(changed)
    if (changed.has('_groupBy')) {
      this._loadGroupData()
    }
  }

  // Fetches the objects the current grouping needs and doesn't have yet, all
  // at once. They are kept until the database or the language changes.
  _loadGroupData() {
    const lang = this.appState?.i18n?.lang
    // the language is known once the translations have loaded; the summaries
    // of events are in it
    if (!lang) {
      return
    }
    if (lang !== this._groupDataLang) {
      this._groupDataLang = lang
      this._groupData = {}
      this._groupGeneration += 1
      this._groupPending = new Set()
    }
    const generation = this._groupGeneration
    const requests = groupDataRequests(this._groupBy, lang)
    for (const [name, url] of Object.entries(requests)) {
      if (!(name in this._groupData) && !this._groupPending.has(name)) {
        this._groupPending.add(name)
        this.appState.apiGet(url).then(data => {
          if (generation !== this._groupGeneration) {
            return
          }
          this._groupPending.delete(name)
          if ('data' in data) {
            this._groupData = {...this._groupData, [name]: data.data}
          } else {
            fireEvent(this, 'grampsjs:error', {message: data.error})
          }
        })
      }
    }
  }

  get _groupDataReady() {
    const lang = this.appState?.i18n?.lang || 'en'
    return Object.keys(groupDataRequests(this._groupBy, lang)).every(
      name => name in this._groupData
    )
  }

  // The groups of the loaded media, the entries of the jump list and the
  // order of the media, computed again only when their inputs change
  get _groupView() {
    if (!this._isGrouped || !this._groupDataReady) {
      return null
    }
    const cache = this._groupCache
    if (
      cache?.mode === this._groupBy &&
      cache.rows === this._rawData &&
      cache.data === this._groupData
    ) {
      return cache.view
    }
    const groups = groupMedia(
      this._groupBy,
      this._rawData,
      indexGroupData(this._groupData)
    )
    const view = {
      groups,
      jump: jumpList(this._groupBy, groups),
      order: groupedMediaOrder(groups),
      rowIndex: new Map(this._rawData.map((row, i) => [row.handle, i])),
    }
    this._groupCache = {
      mode: this._groupBy,
      rows: this._rawData,
      data: this._groupData,
      view,
    }
    return view
  }

  _renderGrouped() {
    const view = this._groupView
    if (!view || (this.loading && this._rawData.length === 0)) {
      return html`<div class="group-loading" role="status">
        ${this._('Loading items...')}
      </div>`
    }
    if (view.groups.length === 0) {
      return ''
    }
    return html`
      <div class="grouped">
        ${this._renderJumpList(view)}
        <div class="groups">
          ${view.groups.map((group, i) => this._renderGroup(group, i, view))}
        </div>
      </div>
    `
  }

  _groupTitle(group) {
    return group.special ? this._(group.title) : group.title
  }

  _jumpLabel(entry) {
    if (entry.special) {
      return this._(entry.label)
    }
    if (entry.label === '' && entry.level === 0) {
      return this._groupBy === 'source'
        ? this._('Without place')
        : this._('Unknown')
    }
    return entry.short || entry.label
  }

  _renderJumpList(view) {
    const groupIndex = new Map(view.groups.map((g, i) => [g.key, i]))
    return html`
      <nav
        class="jump${this._jumpOpen ? ' open' : ''}"
        aria-label="${this._('Jump to')}"
      >
        <button
          type="button"
          class="jump-toggle"
          aria-expanded="${this._jumpOpen}"
          @click="${() => {
            this._jumpOpen = !this._jumpOpen
          }}"
        >
          <grampsjs-icon
            path="${this._jumpOpen ? mdiChevronDown : mdiChevronRight}"
            height="20"
            color="currentColor"
          ></grampsjs-icon>
          ${this._('Jump to')}
        </button>
        <div class="jump-title" aria-hidden="true">${this._('Jump to')}</div>
        <div class="jump-list">
          ${view.jump.map(
            entry => html`<button
              type="button"
              class="jump-entry${entry.level === 0 &&
              view.jump.some(e => e.level === 1)
                ? ' heading'
                : ''}${entry.level === 1 ? ' nested' : ''}"
              title="${entry.special ? this._jumpLabel(entry) : entry.label}"
              @click="${() => this._jumpTo(groupIndex.get(entry.target))}"
            >
              <span class="jump-label">${this._jumpLabel(entry)}</span>
              <span class="jump-count">${entry.count}</span>
            </button>`
          )}
        </div>
      </nav>
    `
  }

  _jumpTo(index) {
    this._jumpOpen = false
    this.renderRoot
      .querySelector(`#media-group-${index}`)
      ?.scrollIntoView({behavior: 'smooth', block: 'start'})
  }

  _groupMeta(group) {
    const media = this._('%s media', group.count)
    const parts = {
      source: [
        group.meta,
        media,
        this._countLabel(group.eventCount, '%s cited event', '%s cited events'),
      ],
      person: [media],
      place: [
        media,
        this._countLabel(group.sourceCount, '%s source', '%s sources'),
      ],
    }[this._groupBy]
    if (group.special) {
      return [group.meta ? this._(group.meta) : '', media]
        .filter(Boolean)
        .join(' · ')
    }
    return parts.filter(Boolean).join(' · ')
  }

  _countLabel(count, one, many) {
    if (!count) {
      return ''
    }
    return this._(count === 1 ? one : many, count)
  }

  _toggleSet(name, key) {
    const set = new Set(this[name])
    if (set.has(key)) {
      set.delete(key)
    } else {
      set.add(key)
    }
    this[name] = set
  }

  _renderGroup(group, index, view) {
    const collapsed = this._collapsedGroups.has(group.key)
    const expanded = this._expandedGroups.has(group.key)
    const items = expanded ? group.items : group.items.slice(0, GROUP_PREVIEW)
    const title = this._groupTitle(group)
    const headingId = `media-group-title-${index}`
    return html`
      <section aria-labelledby="${headingId}">
        <div class="group-header" id="media-group-${index}">
          <md-icon-button
            aria-expanded="${!collapsed}"
            aria-controls="media-group-body-${index}"
            aria-label="${collapsed
              ? this._('Expand group')
              : this._('Collapse group')}"
            @click="${() => this._toggleSet('_collapsedGroups', group.key)}"
          >
            <grampsjs-icon
              path="${collapsed ? mdiChevronRight : mdiChevronDown}"
              height="20"
            ></grampsjs-icon>
          </md-icon-button>
          <div class="group-heading">
            <h3
              class="group-title"
              id="${headingId}"
              title="${group.tooltip || nothing}"
            >
              ${group.path
                ? html`<a
                    href="/${group.path}"
                    @click="${e => {
                      e.preventDefault()
                      fireEvent(this, 'nav', {path: group.path})
                    }}"
                    >${title}</a
                  >`
                : title}
            </h3>
            <span class="group-meta">${this._groupMeta(group)}</span>
          </div>
          ${!collapsed && group.count > GROUP_PREVIEW
            ? html`<md-text-button
                class="group-more"
                @click="${() => this._toggleSet('_expandedGroups', group.key)}"
              >
                ${expanded
                  ? this._('Show less')
                  : this._('Show all %s', group.count)}
              </md-text-button>`
            : ''}
        </div>
        ${collapsed
          ? ''
          : html`<div class="group-body" id="media-group-body-${index}">
              ${this._galleryView
                ? html`<div class="gallery">
                    ${items.map(item => this._renderCaptionedTile(item, view))}
                  </div>`
                : html`<div class="media-list">
                    ${items.map(item =>
                      this._renderMediaListItem(
                        item.media,
                        view.rowIndex.get(item.media.handle),
                        item
                      )
                    )}
                  </div>`}
            </div>`}
      </section>
    `
  }

  _renderCaptionedTile(item, view) {
    return html`
      <div class="captioned">
        ${this._renderTile(item.media, view.rowIndex.get(item.media.handle))}
        ${item.caption
          ? html`<span class="caption" title="${item.caption}"
              >${item.caption}</span
            >`
          : ''}
        ${item.detail
          ? html`<span class="caption-detail" title="${item.detail}"
              >${item.detail}</span
            >`
          : ''}
      </div>
    `
  }

  get canAdd() {
    // to add a media object, we need edit permissions since we first upload a file,
    // then add metadata
    return this.appState.permissions.canAdd && this.appState.permissions.canEdit
  }

  // eslint-disable-next-line class-methods-use-this
  _formatRow(row) {
    return {
      grampsId: row.gramps_id,
      mime: row.mime,
      desc: row.desc,
      change: prettyTimeDiffTimestamp(row.change, this.appState.i18n.lang),
    }
  }
}

window.customElements.define(
  'grampsjs-view-media-objects',
  GrampsjsViewMediaObjects
)
