/*
  改造材料检查 —— 主界面

  表格布局仿照「资源小偷 Pro」：flex 行 + 固定列宽 + 横向滚动，
  每个材料一列、带图标。
  每行可选「目标形态」，可标记「不改造」（持久化保存，不计入统计）。
*/
import React, { Component } from 'react'
import path from 'path'
import { Nav, NavItem } from 'react-bootstrap'
import { MaterialIcon as PoiMaterialIcon, SlotitemIcon } from 'views/components/etc/icon'

import { readState, snapshotSignature } from '../src/env'
import { buildReport, selectView } from '../src/model'
import { getExtraCosts } from '../src/extra-costs'
import { getWikiData, saveWikiData, setWikiData } from '../src/kcwiki'
import { fetchLatestWikiRevision, fetchWikiSnapshot } from '../src/kcwiki-update'
import { loadState, saveState } from '../src/storage'

const CATEGORY_ORDER = ['resource', 'item', 'equipment']
const CATEGORY_LABELS = { resource: '资源', item: '道具', equipment: '装备' }
const CATEGORY_RANK = new Map(CATEGORY_ORDER.map((key, index) => [key, index]))

const COLUMN_ORDER = [
  // 资源
  'ammo',
  'steel',
  'devMat',
  'instantBuild',
  'screw',
  // 道具
  'blueprint',
  'catapult',
  'report',
  'aviationMat',
  'armsMat',
  'gunMat',
  'tech',
  'arsenal',
  // 装备（新型高温高压缶）
  'boiler',
]
const COLUMN_RANK = new Map(COLUMN_ORDER.map((key, index) => [key, index]))

// 表头与数据行共用同一份网格列宽，确保列线严格对齐
// 固定列：操作 / 舰娘 / 目标形态 / 等级 / 状态（舰娘列宽按当前列表最长名字动态计算）
const MAT_COL_MIN_WIDTH = 100
// 汇总表：类别 64 + 材料固定 236（最长装备名单行可容纳）+ 三个数字列各 112
const SUMMARY_COLUMNS = '64px 236px 112px 112px 112px'
const SUMMARY_WIDTH = 64 + 236 + 112 * 3

// 估算文本宽度（px）：中日韩字符按字号计，其余按约 0.62 倍字号
const textWidth = (text, fontSize) => {
  let width = 0
  for (const ch of String(text == null ? '' : text)) {
    const code = ch.codePointAt(0)
    width += code >= 0x2e80 ? fontSize : fontSize * 0.62
  }
  return width
}

const materialColumnWidth = (label) =>
  Math.max(MAT_COL_MIN_WIDTH, Math.ceil(textWidth(label, 11)) + 24)

// 表头一律显示材料全名
const COLUMN_META = {
  ammo: { label: '弹药', fullName: '弹药', group: 'resource', icon: { type: 'material', materialId: 2 } },
  steel: { label: '钢材', fullName: '钢材', group: 'resource', icon: { type: 'material', materialId: 3 } },
  blueprint: { label: '改装设计图', fullName: '改装设计图', group: 'item', icon: { type: 'image', file: 'item-58.png' } },
  catapult: { label: '试制甲板用弹射器', fullName: '试制甲板用弹射器', group: 'item', icon: { type: 'image', file: 'item-65.png' } },
  report: { label: '战斗详报', fullName: '战斗详报', group: 'item', icon: { type: 'image', file: 'item-78.png' } },
  aviationMat: { label: '新型航空兵装资材', fullName: '新型航空兵装资材', group: 'item', icon: { type: 'image', file: 'item-77.png' } },
  armsMat: { label: '新型兵装资材', fullName: '新型兵装资材', group: 'item', icon: { type: 'image', file: 'item-94.png' } },
  gunMat: { label: '新型火炮兵装资材', fullName: '新型火炮兵装资材', group: 'item', icon: { type: 'image', file: 'item-75.png' } },
  tech: { label: '海外舰最新技术', fullName: '海外舰最新技术', group: 'item', icon: { type: 'image', file: 'item-100.png' } },
  boiler: { label: '新型高温高压缶', fullName: '新型高温高压缶', group: 'equipment', icon: { type: 'equip', equipId: 87 } },
  devMat: { label: '开发资材', fullName: '开发资材', group: 'resource', icon: { type: 'image', file: 'item-3.png' } },
  instantBuild: { label: '高速建造材', fullName: '高速建造材', group: 'resource', icon: { type: 'image', file: 'item-2.png' } },
  screw: { label: '改修资材', fullName: '改修资材', group: 'resource', icon: { type: 'image', file: 'item-4.png' } },
  arsenal: { label: '工厂资源', fullName: '工厂资源', group: 'item', icon: { type: 'image', file: 'item-104.png' } },
}

const assetUrl = (file) => {
  const full = path.join(__dirname, '..', 'assets', 'material-icons', file).replace(/\\/g, '/')
  return full.startsWith('/') ? `file://${full}` : `file:///${full}`
}

const equipmentLabel = (name, starMin) => {
  const base = String(name || '').replace(/\(★[^)]*\)$/, '')
  if (!starMin) return base
  return starMin >= 10 ? `${base}★MAX` : `${base}★+${starMin}`
}

const columnFromItem = (item) => {
  if (item.kind === 'equipment') {
    return {
      key: item.key,
      name: item.name,
      kind: 'equipment',
      group: 'equipment',
      equipId: item.equipId,
      starMin: item.starMin,
      label: equipmentLabel(item.name, item.starMin),
      icon: { type: 'equip', equipId: item.equipId },
    }
  }
  const meta = COLUMN_META[item.key] || {
    label: item.name,
    fullName: item.name,
    group: item.category || 'item',
    icon: null,
  }
  return {
    key: item.key,
    name: meta.fullName,
    kind: 'material',
    group: meta.group || item.category || 'item',
    label: meta.label,
    icon: meta.icon,
  }
}

const columnRank = (column) => {
  const cat = CATEGORY_RANK.has(column.group) ? CATEGORY_RANK.get(column.group) : 1
  if (column.kind === 'equipment') {
    return cat * 10000 + 500 + (column.equipId || 0) * 10 + (column.starMin || 0)
  }
  return cat * 10000 + (COLUMN_RANK.has(column.key) ? COLUMN_RANK.get(column.key) : 500)
}

const buildColumns = (candidates) => {
  const map = new Map()
  for (const candidate of candidates) {
    for (const item of candidate.items) {
      if (!map.has(item.key)) map.set(item.key, columnFromItem(item))
    }
  }
  return [...map.values()]
    .sort(
      (a, b) => columnRank(a) - columnRank(b) || String(a.name).localeCompare(String(b.name))
    )
    .map((column) => ({ ...column, width: materialColumnWidth(column.label) }))
}

const ColumnIcon = ({ column, equipIconIds }) => {
  const icon = column && column.icon
  if (!icon) return null
  if (icon.type === 'material') {
    return <PoiMaterialIcon materialId={icon.materialId} className="rmc-col-icon" alt={column.label} />
  }
  if (icon.type === 'equip') {
    const iconId = (equipIconIds && equipIconIds[String(icon.equipId)]) || 0
    return <SlotitemIcon slotitemId={iconId} className="rmc-col-icon" alt={column.label} />
  }
  return <img className="rmc-col-icon" src={assetUrl(icon.file)} alt={column.label} />
}

const badgeOf = (candidate) => {
  if (!candidate.ready) {
    return {
      cls: 'waiting',
      text: `还差 ${Math.max(0, candidate.afterLv - candidate.level)} 级`,
    }
  }
  if (candidate.status === 'ok') return { cls: 'ok', text: '材料齐全' }
  if (candidate.status === 'short') return { cls: 'short', text: `缺 ${candidate.shortageTypes} 项` }
  return { cls: 'unknown', text: '库存未读取' }
}

const MaterialCell = ({ column, item }) => {
  if (!item) {
    return <div className="rmc-cell rmc-mat-col rmc-mat-zero">-</div>
  }
  const short = item.shortage != null && item.shortage > 0
  const unknown = item.owned == null
  const title = `${column.name}：需 ${item.count}，${
    unknown ? '现有未知' : `现有 ${item.owned}`
  }${short ? `，缺 ${item.shortage}` : ''}`
  return (
    <div className={`rmc-cell rmc-mat-col${short ? ' rmc-mat-short' : ''}`} title={title}>
      <span className="rmc-mat-line">{`需 ${item.count}`}</span>
      <span
        className={`rmc-mat-line rmc-mat-have ${
          unknown ? 'rmc-muted' : short ? 'rmc-red' : 'rmc-green'
        }`}
      >
        {unknown ? '?' : short ? `缺 ${item.shortage}` : `有 ${item.owned}`}
      </span>
    </div>
  )
}

class RemodelCheck extends Component {
  constructor(props) {
    super(props)
    this.state = {
      report: null,
      theme: 'rmc-dark',
      tab: 'ships',
      filter: 'all',
      query: '',
      includeConversions: false,
      showMarked: false,
      showColumnPanel: false,
      marked: new Set(),
      targets: {},
      hiddenColumns: new Set(),
      wikiChecking: false,
      wikiStatus: '',
      wikiDetail: '',
    }
    this.signature = ''
    this.admiralId = null
    this.extra = null
    this.wiki = null
    this.timer = null
    this.checkTimer = null
    this.statusTimer = null
  }

  componentDidMount() {
    this.extra = getExtraCosts()
    this.wiki = getWikiData()
    this.refresh()
    this.timer = setInterval(this.check, 1000)
    // 启动后自动检查舰娘百科是否有新改造数据（不阻塞界面）
    this.checkTimer = setTimeout(() => this.checkWikiUpdate(false), 1200)
  }

  componentWillUnmount() {
    if (this.timer) clearInterval(this.timer)
    if (this.checkTimer) clearTimeout(this.checkTimer)
    if (this.statusTimer) clearTimeout(this.statusTimer)
    this.timer = null
    this.checkTimer = null
    this.statusTimer = null
  }

  setWikiStatus = (status, detail = '') => {
    if (this.statusTimer) {
      clearTimeout(this.statusTimer)
      this.statusTimer = null
    }
    this.setState({ wikiStatus: status, wikiDetail: detail })
    if (status === 'latest' || status === 'updated') {
      this.statusTimer = setTimeout(() => {
        this.statusTimer = null
        this.setState({ wikiStatus: '', wikiDetail: '' })
      }, 6000)
    }
  }

  checkWikiUpdate = async () => {
    if (this.state.wikiChecking) return
    this.setState({ wikiChecking: true })
    this.setWikiStatus('checking', '正在连接舰娘百科…')
    try {
      const latest = await fetchLatestWikiRevision()
      const current = this.wiki || getWikiData()
      if (current.revision && current.revision === latest.revision) {
        this.checkTimer = null
        this.setState({ wikiChecking: false })
        this.setWikiStatus('latest', `快照 ${current.fetchedAt || ''} · 与舰娘百科一致`)
        return
      }
      const snapshot = await fetchWikiSnapshot(latest)
      const changed = JSON.stringify(current.forms || {}) !== JSON.stringify(snapshot.forms)
      let saveError = null
      try {
        saveWikiData(snapshot)
      } catch (error) {
        saveError = (error && error.message) || String(error)
      }
      this.wiki = setWikiData(snapshot)
      this.refresh()
      this.setState({ wikiChecking: false })
      if (saveError) {
        this.setWikiStatus('error', `已载入新数据，但写入文件失败：${saveError}`)
      } else if (changed) {
        this.setWikiStatus(
          'updated',
          `已更新 ${Object.keys(snapshot.forms).length} 个形态 · 快照 ${snapshot.fetchedAt}`
        )
      } else {
        this.setWikiStatus('latest', `内容与舰娘百科一致 · 快照 ${snapshot.fetchedAt}`)
      }
    } catch (error) {
      this.setState({ wikiChecking: false })
      this.setWikiStatus('error', (error && error.message) || '网络请求失败')
    }
  }

  check = () => {
    const state = readState()
    if (snapshotSignature(state) === this.signature) return
    this.refresh()
  }

  refresh = () => {
    const state = readState()
    if (!this.extra) this.extra = getExtraCosts()
    if (!this.wiki) this.wiki = getWikiData()
    const admiralId = state.admiralId == null ? '' : String(state.admiralId)
    const nextState = {
      report: buildReport(state, this.extra, this.wiki),
      theme: state.theme === 'light' ? 'rmc-light' : 'rmc-dark',
    }
    if (admiralId !== this.admiralId) {
      this.admiralId = admiralId
      const saved = loadState(admiralId)
      nextState.marked = new Set(saved.marked.map(String))
      nextState.targets = saved.targets
      nextState.hiddenColumns = new Set((saved.hiddenColumns || []).map(String))
    }
    this.signature = snapshotSignature(state)
    this.setState(nextState)
  }

  persist = (marked, targets, hiddenColumns) => {
    saveState(this.admiralId || '', {
      marked: [...marked],
      targets,
      hiddenColumns: [...(hiddenColumns || new Set())],
    })
  }

  markNotRemodel = (instanceId) => {
    const next = new Set(this.state.marked)
    next.add(String(instanceId))
    this.persist(next, this.state.targets, this.state.hiddenColumns)
    this.setState({ marked: next })
  }

  unmarkNotRemodel = (instanceId) => {
    const next = new Set(this.state.marked)
    next.delete(String(instanceId))
    this.persist(next, this.state.targets, this.state.hiddenColumns)
    this.setState({ marked: next })
  }

  changeTarget = (instanceId, targetId) => {
    const targets = {
      ...this.state.targets,
      [String(instanceId)]: Number(targetId),
    }
    this.persist(this.state.marked, targets, this.state.hiddenColumns)
    this.setState({ targets })
  }

  toggleColumn = (key) => {
    const next = new Set(this.state.hiddenColumns)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    this.persist(this.state.marked, this.state.targets, next)
    this.setState({ hiddenColumns: next })
  }

  showAllColumns = () => {
    const next = new Set()
    this.persist(this.state.marked, this.state.targets, next)
    this.setState({ hiddenColumns: next })
  }

  matchesQuery = (candidate) => {
    const q = String(this.state.query || '').trim().toLowerCase()
    if (!q) return true
    return (
      String(candidate.name).toLowerCase().includes(q) ||
      String(candidate.nextName).toLowerCase().includes(q) ||
      String(candidate.stypeName || '').toLowerCase().includes(q) ||
      String(candidate.nextStypeName || '').toLowerCase().includes(q) ||
      String(candidate.instanceId).includes(q)
    )
  }

  renderShipTab = (view, waitingTab) => {
    const { filter, showMarked, marked, hiddenColumns, showColumnPanel } = this.state
    const base = waitingTab ? view.waiting : view.ready
    const markedList = waitingTab ? view.markedWaiting : view.markedReady
    const columnsSource = showMarked ? [...base, ...markedList] : base
    // 列设置面板始终列出当前数据里可能出现的全部材料列，隐藏的列也保留在这里供重新勾选
    const panelColumns = buildColumns([
      ...view.ready,
      ...view.waiting,
      ...view.markedReady,
      ...view.markedWaiting,
    ])
    const columns = buildColumns(columnsSource).filter(
      (column) => !hiddenColumns.has(column.key)
    )

    const list = [...base, ...(showMarked ? markedList : [])].filter((candidate) => {
      if (!this.matchesQuery(candidate)) return false
      if (waitingTab) return true
      if (filter === 'ok') return candidate.status === 'ok'
      if (filter === 'short') return candidate.status === 'short'
      if (filter === 'unknown') return candidate.status === 'unknown'
      return true
    })

    const filterButtons = [
      ['all', '全部'],
      ['ok', '材料充足'],
      ['short', '材料不足'],
      ['unknown', '库存未知'],
    ]

    // 舰娘列宽按当前列表里最长的舰娘名计算，保证名字不换行
    const shipWidth = Math.max(
      150,
      ...columnsSource.map((candidate) => Math.ceil(textWidth(candidate.name, 12)) + 20)
    )
    const fixedWidths = [86, shipWidth, 206, 108, 168]
    const tableWidth =
      fixedWidths.reduce((sum, value) => sum + value, 0) +
      columns.reduce((sum, column) => sum + column.width, 0)
    const gridColumns = [
      ...fixedWidths.map((value) => `${value}px`),
      ...columns.map((column) => `${column.width}px`),
    ].join(' ')
    const columnGroups = []
    columns.forEach((column, index) => {
      const last = columnGroups[columnGroups.length - 1]
      if (last && last.key === column.group) last.count += 1
      else {
        columnGroups.push({
          key: column.group,
          label: CATEGORY_LABELS[column.group] || '道具',
          start: index,
          count: 1,
        })
      }
    })
    const fixedHeaders = [
      ['操作', 'rmc-col-action'],
      ['舰娘', 'rmc-col-ship'],
      ['目标形态', 'rmc-col-target'],
      ['等级', 'rmc-col-level'],
      ['状态', 'rmc-col-status'],
    ]

    let emptyText = waitingTab ? '当前没有未达改造等级的舰娘。' : '当前没有已满足改造等级的舰娘。'
    if (!waitingTab && !this.state.report.ownedCount) {
      emptyText = '尚未读取到持有舰娘数据，请进入游戏后刷新。'
    } else if (
      (waitingTab ? view.waiting.length : view.ready.length) ||
      (showMarked && markedList.length)
    ) {
      emptyText = '没有符合筛选条件的舰娘。'
    }

    return (
      <div className="rmc-tab">
        <div className="rmc-toolbar">
          <input
            type="text"
            className="form-control input-sm rmc-search"
            placeholder="搜索舰娘 / 目标形态 / 编号"
            value={this.state.query}
            onChange={(event) => this.setState({ query: event.target.value })}
          />
          {waitingTab ? null : (
            <div className="btn-group btn-group-xs">
              {filterButtons.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn ${filter === key ? 'btn-info' : 'btn-default'}`}
                  onClick={() => this.setState({ filter: key })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className={`btn btn-xs rmc-column-toggle ${showColumnPanel ? 'btn-info' : 'btn-default'}`}
            title="选择要显示的材料列"
            onClick={() => this.setState({ showColumnPanel: !showColumnPanel })}
          >
            {`列设置${hiddenColumns.size ? `（已隐藏 ${hiddenColumns.size}）` : ''}`}
          </button>
        </div>

        {showColumnPanel ? (
          <div className="rmc-column-panel">
            <div className="rmc-column-panel-head">
              <span>材料列（勾选显示，自动保存）</span>
              <button
                type="button"
                className="rmc-link"
                onClick={this.showAllColumns}
                disabled={!hiddenColumns.size}
              >
                全部显示
              </button>
            </div>
            <div className="rmc-column-panel-list">
              {panelColumns.length ? (
                panelColumns.map((column) => (
                  <label key={column.key} className="rmc-column-option" title={column.name}>
                    <input
                      type="checkbox"
                      checked={!hiddenColumns.has(column.key)}
                      onChange={() => this.toggleColumn(column.key)}
                    />
                    <span>{`${CATEGORY_LABELS[column.group] || '道具'} · ${column.name}`}</span>
                  </label>
                ))
              ) : (
                <span className="rmc-muted">当前没有可显示的材料列。</span>
              )}
            </div>
          </div>
        ) : null}

        <div className="rmc-table rmc-table-ships">
          <div className="rmc-table-inner" style={{ width: tableWidth }}>
            <div className="rmc-row rmc-row-header rmc-row-header-groups" style={{ gridTemplateColumns: gridColumns }}>
              {fixedHeaders.map(([label, cls], index) => (
                <div
                  key={cls}
                  className={`rmc-cell ${cls} rmc-head-fixed`}
                  style={{ gridColumn: index + 1, gridRow: '1 / span 2' }}
                >
                  {label}
                </div>
              ))}
              {columnGroups.map((group) => (
                <div
                  key={group.key}
                  className={`rmc-cell rmc-group-head rmc-group-head-${group.key}`}
                  style={{ gridColumn: `${6 + group.start} / span ${group.count}`, gridRow: 1 }}
                >
                  <span className={`rmc-cat-tag rmc-cat-tag-${group.key}`}>
                    {group.label}
                  </span>
                </div>
              ))}
              {columns.map((column, index) => (
                <div
                  key={column.key}
                  className="rmc-cell rmc-mat-col rmc-mat-head"
                  title={column.name}
                  style={{ gridColumn: 6 + index, gridRow: 2 }}
                >
                  <ColumnIcon column={column} equipIconIds={this.state.report.equipIconIds} />
                  <span className="rmc-mat-label">{column.label}</span>
                </div>
              ))}
            </div>

            {list.length ? (
              list.map((candidate) => {
                const badge = badgeOf(candidate)
                const itemMap = new Map(candidate.items.map((item) => [item.key, item]))
                const isMarked = marked.has(String(candidate.instanceId))
                return (
                  <div
                    key={candidate.instanceId}
                    className={`rmc-row rmc-row-data${isMarked ? ' rmc-row-excluded' : ''}`}
                    style={{ gridTemplateColumns: gridColumns }}
                  >
                    <div className="rmc-cell rmc-col-action">
                      {isMarked ? (
                        <>
                          <span className="rmc-marked-tag">不改造</span>
                          <button
                            type="button"
                            className="rmc-link"
                            onClick={() => this.unmarkNotRemodel(candidate.instanceId)}
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="rmc-link"
                          title="标记为不改造：不计入材料汇总，下次打开仍然保留"
                          onClick={() => this.markNotRemodel(candidate.instanceId)}
                        >
                          不改造
                        </button>
                      )}
                    </div>

                    <div className="rmc-cell rmc-col-ship">
                      <span className="rmc-ship-name">{candidate.name}</span>
                      {candidate.stypeName ? (
                        <span className="rmc-stype-tag">{candidate.stypeName}</span>
                      ) : null}
                      <span className="rmc-ship-id">#{candidate.instanceId}</span>
                    </div>

                    <div className="rmc-cell rmc-col-target">
                      <select
                        className="rmc-target-select"
                        value={candidate.selectedTargetId}
                        title="选择改造目标形态"
                        onChange={(event) =>
                          this.changeTarget(candidate.instanceId, event.target.value)
                        }
                      >
                        {candidate.options.map((option) => (
                          <option key={option.targetId} value={option.targetId}>
                            {`${option.targetName}${
                              option.targetStypeName ? `（${option.targetStypeName}）` : ''
                            } Lv.${option.requiredLevel}${option.viaConversion ? '，互转' : ''}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="rmc-cell rmc-col-level">
                      <span>Lv.{candidate.level}</span>
                      <span className="rmc-req">/ 需 Lv.{candidate.afterLv}</span>
                    </div>

                    <div className="rmc-cell rmc-col-status">
                      <span className={`rmc-badge rmc-badge-${badge.cls}`}>{badge.text}</span>
                      {candidate.items.some((item) => item.shortage != null && item.shortage > 0) ? (
                        <div className="rmc-short-list">
                          {candidate.items
                            .filter((item) => item.shortage != null && item.shortage > 0)
                            .map((item) => {
                              const label =
                                item.kind === 'equipment'
                                  ? equipmentLabel(item.name, item.starMin)
                                  : item.name
                              return (
                                <span
                                  key={item.key}
                                  className="rmc-short-line"
                                  title={`${label}：需 ${item.count}，现有 ${item.owned}，缺 ${item.shortage}`}
                                >
                                  {`${label} 缺 ${item.shortage}`}
                                </span>
                              )
                            })}
                        </div>
                      ) : null}
                    </div>

                    {columns.map((column) => (
                      <MaterialCell
                        key={column.key}
                        column={column}
                        item={itemMap.get(column.key) || null}
                      />
                    ))}
                  </div>
                )
              })
            ) : (
              <div className="rmc-empty">{emptyText}</div>
            )}
          </div>
        </div>
      </div>
    )
  }

  renderSummaryTab = (view) => {
    const { report, includeConversions, marked } = this.state
    const summary = view.summary
    const blueprintMeta = report.inventory.meta.blueprint
    const shortRows = summary.filter((row) => row.shortage != null && row.shortage > 0).length
    const unknownRows = summary.filter((row) => row.shortage == null).length

    let foot = '所需材料充足。'
    if (shortRows > 0) {
      foot = `缺 ${shortRows} 项${unknownRows > 0 ? `，${unknownRows} 项库存未知` : ''}`
    } else if (unknownRows > 0) {
      foot = `${unknownRows} 项库存未知`
    }

    const counts = view.summaryCounts || { ready: view.included.length, waiting: 0, markedReady: 0 }
    const totalIncluded = counts.ready + counts.waiting
    const excluded = counts.markedReady + counts.markedWaiting
    const markedNote = excluded ? `，排除不改造 ${excluded} 艘` : ''

    return (
      <div className="rmc-tab">
        <div className="rmc-summary-note">
          {`计入 ${totalIncluded} 艘（可改造 ${counts.ready}、未达等级 ${counts.waiting}${markedNote}）${
            includeConversions ? '，含互转' : ''
          }`}
        </div>

        {summary.length ? (
          <div className="rmc-table rmc-table-summary">
            <div className="rmc-table-inner" style={{ width: SUMMARY_WIDTH }}>
              <div
                className="rmc-row rmc-row-header"
                style={{ gridTemplateColumns: SUMMARY_COLUMNS }}
              >
                <div className="rmc-cell rmc-sum-col-cat">类别</div>
                <div className="rmc-cell rmc-sum-col-name">材料</div>
                <div className="rmc-cell rmc-sum-col-num">总需求</div>
                <div className="rmc-cell rmc-sum-col-num">现有</div>
                <div className="rmc-cell rmc-sum-col-num">不足</div>
              </div>
              {summary.map((row) => {
                const short = row.shortage != null && row.shortage > 0
                const column = columnFromItem(row)
                let ownedText = row.owned == null ? '—' : String(row.owned)
                if (row.key === 'blueprint' && blueprintMeta.fromMedals > 0) {
                  ownedText = `${row.owned}（含勋章换 ${blueprintMeta.fromMedals}）`
                }
                return (
                  <div
                    key={row.key}
                    className={`rmc-row rmc-row-data${short ? ' rmc-row-short' : ''}`}
                    style={{ gridTemplateColumns: SUMMARY_COLUMNS }}
                  >
                    <div className="rmc-cell rmc-sum-col-cat">
                      <span className={`rmc-cat-tag rmc-cat-tag-${row.category || 'item'}`}>
                        {CATEGORY_LABELS[row.category] || '道具'}
                      </span>
                    </div>
                    <div className="rmc-cell rmc-sum-col-name">
                      <ColumnIcon column={column} equipIconIds={report.equipIconIds} />
                      <span>{row.name}</span>
                    </div>
                    <div className="rmc-cell rmc-sum-col-num">{row.required}</div>
                    <div className="rmc-cell rmc-sum-col-num">{ownedText}</div>
                    <div className="rmc-cell rmc-sum-col-num">
                      {row.shortage == null ? '未知' : short ? row.shortage : '—'}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="rmc-empty">
            {totalIncluded === 0 && excluded > 0
              ? '当前没有计入统计的舰娘（可能都标记为不改造了）。'
              : '当前范围内没有需要统计的改造。'}
          </div>
        )}
        {summary.length ? <div className="rmc-summary-foot">{foot}</div> : null}
      </div>
    )
  }

  render() {
    const {
      report,
      theme,
      tab,
      includeConversions,
      marked,
      targets,
      showMarked,
      wikiChecking,
      wikiStatus,
      wikiDetail,
    } = this.state
    const cssPath = path.join(__dirname, '..', 'assets', 'main.css')
    const wikiStatusText =
      wikiStatus === 'checking'
        ? '检查更新中…'
        : wikiStatus === 'latest'
          ? '改造数据已是最新'
          : wikiStatus === 'updated'
            ? '改造数据已更新'
            : wikiStatus === 'error'
              ? `更新失败：${wikiDetail}`
              : ''

    if (!report) {
      return (
        <div id="rmc-main-wrapper" className={theme}>
          <link rel="stylesheet" href={cssPath} />
          <div className="rmc-empty">正在读取游戏数据…</div>
        </div>
      )
    }

    const view = selectView(report, includeConversions, marked, targets)
    const included = view.included
    const okCount = included.filter((c) => c.status === 'ok').length
    const shortCount = included.filter((c) => c.status === 'short').length
    const unknownCount = included.filter((c) => c.status === 'unknown').length
    const bp = report.inventory.meta.blueprint

    return (
      <div id="rmc-main-wrapper" className={theme}>
        <link rel="stylesheet" href={cssPath} />

        <div className="rmc-header">
          <div className="rmc-title">改造材料检查</div>
          <div className="rmc-stats">
            <span className="rmc-stat">持有 <b>{report.ownedCount}</b></span>
            <span className="rmc-stat">可改造 <b>{view.ready.length}</b></span>
            <span className="rmc-stat">未达等级 <b>{view.waiting.length}</b></span>
            <span className="rmc-stat rmc-stat-ok" title="材料齐全">
              齐全 <b>{okCount}</b>
            </span>
            <span className="rmc-stat rmc-stat-short" title="材料不足">
              不足 <b>{shortCount}</b>
            </span>
            {unknownCount ? (
              <span className="rmc-stat" title="库存未知">
                未知 <b>{unknownCount}</b>
              </span>
            ) : null}
            {view.markedCount ? (
              <span className="rmc-stat" title="已标记不改造">
                不改造 <b>{view.markedCount}</b>
              </span>
            ) : null}
          </div>
          <div className="rmc-header-actions">
            <button
              type="button"
              className="btn btn-xs btn-default rmc-refresh"
              onClick={this.refresh}
            >
              刷新
            </button>
            <button
              type="button"
              className="btn btn-xs btn-default rmc-update-wiki"
              disabled={wikiChecking}
              title="从舰娘百科检查并更新改造数据"
              onClick={() => this.checkWikiUpdate(true)}
            >
              {wikiChecking ? '更新中…' : '更新改造数据'}
            </button>
          </div>
          {wikiStatusText ? (
            <span
              className={`rmc-wiki-status rmc-wiki-status-${wikiStatus}`}
              title={wikiDetail || wikiStatusText}
            >
              {wikiStatusText}
            </span>
          ) : null}
        </div>

        <div className="rmc-options">
          <label
            className="rmc-checkbox"
            title="允许选择往回改的形态互转目标（如 大和改二重 → 大和改二）"
          >
            <input
              type="checkbox"
              checked={includeConversions}
              onChange={(event) =>
                this.setState({ includeConversions: event.target.checked })
              }
            />
            <span>允许形态互转目标</span>
          </label>
          {includeConversions ? (
            <span className="rmc-muted">已含互转</span>
          ) : view.hiddenConversionCount > 0 ? (
            <span
              className="rmc-muted"
              title="这些舰娘只能通过往回改的形态互转继续改造，勾选左侧选项后才可选"
            >
              {`已隐藏 ${view.hiddenConversionCount} 艘`}
            </span>
          ) : null}
          <label className="rmc-checkbox" title="显示并管理已标记为不改造的舰娘">
            <input
              type="checkbox"
              checked={showMarked}
              onChange={(event) => this.setState({ showMarked: event.target.checked })}
            />
            <span>{`显示不改造（${view.markedCount}）`}</span>
          </label>
          <span className="rmc-muted" title={`${bp.perMedal} 枚勋章 = 1 张改装设计图`}>
            {bp.raw != null && bp.medals != null
              ? `改装设计图：${bp.raw} 张 + 勋章 ${bp.medals} 枚（换 ${bp.fromMedals} 张）= ${bp.raw + bp.fromMedals} 张`
              : `改装设计图：${bp.perMedal} 勋章 = 1 张`}
          </span>
        </div>

        {report.warnings.length ? (
          <div className="rmc-warnings">
            {report.warnings.map((text) => (
              <div key={text}>{text}</div>
            ))}
          </div>
        ) : null}

        <Nav
          bsStyle="tabs"
          activeKey={tab}
          onSelect={(key) => this.setState({ tab: key })}
        >
          <NavItem eventKey="ships">{`可改造 (${view.ready.length})`}</NavItem>
          <NavItem eventKey="waiting">{`未达等级 (${view.waiting.length})`}</NavItem>
          <NavItem eventKey="summary">材料汇总</NavItem>
        </Nav>

        {tab === 'ships' ? this.renderShipTab(view, false) : null}
        {tab === 'waiting' ? this.renderShipTab(view, true) : null}
        {tab === 'summary' ? this.renderSummaryTab(view) : null}

        <div className="rmc-foot">
          {`改造数据：${report.dataSource.wiki || '未加载'}${
            report.dataSource.fetchedAt ? `（快照 ${report.dataSource.fetchedAt}）` : ''
          } · 标记/目标/隐藏列按提督 ID 保存 · 库存来自 poi，消耗后回母港同步再刷新`}
        </div>
      </div>
    )
  }
}

export { RemodelCheck }
