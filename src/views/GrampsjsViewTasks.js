import {css, html} from 'lit'
import {mdiPlus} from '@mdi/js'

import '@material/web/fab/fab.js'
import {GrampsjsView} from './GrampsjsView.js'
import '../components/GrampsjsTasks.js'
import '../components/GrampsjsIcon.js'
import {GrampsjsStaleDataMixin} from '../mixins/GrampsjsStaleDataMixin.js'

import {fireEvent, toWritableObject} from '../util.js'
import {rulesEqual} from '../filterDefinitions.js'
import {fetchTaskUsers} from '../taskAssignee.js'
import {fetchTaskCreators} from '../taskCreators.js'

export class GrampsjsViewTasks extends GrampsjsStaleDataMixin(GrampsjsView) {
  static get styles() {
    return [
      super.styles,
      css`
        md-fab {
          position: fixed;
          bottom: 32px;
          right: 32px;
        }
      `,
    ]
  }

  static get properties() {
    return {
      _data: {type: Array},
      _filters: {type: Array},
      // the number of tasks without filters, -1 while unknown
      _unfilteredCount: {type: Number},
      _users: {type: Array},
      _me: {type: Object},
      _creators: {type: Object},
    }
  }

  constructor() {
    super()
    this._data = []
    this._filters = []
    this._unfilteredCount = -1
    this._users = []
    this._me = null
    this._creators = null
    // whether the users have been requested
    this._usersRequested = false
    // whether the creators have been requested with the permission to see
    // the change history
    this._creatorsRequested = false
    // URI of the latest request of the task list
    this._latestUri = ''
  }

  render() {
    return html`
      <grampsjs-tasks
        .appState="${this.appState}"
        .data="${this._data}"
        total="${this._unfilteredCount}"
        .users="${this._users}"
        .me="${this._me}"
        .creators="${this._creators}"
        ?loading="${this.loading}"
        @tasks:update-attribute="${this._handleUpdateAttribute}"
        @filters:changed="${this._handleFiltersChanged}"
      ></grampsjs-tasks>

      ${this.appState.permissions.canAdd ? this.renderFab() : ''}
    `
  }

  renderFab() {
    return html`
      <md-fab variant="primary" @click=${this._handleClickAdd}>
        <grampsjs-icon
          slot="icon"
          .path="${mdiPlus}"
          color="currentColor"
        ></grampsjs-icon>
      </md-fab>
    `
  }

  // a link to the tasks has no filters in its URL
  update(changed) {
    super.update(changed)
    if (changed.has('active') && this.active) {
      this.renderRoot.querySelector('grampsjs-tasks')?.syncUrl()
    }
  }

  // On a hard load of the page, the permissions may arrive after the tasks
  // were requested, without the creators
  willUpdate(changed) {
    super.willUpdate(changed)
    if (
      changed.has('appState') &&
      this._latestUri &&
      !this._creatorsRequested &&
      this._canViewHistory
    ) {
      this._fetchCreators()
    }
  }

  get _canViewHistory() {
    return this.appState?.permissions?.canViewPrivate === true
  }

  // Loads the creators of the tasks once more, e.g. once the permissions
  // are known
  async _fetchCreators() {
    this._creatorsRequested = true
    const uri = this._latestUri
    const creators = await fetchTaskCreators(this.appState)
    if (uri === this._latestUri && creators !== null) {
      this._creators = creators
    }
  }

  _handleClickAdd() {
    fireEvent(this, 'nav', {path: 'new_task'})
  }

  async _fetchData() {
    this.loading = true
    const rules = {
      rules: [
        {
          name: 'HasTag',
          values: ['ToDo'],
        },
        ...this._filters,
      ],
    }
    const uri = `/api/sources/?rules=${encodeURIComponent(
      JSON.stringify(rules)
    )}&locale=${
      this.appState.i18n.lang || 'en'
    }&sort=-gramps_id&extend=tag_list`
    this._latestUri = uri
    const isFiltered = this._filters.length > 0
    if (isFiltered && this._unfilteredCount < 0) {
      this._fetchUnfilteredCount()
    }
    this._fetchUsers()
    // the creators of all tasks come with one request, next to the tasks
    this._creatorsRequested = this._canViewHistory
    const [data, creators] = await Promise.all([
      this.appState.apiGet(uri),
      fetchTaskCreators(this.appState),
    ])
    // a later request has replaced this one
    if (uri !== this._latestUri) {
      return
    }
    this._creators = creators
    this.loading = false
    if ('data' in data) {
      this.error = false
      this._data = data.data
      if (!isFiltered) {
        this._unfilteredCount = data.data.length
      }
    }
    if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
    }
  }

  // the users to assign tasks to, once per view
  async _fetchUsers() {
    if (this._usersRequested) {
      return
    }
    this._usersRequested = true
    const {users, me} = await fetchTaskUsers(this.appState)
    this._users = users
    this._me = me
  }

  // Updates the tasks one after another and reports the first failure. An
  // empty value removes the attribute; tasks that have the value already
  // are left as they are.
  async _handleUpdateAttribute(event) {
    const {objects, key, value} = event.detail
    let error = ''
    for (const object of objects) {
      const old = object.attribute_list?.find(att => att.type === key)?.value
      if ((old ?? '') === value) {
        // eslint-disable-next-line no-continue
        continue
      }
      const rest = toWritableObject(object)
      rest.attribute_list = [
        ...rest.attribute_list.filter(att => att.type !== key),
        ...(value ? [{_class: 'SrcAttribute', type: key, value}] : []),
      ]
      // eslint-disable-next-line no-await-in-loop
      const result = await this.appState.apiPut(
        `/api/sources/${object.handle}`,
        rest,
        {dbChanged: false}
      )
      if ('error' in result && !error) {
        error = result.error
      }
    }
    fireEvent(this, 'db:changed')
    if (error) {
      fireEvent(this, 'grampsjs:error', {message: error})
    }
  }

  // the list filters the status and priority itself, so only a change of
  // the other filters needs a new request
  _handleFiltersChanged(e) {
    e.stopPropagation()
    if (rulesEqual(e.detail.filters, this._filters)) {
      return
    }
    this._filters = e.detail.filters
    this._fetchData()
  }

  _onLangChanged() {
    this._fetchData()
  }

  handleUpdateStaleData() {
    this._unfilteredCount = -1
    this._fetchData()
  }

  // The number of all tasks, from the total count of a request for one
  async _fetchUnfilteredCount() {
    const rules = {rules: [{name: 'HasTag', values: ['ToDo']}]}
    const data = await this.appState.apiGet(
      `/api/sources/?keys=handle&page=1&pagesize=1&rules=${encodeURIComponent(
        JSON.stringify(rules)
      )}`
    )
    const count = Number(data?.total_count)
    if ('data' in data && !Number.isNaN(count)) {
      this._unfilteredCount = count
    }
  }
}

window.customElements.define('grampsjs-view-tasks', GrampsjsViewTasks)
