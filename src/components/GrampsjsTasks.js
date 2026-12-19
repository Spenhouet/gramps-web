/*
The list of tasks with its filters and bulk actions, shown as a list or as
a board
*/

import {html, css, LitElement, nothing} from 'lit'
import {classMap} from 'lit/directives/class-map.js'
import {
  mdiAccountOutline,
  mdiCheck,
  mdiChevronDown,
  mdiFlagOutline,
  mdiEyeOffOutline,
  mdiSort,
  mdiViewColumnOutline,
  mdiViewList,
} from '@mdi/js'

import '@material/web/checkbox/checkbox'
import '@material/web/iconbutton/icon-button'
import '@material/web/button/outlined-button'
import '@material/web/menu/menu'
import '@material/web/menu/menu-item'

import './GrampsjsFilters.js'
import './GrampsjsToolbarMenu.js'
import './GrampsjsToolbarToggle.js'
import './GrampsjsTagChips.js'
import './GrampsjsIcon.js'
import './GrampsjsTooltip.js'
import './GrampsjsTaskBoard.js'
import './GrampsjsAssigneeAvatars.js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {
  fireEvent,
  objectTypeToEndpoint,
  prettyTimeDiffTimestamp,
} from '../util.js'
import {
  resultCountLabel,
  rulesEqual,
  tagFilter,
  textFilter,
  withCounts,
} from '../filterDefinitions.js'
import {
  PRIORITY_ICONS,
  TASK_PRIORITIES,
  TASK_SORT_ORDERS,
  TASK_STATUSES,
  filterTasks,
  linkedObjectKey,
  linkingHandles,
  priorityLabel,
  taskAgeLabel,
  sortTasks,
  statusIcon,
  taskAssigneeFilter,
  taskAttribute,
  taskChangedFilter,
  taskCreatorFilter,
  taskLinkedFilter,
  taskPriorityFilter,
  taskStatusFilter,
  visibleTaskTags,
} from '../taskConstants.js'
import {loadViewState, saveViewState} from '../viewFilterState.js'
import {
  ASSIGNEE,
  assigneeMenuItems,
  assigneePeople,
  taskAssignee,
} from '../taskAssignee.js'
import {taskCreator} from '../taskCreators.js'
import {
  HIDE_DONE_DAYS,
  collapseKey,
  groupTaskList,
  hideOldDoneTasks,
  isGroupedSort,
} from '../taskBoard.js'
import {
  DEFAULT_TASK_VIEW_SETTINGS,
  loadTaskViewSettings,
  saveTaskViewSettings,
} from '../taskViewSettings.js'
import {saveTaskOrder} from '../taskNav.js'

// the name of the task list in the stored filters and sort order
const TASKS_VIEW = 'tasks'

const DEFAULT_SORT = 'status'

// the Gramps rule of all tasks, which a shared view's custom filter holds
const TASK_GRAMPS_RULES = [{name: 'HasTag', values: ['ToDo']}]

class GrampsjsTasks extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        .tasks-list {
          font-size: 15px;
          margin-top: 20px;
          margin-bottom: 85px;
        }

        .task-item + .task-item {
          border-top: 1px solid var(--grampsjs-divider-color);
        }

        .task-item {
          display: flex;
          align-items: center;
          width: 100%;
          box-sizing: border-box;
          padding-left: 10px;
          gap: 8px;
        }

        .task-item {
          cursor: pointer;
        }

        .task-item:hover {
          background-color: var(--grampsjs-color-shade-240);
        }

        .task-item.selected {
          background-color: var(
            --md-sys-color-secondary-container,
            var(--grampsjs-color-shade-240)
          );
        }

        .task-item md-checkbox {
          flex-shrink: 0;
        }

        a.title-link {
          color: var(--mdc-theme-text-primary-on-background);
        }

        .task-item:hover a.title-link,
        a.title-link:focus-visible {
          color: var(--grampsjs-color-link-hover);
          text-decoration: none;
        }

        .item-content {
          padding: 14px 6px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex: 1;
          min-width: 0;
        }

        .status-icon {
          width: 32px;
          display: flex;
          align-items: center;
        }

        .status-icon > grampsjs-icon {
          margin-right: 12px;
        }

        /* the icon stays where it is without the button, and the button
        doesn't make the row taller */
        .status-icon md-icon-button {
          --md-icon-button-icon-size: 20px;
          margin: -10px 0 -10px -10px;
        }

        .title {
          white-space: normal;
          overflow-wrap: break-word;
          height: 100%;
          width: 100%;
          padding-right: 8px;
          flex: auto;
          min-width: 0;
          word-wrap: break-word;
          hyphens: auto;
        }

        .strike {
          text-decoration: line-through !important;
        }

        .batch-toolbar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px 24px;
          /* the select-all checkbox lines up with the checkboxes of the rows */
          padding: 6px 4px 6px 10px;
          margin-top: 8px;
        }

        .batch-toolbar .selection-count {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 16px;
          color: var(--grampsjs-text-secondary-color);
        }

        .batch-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .menu-anchor {
          position: relative;
          display: inline-block;
        }

        md-menu-item grampsjs-assignee-avatars {
          --grampsjs-avatar-size: 20px;
        }

        /* the avatar sits in the middle of the button's hover circle, and
        the button doesn't make the row taller */
        .assignee-label md-icon-button {
          --md-icon-button-icon-size: 24px;
          margin: -8px;
        }

        .assignee-label grampsjs-assignee-avatars {
          display: flex;
        }

        md-checkbox {
          --md-sys-color-primary: var(--md-sys-color-secondary);
          --md-sys-color-on-primary: var(--md-sys-color-on-secondary);
        }

        .priority-label > grampsjs-icon {
          padding-left: 8px;
          position: relative;
          top: 2px;
        }

        /* the icon sits in the middle of the button's hover circle, and the
        button doesn't make the row taller */
        .priority-label md-icon-button {
          --md-icon-button-icon-size: 20px;
          margin: -10px -10px -10px 0;
        }

        grampsjs-tag-chips {
          margin-left: 1em;
        }

        /* the age is next to the priority, or under the title on narrow
        screens */
        .age {
          font-size: 13px;
          color: var(--grampsjs-text-secondary-color);
          white-space: nowrap;
        }

        .age-narrow {
          display: none;
        }

        @media (max-width: 600px) {
          .age-narrow {
            display: block;
            margin-top: 2px;
          }

          .age-wide {
            display: none;
          }
        }

        .task-meta {
          display: flex;
          align-items: center;
          gap: 12px;
          padding-right: 8px;
        }

        .result-count {
          font-size: 14px;
          white-space: nowrap;
          color: var(--md-sys-color-on-surface-variant);
        }

        .empty {
          margin-top: 32px;
          color: var(--grampsjs-text-secondary-color);
        }

        #hide-done-menu [slot='headline'] {
          white-space: nowrap;
        }

        .view-controls {
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .group + .group {
          margin-top: 16px;
        }

        .group-header {
          margin: 0;
          border-bottom: 1px solid var(--grampsjs-divider-color);
        }

        .group-toggle {
          display: flex;
          align-items: center;
          gap: 8px;
          width: 100%;
          box-sizing: border-box;
          /* the chevron lines up with the checkboxes of the rows */
          padding: 8px 10px 8px 9px;
          border: none;
          border-radius: 8px 8px 0 0;
          background: none;
          color: var(--md-sys-color-on-surface);
          font: inherit;
          font-size: 14px;
          font-weight: 500;
          text-align: start;
          cursor: pointer;
        }

        .group-toggle:hover,
        .group-toggle:focus-visible {
          background-color: var(--grampsjs-color-shade-240);
        }

        .group-toggle .count {
          color: var(--grampsjs-text-secondary-color);
          font-weight: 400;
        }

        /* the status icon lines up with the status icons of the rows */
        .chevron {
          margin-right: 5px;
          transition: transform 0.15s;
        }

        .chevron.collapsed {
          transform: rotate(-90deg);
        }

        .hidden-done {
          display: block;
          box-sizing: border-box;
          width: 100%;
          margin-top: 12px;
          padding: 10px;
          border: 1px dashed var(--grampsjs-body-font-color-25);
          border-radius: 10px;
          background: none;
          color: var(--grampsjs-text-secondary-color);
          font: inherit;
          font-size: 14px;
          cursor: pointer;
        }

        .hidden-done:hover,
        .hidden-done:focus-visible {
          color: var(--md-sys-color-primary);
          border-color: var(--md-sys-color-primary);
        }
      `,
    ]
  }

  static get properties() {
    return {
      data: {type: Array},
      loading: {type: Boolean},
      // the number of tasks without filters, -1 while unknown
      total: {type: Number},
      // whether filters for the server apply to the loaded tasks
      _hasServerFilters: {type: Boolean},
      // the users of the tree as [{name, full_name}], and the signed-in user
      users: {type: Array},
      me: {type: Object},
      // the creators of the tasks by handle, or null if unknown
      creators: {type: Object},
      _selectedHandles: {type: Array},
      _statusMenuTask: {type: Object},
      _priorityMenuTask: {type: Object},
      _assigneeMenuTask: {type: Object},
      // rules of the status and priority filters
      _localFilters: {type: Array},
      // counts the tasks of the saved views, see GrampsjsFilters.js
      _viewCounter: {attribute: false},
      // a key of TASK_SORT_ORDERS
      _sortKey: {type: String},
      // the stored settings {view, hideDone, hideDoneDays}
      _settings: {type: Object},
      // whether the hidden done tasks are shown after all
      _showHiddenDone: {type: Boolean},
      // what links to the objects of the linked object filter, by
      // linkedObjectKey, see linkingHandles
      _linked: {type: Object},
    }
  }

  constructor() {
    super()
    this.data = []
    this.loading = false
    this.total = -1
    this._hasServerFilters = false
    this.users = []
    this.me = null
    this.creators = null
    this._selectedHandles = []
    // the task whose status icon opened the status menu
    this._statusMenuTask = null
    this._priorityMenuTask = null
    this._assigneeMenuTask = null
    this._localFilters = []
    this._linked = {}
    // the rules of the other filters, which the loaded tasks match
    this._serverFilters = []
    this._viewCounter = null
    // whether the tasks have been loaded, so that they can be counted
    this._dataLoaded = false
    this._sortKey = loadViewState(TASKS_VIEW).sort ?? DEFAULT_SORT
    if (!(this._sortKey in TASK_SORT_ORDERS)) {
      this._sortKey = DEFAULT_SORT
    }
    this._settings = loadTaskViewSettings()
    this._showHiddenDone = false
    // the filtered and sorted tasks, without the hidden ones
    this._tasks = []
    // the number of hidden done tasks
    this._hiddenDone = 0
    // the groups by status, as [{status, tasks}], if the list is grouped
    this._groups = []
  }

  get _canEdit() {
    return this.appState?.permissions?.canEdit
  }

  // Selected tasks that are no longer listed, e.g. after a filter change or
  // a reload, are deselected
  willUpdate(changed) {
    // the tasks are counted once loaded, and again once the user, the
    // creators or the linked objects are known, which some views filter by
    if (changed.has('data') && changed.get('data') !== undefined) {
      this._dataLoaded = true
    }
    if (
      this._dataLoaded &&
      ['data', 'me', 'creators', '_linked'].some(prop => changed.has(prop))
    ) {
      this._viewCounter = this._newViewCounter()
    }
    if (changed.has('data') || changed.has('_localFilters')) {
      this._fetchLinked(changed.has('data'))
    }
    const props = [
      'data',
      'me',
      'creators',
      '_localFilters',
      '_sortKey',
      '_linked',
      '_settings',
      '_showHiddenDone',
    ]
    if (props.some(prop => changed.has(prop))) {
      const sorted = sortTasks(
        this._filterTasks(this._localFilters),
        this._sortKey,
        this._locale
      )
      const {tasks, hidden} = hideOldDoneTasks(sorted, {
        hide: this._settings.hideDone && !this._showHiddenDone,
        days: this._settings.hideDoneDays,
      })
      this._tasks = tasks
      this._hiddenDone = hidden
      // the page of a task steps through the list in this order
      if (this.data.length > 0) {
        saveTaskOrder(tasks)
      }
      this._groups = this._isGrouped
        ? groupTaskList(tasks, {by: this._sortKey, hiddenDone: hidden})
        : []
      const handles = this._selectableTasks.map(task => task.handle)
      const selected = this._selectedHandles.filter(handle =>
        handles.includes(handle)
      )
      if (selected.length !== this._selectedHandles.length) {
        this._selectedHandles = selected
      }
    }
  }

  // Intl needs `pt-BR` for the app's `pt_BR`
  get _locale() {
    return (this.appState?.i18n?.lang || 'en').replace('_', '-')
  }

  _filterTasks(rules) {
    return filterTasks(this.data, rules, {
      me: this.me,
      creators: this.creators,
      linked: this._linked,
    })
  }

  // Loads what links to the objects of the linked object filter, with one
  // request per object. A reload of the tasks reloads them too.
  async _fetchLinked(reload = false) {
    if (reload && Object.keys(this._linked).length > 0) {
      this._linked = {}
    }
    const known = reload ? {} : this._linked
    const missing = this._localFilters.filter(
      rule => rule.name === 'LinkedObject' && !(linkedObjectKey(rule) in known)
    )
    if (missing.length === 0) {
      return
    }
    const results = await Promise.all(
      missing.map(rule => {
        const [objectType, handle] = rule.values
        return this.appState.apiGet(
          `/api/${objectTypeToEndpoint[objectType]}/${handle}?backlinks=true&extend=citation_list&keys=backlinks,extended`
        )
      })
    )
    const fetched = Object.fromEntries(
      missing.map((rule, i) => [
        linkedObjectKey(rule),
        linkingHandles(results[i]?.data),
      ])
    )
    this._linked = {...this._linked, ...fetched}
  }

  // Counts the loaded tasks for the saved views whose other filters are the
  // ones the tasks were loaded with
  _newViewCounter() {
    const tasks = this.data
    const serverFilters = this._serverFilters
    const options = {me: this.me, creators: this.creators, linked: this._linked}
    return ({filters, localFilters}) =>
      rulesEqual(filters, serverFilters)
        ? filterTasks(tasks, localFilters, options).length
        : null
  }

  // The status, priority and last change entries count the loaded tasks,
  // the assignee and creator entries count them by assignee and creator.
  // The creator section only shows if the backend tells the creators.
  get _filterDefinitions() {
    const _ = (s, ...args) => this._(s, ...args)
    const countOf = rules => this._filterTasks(rules).length
    const selected = this._localFilters
    const locale = this._locale
    return [
      textFilter(_, {label: 'Title', rule: 'MatchesTitleSubstringOf'}),
      withCounts(taskStatusFilter(_), selected, countOf),
      withCounts(taskPriorityFilter(_), selected, countOf),
      taskAssigneeFilter(_, this.data, {
        users: this.users,
        me: this.me,
        selected,
        locale,
      }),
      taskCreatorFilter(_, this.data, this.creators, {selected, locale}),
      tagFilter(_),
      withCounts(taskChangedFilter(_), this._localFilters, countOf),
      taskLinkedFilter(_),
    ].filter(Boolean)
  }

  render() {
    return html`
      <grampsjs-filters
        .appState="${this.appState}"
        .definitions="${this._filterDefinitions}"
        namespace="sources"
        storagekey="${TASKS_VIEW}"
        savedviews
        urlsync
        .sort="${this._sortKey}"
        defaultsort="${DEFAULT_SORT}"
        .layout="${this._settings.view}"
        defaultlayout="${DEFAULT_TASK_VIEW_SETTINGS.view}"
        .viewCounter="${this._viewCounter}"
        .grampsBaseRules="${TASK_GRAMPS_RULES}"
        @filters:changed="${this._handleFiltersChanged}"
      >
        ${this._renderResultCount()} ${this._isBoard ? '' : this._renderSort()}
        <div slot="trailing" class="view-controls">
          ${this._renderHideDoneMenu()}
        </div>
        ${this._renderViewButtons()}
      </grampsjs-filters>
      ${this._isBoard ? this._renderBoard() : this._renderList()}
    `
  }

  get _isBoard() {
    return this._settings.view === 'board'
  }

  // sorted by status or priority, the list shows a group per value
  get _isGrouped() {
    return isGroupedSort(this._sortKey)
  }

  _isCollapsed(key) {
    return this._settings.collapsed.includes(collapseKey(this._sortKey, key))
  }

  // the tasks that select all selects: all but those of collapsed groups
  get _selectableTasks() {
    if (!this._isGrouped) {
      return this._tasks
    }
    return this._groups
      .filter(group => !this._isCollapsed(group.key))
      .flatMap(group => group.tasks)
  }

  _renderList() {
    return html`
      ${this._canEdit ? this._renderBatchToolbar() : ''}
      ${this._tasks.length === 0 && !this.loading && this._hiddenDone === 0
        ? html`<p class="empty">${this._('None')}</p>`
        : html`<div class="tasks-list">
            ${this._isGrouped
              ? html`${this._groups.map(group => this._renderGroup(group))}
                ${this._sortKey === 'status' ? '' : this._renderHiddenDone()}`
              : html`${this._tasks.map(task => this._renderTask(task))}
                ${this._renderHiddenDone()}`}
          </div>`}
      ${this._canEdit
        ? html`${this._renderStatusMenu()} ${this._renderPriorityMenu()}
          ${this._renderAssigneeMenu()}`
        : ''}
    `
  }

  _renderGroup({key, label: untranslated, icon, tasks}) {
    const label = this._(untranslated)
    const collapsed = this._isCollapsed(key)
    // the button that shows hidden done tasks; other groupings have it
    // after their groups
    const hiddenDone = this._sortKey === 'status' && key === 'Done'
    return html`
      <section class="group" aria-label="${label}">
        <h3 class="group-header">
          <button
            class="group-toggle"
            aria-expanded="${!collapsed}"
            @click="${() => this._toggleGroup(key)}"
          >
            <grampsjs-icon
              class="${classMap({chevron: true, collapsed})}"
              path="${mdiChevronDown}"
              color="var(--grampsjs-text-secondary-color)"
              height="20"
              width="20"
            ></grampsjs-icon>
            <grampsjs-icon
              path="${icon.path}"
              color="${icon.color ?? nothing}"
              height="20"
              width="20"
            ></grampsjs-icon>
            <span>${label}</span>
            <span class="count">${tasks.length}</span>
          </button>
        </h3>
        ${collapsed
          ? ''
          : html`${tasks.map(task => this._renderTask(task))}
            ${hiddenDone ? this._renderHiddenDone() : ''}`}
      </section>
    `
  }

  _toggleGroup(key) {
    const {collapsed} = this._settings
    const stored = collapseKey(this._sortKey, key)
    this._updateSettings({
      collapsed: collapsed.includes(stored)
        ? collapsed.filter(k => k !== stored)
        : [...collapsed, stored],
    })
  }

  _renderBoard() {
    return html`
      <grampsjs-task-board
        .appState="${this.appState}"
        .tasks="${this._tasks}"
        .hiddenDone="${this._hiddenDone}"
        .users="${this.users}"
        .creators="${this.creators}"
        @tasks:show-hidden-done="${this._handleShowHiddenDone}"
      ></grampsjs-task-board>
    `
  }

  _renderHiddenDone() {
    if (this._hiddenDone === 0) {
      return ''
    }
    return html`<button
      class="hidden-done"
      @click="${this._handleShowHiddenDone}"
    >
      ${this._('%s older done tasks hidden', this._hiddenDone)} ·
      ${this._('Show')}
    </button>`
  }

  _handleShowHiddenDone(e) {
    e.stopPropagation()
    this._showHiddenDone = true
  }

  _updateSettings(changes) {
    this._settings = {...this._settings, ...changes}
    saveTaskViewSettings(this._settings)
  }

  _renderViewButtons() {
    return html`<grampsjs-toolbar-toggle
      slot="trailing"
      .appState="${this.appState}"
      .options="${[
        {value: 'list', label: 'List view', icon: mdiViewList},
        {value: 'board', label: 'Board view', icon: mdiViewColumnOutline},
      ]}"
      value="${this._settings.view}"
      @toolbar-toggle:select="${e =>
        this._updateSettings({view: e.detail.value})}"
    ></grampsjs-toolbar-toggle>`
  }

  // a menu with the choice to show all done tasks or to hide those done
  // for a number of days
  _renderHideDoneMenu() {
    const {hideDone, hideDoneDays} = this._settings
    const items = [
      {label: this._('Show all done tasks'), hide: false, days: hideDoneDays},
      ...HIDE_DONE_DAYS.map(days => ({
        label: this._('Hide done tasks after %s days', days),
        hide: true,
        days,
      })),
    ]
    const isSelected = item =>
      item.hide === hideDone && (!hideDone || item.days === hideDoneDays)
    return html`
      <div class="menu-anchor">
        <md-icon-button
          id="hide-done-btn"
          aria-label="${this._('Hide done tasks')}"
          @click="${() => {
            const menu = this.renderRoot.getElementById('hide-done-menu')
            menu.open = !menu.open
          }}"
        >
          <grampsjs-icon
            path="${mdiEyeOffOutline}"
            color="${hideDone
              ? 'var(--grampsjs-color-icon-selected)'
              : 'var(--grampsjs-color-icon-default)'}"
          ></grampsjs-icon>
        </md-icon-button>
        <grampsjs-tooltip for="hide-done-btn" .appState="${this.appState}"
          >${this._('Hide done tasks')}</grampsjs-tooltip
        >
        <md-menu id="hide-done-menu" anchor="hide-done-btn" positioning="fixed">
          ${items.map(
            item => html`
              <md-menu-item
                @click="${() => {
                  this._showHiddenDone = false
                  this._updateSettings({
                    hideDone: item.hide,
                    hideDoneDays: item.days,
                  })
                }}"
              >
                <div slot="headline">${item.label}</div>
                ${isSelected(item)
                  ? html`<grampsjs-icon
                      slot="end"
                      path="${mdiCheck}"
                      color="var(--md-sys-color-primary)"
                      height="20"
                      width="20"
                    ></grampsjs-icon>`
                  : ''}
              </md-menu-item>
            `
          )}
        </md-menu>
      </div>
    `
  }

  _renderSort() {
    return html`<grampsjs-toolbar-menu
      slot="trailing"
      class="sort-menu"
      .appState="${this.appState}"
      icon="${mdiSort}"
      label="${this._(TASK_SORT_ORDERS[this._sortKey]?.label ?? '')}"
      heading="${this._('Sort by')}"
      ?dot="${this._sortKey !== DEFAULT_SORT}"
      .items="${Object.entries(TASK_SORT_ORDERS).map(([key, {label}]) => ({
        value: key,
        label: this._(label),
        selected: key === this._sortKey,
      }))}"
      @toolbar-menu:select="${e => {
        this._sortKey = e.detail.value
        saveViewState(TASKS_VIEW, {sort: this._sortKey})
      }}"
    ></grampsjs-toolbar-menu>`
  }

  // Puts the filters into the URL again once the list is shown again
  syncUrl() {
    this.renderRoot?.querySelector('grampsjs-filters')?.syncUrl()
  }

  // The status and priority filters apply here, and the sort order and
  // layout of a selected view; the event goes on to the view, which loads
  // the tasks for the other filters
  _handleFiltersChanged(e) {
    const {sort} = e.detail
    if (sort in TASK_SORT_ORDERS && sort !== this._sortKey) {
      this._sortKey = sort
      saveViewState(TASKS_VIEW, {sort})
    }
    // a selected view brings its layout, list or board
    const {layout} = e.detail
    if (['list', 'board'].includes(layout) && layout !== this._settings.view) {
      this._updateSettings({view: layout})
    }
    this._localFilters = e.detail.localFilters ?? []
    this._serverFilters = e.detail.filters ?? []
    this._hasServerFilters = (e.detail.filters ?? []).length > 0
  }

  // "18 of 505" while filters apply
  _renderResultCount() {
    const isFiltered = this._hasServerFilters || this._localFilters.length > 0
    const label =
      isFiltered && !this.loading
        ? resultCountLabel(
            s => this._(s),
            this._tasks.length,
            this.total,
            this.appState?.i18n?.lang || 'en'
          )
        : ''
    return label
      ? html`<span slot="count" class="result-count" aria-live="polite"
          >${label}</span
        >`
      : nothing
  }

  get _statusItems() {
    return TASK_STATUSES.map(status => ({
      label: status,
      value: status,
      icon: statusIcon(status, {solid: true}),
    }))
  }

  get _priorityItems() {
    return TASK_PRIORITIES.map(priority => ({
      ...priority,
      icon: PRIORITY_ICONS[priority.label],
    }))
  }

  // the menu of the priority icons of the rows, which sets one task's
  // priority
  _renderPriorityMenu() {
    return html`
      <md-menu
        id="row-priority-menu"
        positioning="fixed"
        @closed="${() => {
          this._priorityMenuTask = null
        }}"
      >
        ${this._renderMenuItems(this._priorityItems, value =>
          this._setPriority(this._priorityMenuTask, value)
        )}
      </md-menu>
    `
  }

  _openPriorityMenu(e, task) {
    const menu = this.renderRoot.getElementById('row-priority-menu')
    this._priorityMenuTask = task
    menu.anchorElement = e.currentTarget
    menu.open = true
  }

  _setPriority(task, value) {
    if (task && value !== taskAttribute(task, 'Priority')) {
      fireEvent(this, 'tasks:update-attribute', {
        objects: [task],
        key: 'Priority',
        value,
      })
    }
  }

  // the menu of the status icons of the rows, which sets one task's status
  _renderStatusMenu() {
    return html`
      <md-menu
        id="row-status-menu"
        positioning="fixed"
        @closed="${() => {
          this._statusMenuTask = null
        }}"
      >
        ${this._renderMenuItems(this._statusItems, value =>
          this._setStatus(this._statusMenuTask, value)
        )}
      </md-menu>
    `
  }

  // the users to assign, and "Unassigned", which removes the assignee
  get _assigneeItems() {
    return assigneeMenuItems(this.users, this._locale)
  }

  // the menu of the assignee avatars of the rows, which sets one task's
  // assignee
  _renderAssigneeMenu() {
    return html`
      <md-menu
        id="row-assignee-menu"
        positioning="fixed"
        @closed="${() => {
          this._assigneeMenuTask = null
        }}"
      >
        ${this._renderMenuItems(this._assigneeItems, value =>
          this._setAssignee(this._assigneeMenuTask, value)
        )}
      </md-menu>
    `
  }

  _openAssigneeMenu(e, task) {
    const menu = this.renderRoot.getElementById('row-assignee-menu')
    this._assigneeMenuTask = task
    menu.anchorElement = e.currentTarget
    menu.open = true
  }

  _setAssignee(task, value) {
    if (task && value !== taskAssignee(task)) {
      fireEvent(this, 'tasks:update-attribute', {
        objects: [task],
        key: ASSIGNEE,
        value,
      })
    }
  }

  // The avatar of the assignee; for editors a button that opens the
  // assignee menu, with a faint person icon for tasks without assignee
  _renderAssignee(task) {
    const people = assigneePeople(task, this.users)
    if (!this._canEdit) {
      return people.length > 0
        ? html`<grampsjs-assignee-avatars
            .appState="${this.appState}"
            .people="${people}"
          ></grampsjs-assignee-avatars>`
        : ''
    }
    const id = `assignee-icon-${task.handle}`
    const tooltip =
      people.length > 0
        ? `${this._('Assignee')}: ${people[0].label}`
        : this._('Set Assignee')
    return html`
      <span class="assignee-label">
        <md-icon-button
          id="${id}"
          aria-label="${tooltip}"
          @click="${e => this._openAssigneeMenu(e, task)}"
        >
          ${people.length > 0
            ? html`<grampsjs-assignee-avatars
                no-tooltip
                .appState="${this.appState}"
                .people="${people}"
              ></grampsjs-assignee-avatars>`
            : html`<grampsjs-icon
                path="${mdiAccountOutline}"
                color="var(--grampsjs-body-font-color-38)"
                height="20"
                width="20"
              ></grampsjs-icon>`}
        </md-icon-button>
        <grampsjs-tooltip for="${id}" .appState="${this.appState}"
          >${tooltip}</grampsjs-tooltip
        >
      </span>
    `
  }

  // items are {label, value} with an `icon` {path, color} or the user name
  // of an `avatar`; `raw` labels are not translated
  _renderMenuItems(items, onSelect) {
    return items.map(
      item => html`
        <md-menu-item @click="${() => onSelect(item.value)}">
          ${item.icon
            ? html`<grampsjs-icon
                slot="start"
                path="${item.icon.path}"
                color="${item.icon.color ?? nothing}"
                height="20"
                width="20"
              ></grampsjs-icon>`
            : ''}
          ${item.avatar
            ? html`<grampsjs-assignee-avatars
                slot="start"
                no-tooltip
                .appState="${this.appState}"
                .people="${[item.avatar]}"
              ></grampsjs-assignee-avatars>`
            : ''}
          <div slot="headline">
            ${item.raw ? item.label : this._(item.label)}
          </div>
        </md-menu-item>
      `
    )
  }

  _renderBatchToolbar() {
    const count = this._selectedHandles.length
    const total = this._selectableTasks.length
    return html`
      <div class="batch-toolbar">
        <span class="selection-count">
          <md-checkbox
            ?checked="${count > 0 && count === total}"
            ?indeterminate="${count > 0 && count < total}"
            aria-label="${this._('_Select All')}"
            @change="${this._handleSelectAll}"
          ></md-checkbox>
          <span>${this._('%s selected', count)}</span>
        </span>
        <div class="batch-actions">
          ${this._renderActionMenu(
            'prio',
            this._('Set Priority'),
            this._priorityItems,
            'Priority'
          )}
          ${this._renderActionMenu(
            'status',
            this._('Set Status'),
            this._statusItems,
            'Status'
          )}
          ${this._renderActionMenu(
            'assignee',
            this._('Set Assignee'),
            this._assigneeItems,
            ASSIGNEE
          )}
        </div>
      </div>
    `
  }

  _renderActionMenu(id, label, items, attribute) {
    return html`
      <div class="menu-anchor">
        <md-outlined-button
          id="${id}-btn"
          ?disabled="${this._selectedHandles.length === 0}"
          @click="${() => {
            this.renderRoot.getElementById(`${id}-menu`).open = true
          }}"
          >${label}</md-outlined-button
        >
        <md-menu id="${id}-menu" anchor="${id}-btn">
          ${this._renderMenuItems(items, value =>
            this._updateAttribute(attribute, value)
          )}
        </md-menu>
      </div>
    `
  }

  _renderTask(task) {
    const status = taskAttribute(task, 'Status')
    const selected = this._selectedHandles.includes(task.handle)
    const others = visibleTaskTags(task)
    const content = html`
      <div class="item-content">
        <div class="status-icon">${this._renderStatus(status, task)}</div>
        <div class="title">
          <a
            class="${classMap({
              'title-link': true,
              strike: status === 'Done',
            })}"
            href="/task/${task.gramps_id}"
            >${task.title}</a
          >
          <grampsjs-tag-chips dense .data="${others}"></grampsjs-tag-chips>
          ${this._renderAge(task, 'age-narrow')}
        </div>
      </div>
      <div class="task-meta">
        ${this._renderAge(task, 'age-wide')} ${this._renderAssignee(task)}
        <span class="prio-icon"
          >${this._priorityIcon(taskAttribute(task, 'Priority'), task)}</span
        >
      </div>
    `
    // the title link is the keyboard target, so the row needs no key handler
    // eslint-disable-next-line lit-a11y/click-events-have-key-events
    return html`<div
      class="${classMap({'task-item': true, selected})}"
      @click="${e => this._handleRowClick(e, task)}"
    >
      ${this._canEdit
        ? html`<md-checkbox
            ?checked="${selected}"
            aria-label="${task.title}"
            @change="${() => this._toggleSelected(task.handle)}"
          ></md-checkbox>`
        : ''}
      ${content}
    </div>`
  }

  // how long ago the task was done or last changed; its tooltip has who
  // created the task and the exact time, so the rows don't wrap
  _renderAge(task, cls) {
    const label = taskAgeLabel(task)
    if (!label) {
      return ''
    }
    const lang = this.appState?.i18n?.lang || 'en'
    const user = taskCreator(task, this.creators)
    const details = [
      user ? this._('created by %s', user.full_name || user.name) : '',
      new Date(task.change * 1000).toLocaleString(lang.replace('_', '-')),
    ].filter(Boolean)
    return html`<span class="age ${cls}" title="${details.join(' · ')}"
      >${this._(label, prettyTimeDiffTimestamp(task.change, lang))}</span
    >`
  }

  // for editors, the status icon opens the status menu
  _renderStatus(status, task) {
    const id = `status-icon-${task.handle}`
    const icon = statusIcon(status)
    const iconHtml = html`<grampsjs-icon
      path="${icon.path}"
      color="${icon.color ?? nothing}"
      id="${this._canEdit ? nothing : id}"
      height="20"
      width="20"
    ></grampsjs-icon>`
    return html`
      ${this._canEdit
        ? html`<md-icon-button
            id="${id}"
            aria-label="${this._('Set Status')}"
            @click="${e => this._openStatusMenu(e, task)}"
            >${iconHtml}</md-icon-button
          >`
        : iconHtml}
      <grampsjs-tooltip for="${id}" .appState="${this.appState}"
        >${this._(status ?? '')}</grampsjs-tooltip
      >
    `
  }

  _openStatusMenu(e, task) {
    const menu = this.renderRoot.getElementById('row-status-menu')
    this._statusMenuTask = task
    menu.anchorElement = e.currentTarget
    menu.open = true
  }

  _setStatus(task, value) {
    if (task && value !== taskAttribute(task, 'Status')) {
      fireEvent(this, 'tasks:update-attribute', {
        objects: [task],
        key: 'Status',
        value,
      })
    }
  }

  // for editors, the priority icon opens the priority menu; a task without
  // a priority shows a faint flag there
  _priorityIcon(priority, task) {
    const label = priorityLabel(priority)
    if (!label && !this._canEdit) {
      return ''
    }
    const id = `priority-icon-${task.handle}`
    const icon = label
      ? PRIORITY_ICONS[label]
      : {path: mdiFlagOutline, color: 'var(--grampsjs-body-font-color-38)'}
    const iconHtml = html`<grampsjs-icon
      path="${icon.path}"
      color="${icon.color ?? nothing}"
      id="${this._canEdit ? nothing : id}"
      height="20"
      width="20"
    ></grampsjs-icon>`
    const tooltip = label
      ? `${this._('Priority')}: ${this._(label)}`
      : this._('Set Priority')
    return html`
      <span class="priority-label">
        ${this._canEdit
          ? html`<md-icon-button
              id="${id}"
              aria-label="${tooltip}"
              @click="${e => this._openPriorityMenu(e, task)}"
              >${iconHtml}</md-icon-button
            >`
          : iconHtml}
        <grampsjs-tooltip for="${id}" .appState="${this.appState}"
          >${tooltip}</grampsjs-tooltip
        >
      </span>
    `
  }

  // clicks on the title link, the checkbox and the status button are left
  // to them
  _handleRowClick(e, task) {
    const path = e.composedPath()
    const inRow = path.slice(0, path.indexOf(e.currentTarget))
    const controls = ['A', 'MD-CHECKBOX', 'MD-ICON-BUTTON']
    if (inRow.some(node => controls.includes(node.tagName))) {
      return
    }
    fireEvent(this, 'nav', {path: `task/${task.gramps_id}`})
  }

  _toggleSelected(handle) {
    this._selectedHandles = this._selectedHandles.includes(handle)
      ? this._selectedHandles.filter(h => h !== handle)
      : [...this._selectedHandles, handle]
  }

  _handleSelectAll() {
    this._selectedHandles =
      this._selectedHandles.length === this._selectableTasks.length
        ? []
        : this._selectableTasks.map(task => task.handle)
  }

  // Each update sends the whole task, so a second action before the list
  // reloads would undo the first; clearing the selection prevents that
  _updateAttribute(key, value) {
    const objects = this.data.filter(task =>
      this._selectedHandles.includes(task.handle)
    )
    this._selectedHandles = []
    fireEvent(this, 'tasks:update-attribute', {objects, key, value})
  }
}

window.customElements.define('grampsjs-tasks', GrampsjsTasks)
