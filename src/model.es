/*
  改造材料检查 —— 纯逻辑模型

  改造边来源（按优先级）：
    1. 舰娘百科快照（data/kcwiki-remodels.json）
    2. 游戏主数据兜底：const.$ships + const.$shipUpgrades + 附加材料表

  每艘舰娘沿改造链向后展开为多个「目标形态」选项（累计材料、累计等级要求），
  目标形态可由界面按舰娘单独选择；默认选当前等级可达的最远形态。
*/
import { MATERIALS, readInventory, countEquip } from './materials'
import { stypeNameOf } from './stypes'

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const MATERIAL_ORDER = new Map(MATERIALS.map((material, index) => [material.key, index]))
const MATERIAL_BY_KEY = new Map(MATERIALS.map((material) => [material.key, material]))
const MAX_CHAIN_STEPS = 8

/*
  形态互转（循环改造）判定：
  从当前形态 A 可以改造到 B，且从 B 继续沿改造边能回到 A，
  说明这条边位于改造环里（改二 ⇄ 改二特、改二 → 改二戊 → 改二護 → 改二 等）。
*/
export const isConversionEdge = (nextOf, fromId, toId) => {
  const start = num(fromId)
  let current = num(toId)
  if (!start || !current) return false
  const seen = new Set()
  for (let step = 0; step < 32 && current; step += 1) {
    if (current === start) return true
    if (seen.has(current)) return false
    seen.add(current)
    current = nextOf ? num(nextOf(current)) : 0
  }
  return false
}

// 按「改造前 ID + 改造后 ID」匹配 upgrade 行，避免循环改造时张冠李戴
export const findUpgradeRow = (upgrades, fromId, toId) => {
  if (!Array.isArray(upgrades)) return null
  return (
    upgrades.find(
      (row) => num(row.api_current_ship_id) === fromId && num(row.api_id) === toId
    ) || null
  )
}

export const costCounts = (master, upgrade, extra) => {
  const row = upgrade || {}
  const ext = extra || {}
  return {
    blueprint: num(row.api_drawing_count),
    catapult: num(row.api_catapult_count),
    report: num(row.api_report_count),
    aviationMat: num(row.api_aviation_mat_count),
    armsMat: num(row.api_arms_mat_count),
    gunMat: num(ext.gunMatCost),
    tech: num(row.api_tech_count),
    boiler: num(row.api_boiler_count),
    devMat: num(ext.devMatCost),
    instantBuild: num(ext.instantBuildCost),
    screw: num(ext.screwCost),
    ammo: num(master.api_afterbull),
    steel: num(master.api_afterfuel),
  }
}

const requirementsFromWiki = (next) => {
  const map = new Map()
  const add = (req) => {
    if (!req || !(req.count > 0)) return
    const existing = map.get(req.key)
    if (existing) existing.count += req.count
    else map.set(req.key, req)
  }

  for (const item of next.items || []) {
    const count = num(item.count)
    if (count <= 0) continue
    if (item.kind === 'equipment') {
      const equipId = num(item.equipId)
      const starMin = num(item.starMin)
      add({
        kind: 'equipment',
        category: 'equipment',
        key: item.key || `equip:${equipId}:${starMin}`,
        name: item.name || `装备 #${equipId}`,
        equipId,
        starMin,
        count,
      })
    } else {
      const std = MATERIAL_BY_KEY.get(item.key)
      add({
        kind: 'material',
        category: (std && std.category) || 'item',
        key: item.key,
        name: (std && std.name) || item.name || item.key,
        count,
      })
    }
  }

  add({ kind: 'material', key: 'ammo', name: '弹药', count: num(next.ammo) })
  add({ kind: 'material', key: 'steel', name: '钢材', count: num(next.steel) })
  return [...map.values()]
}

const requirementsFromGame = (master, upgrade, extra, nextId, arsenalByTarget) => {
  const counts = costCounts(master, upgrade, extra)
  counts.arsenal = num(arsenalByTarget[nextId])
  const list = []
  for (const material of MATERIALS) {
    const count = counts[material.key]
    if (count > 0) {
      list.push({
        kind: 'material',
        category: material.category || 'item',
        key: material.key,
        name: material.name,
        count,
      })
    }
  }
  return list
}

const mergeRequirements = (target, list) => {
  for (const req of list) {
    const existing = target.get(req.key)
    if (existing) existing.count += req.count
    else target.set(req.key, { ...req })
  }
}

const categoryOf = (item) => {
  if (item && item.category) return item.category
  if (item && item.kind === 'equipment') return 'equipment'
  const std = item ? MATERIAL_BY_KEY.get(item.key) : null
  return (std && std.category) || 'item'
}

const CATEGORY_RANK = { resource: 0, item: 1, equipment: 2 }

// 同类内排序：材料按 MATERIALS 顺序，装备要求按装备 id / 星数
const rankOf = (row) => {
  const cat = CATEGORY_RANK[categoryOf(row)] ?? 1
  if (row.kind === 'equipment') {
    return cat * 10000 + 500 + num(row.equipId) * 10 + num(row.starMin)
  }
  const idx = MATERIAL_ORDER.has(row.key) ? MATERIAL_ORDER.get(row.key) : 500
  return cat * 10000 + idx
}

const evaluateItems = (requirements, inventory, equips) =>
  requirements
    .map((req) => {
      const owned =
        req.kind === 'equipment'
          ? countEquip(equips, req.equipId, req.starMin)
          : inventory.counts[req.key]
      const shortage = owned == null ? null : Math.max(0, req.count - owned)
      return { ...req, category: categoryOf(req), owned, shortage }
    })
    .sort((a, b) => rankOf(a) - rankOf(b) || String(a.name).localeCompare(String(b.name)))

// 汇总一组舰娘的全部需求（含装备要求），并和库存对比出不足
export const summarize = (candidates, inventory, equips) => {
  const map = new Map()
  for (const candidate of candidates) {
    for (const item of candidate.items) {
      const existing = map.get(item.key)
      if (existing) existing.required += item.count
      else {
        map.set(item.key, {
          key: item.key,
          name: item.name,
          kind: item.kind,
          category: categoryOf(item),
          equipId: item.equipId,
          starMin: item.starMin,
          required: item.count,
        })
      }
    }
  }

  return [...map.values()]
    .map((row) => {
      const owned =
        row.kind === 'equipment'
          ? countEquip(equips, row.equipId, row.starMin)
          : inventory.counts[row.key]
      const shortage = owned == null ? null : Math.max(0, row.required - owned)
      return { ...row, owned, shortage }
    })
    .sort((a, b) => rankOf(a) - rankOf(b) || String(a.name).localeCompare(String(b.name)))
}

const sortBySortno = (list) =>
  list.slice().sort(
    (a, b) =>
      a.sortno - b.sortno ||
      a.masterId - b.masterId ||
      a.instanceId - b.instanceId
  )

// 未达等级：按当前等级从高到低
const sortByLevelDesc = (list) =>
  list.slice().sort(
    (a, b) =>
      b.level - a.level ||
      a.sortno - b.sortno ||
      a.instanceId - b.instanceId
  )

export const buildReport = (state, extras, wiki) => {
  const masters = state.$ships || {}
  const upgrades = state.$shipUpgrades || []
  const extraMap = (extras && extras.map) || {}
  const arsenalByTarget = (extras && extras.arsenalByTarget) || {}
  const wikiForms = (wiki && wiki.forms) || {}
  const inventory = readInventory(state)
  const warnings = []
  const ownedShips = Object.values(state.ships || {}).filter(
    (ship) => ship && ship.api_ship_id
  )

  if (!Object.keys(masters).length && !Object.keys(wikiForms).length) {
    warnings.push('尚未读取到舰娘主数据，请进入游戏后再刷新。')
  }

  const nextOf = (id) => {
    const form = wikiForms[id] || wikiForms[String(id)]
    if (form && form.next && num(form.next.id) > 0) return num(form.next.id)
    const master = masters[id] || masters[String(id)]
    return master ? num(master.api_aftershipid) : 0
  }

  const missingExtraIds = new Set()
  const edgeCache = new Map()
  const getEdge = (fromId) => {
    if (edgeCache.has(fromId)) return edgeCache.get(fromId)
    let edge = null

    const wikiForm = wikiForms[fromId] || wikiForms[String(fromId)]
    if (
      wikiForm &&
      wikiForm.next &&
      num(wikiForm.next.id) > 0 &&
      num(wikiForm.next.level) > 0
    ) {
      const next = wikiForm.next
      const nextMaster = masters[next.id] || masters[String(next.id)]
      const nextStype = num(next.stype) || (nextMaster ? num(nextMaster.api_stype) : 0)
      edge = {
        fromId,
        toId: num(next.id),
        toName: next.name || (nextMaster && nextMaster.api_name) || `#${next.id}`,
        toStypeId: nextStype,
        toStypeName: stypeNameOf(nextStype),
        level: num(next.level),
        requirements: requirementsFromWiki(next),
        source: 'wiki',
        conversion:
          typeof next.forward === 'boolean'
            ? !next.forward
            : isConversionEdge(nextOf, fromId, num(next.id)),
      }
    } else {
      const master = masters[fromId] || masters[String(fromId)]
      if (master) {
        const toId = num(master.api_aftershipid)
        const level = num(master.api_afterlv)
        if (toId > 0 && level > 0) {
          const upgrade = findUpgradeRow(upgrades, fromId, toId)
          const extra = extraMap[fromId]
          if (!extra) missingExtraIds.add(fromId)
          const nextMaster = masters[toId] || masters[String(toId)]
          const nextStype = nextMaster ? num(nextMaster.api_stype) : 0
          edge = {
            fromId,
            toId,
            toName: (nextMaster && nextMaster.api_name) || `#${toId}`,
            toStypeId: nextStype,
            toStypeName: stypeNameOf(nextStype),
            level,
            requirements: requirementsFromGame(
              master,
              upgrade,
              extra,
              toId,
              arsenalByTarget
            ),
            source: 'game',
            conversion: isConversionEdge(nextOf, fromId, toId),
          }
        }
      }
    }

    edgeCache.set(fromId, edge)
    return edge
  }

  const candidates = []

  for (const ship of ownedShips) {
    const masterId = num(ship.api_ship_id)
    const master = masters[masterId] || null
    const wikiForm = wikiForms[masterId] || null
    if (!master && !wikiForm) continue

    // 沿改造链展开全部可选目标形态（累计材料与等级）
    const options = []
    const visited = new Set([masterId])
    const cumulative = new Map()
    let currentId = masterId
    let maxLevel = 0
    let viaConversion = false

    for (let step = 0; step < MAX_CHAIN_STEPS; step += 1) {
      const edge = getEdge(currentId)
      if (!edge || visited.has(edge.toId)) break
      maxLevel = Math.max(maxLevel, edge.level)
      viaConversion = viaConversion || !!edge.conversion
      mergeRequirements(cumulative, edge.requirements)
      visited.add(edge.toId)
      options.push({
        targetId: edge.toId,
        targetName: edge.toName,
        targetStypeId: edge.toStypeId || 0,
        targetStypeName: edge.toStypeName || '',
        requiredLevel: maxLevel,
        stepCount: step + 1,
        viaConversion,
        requirements: [...cumulative.values()].map((req) => ({ ...req })),
      })
      currentId = edge.toId
    }

    if (!options.length) continue

    const stypeId = num(wikiForm && wikiForm.stype) || (master ? num(master.api_stype) : 0)
    candidates.push({
      instanceId: num(ship.api_id),
      masterId,
      sortno: master ? num(master.api_sortno) || 999999 : 999999,
      name: (wikiForm && wikiForm.name) || (master && master.api_name) || `#${masterId}`,
      stypeId,
      stypeName: stypeNameOf(stypeId),
      level: num(ship.api_lv),
      options,
    })
  }

  if (missingExtraIds.size > 0) {
    warnings.push(
      `有 ${missingExtraIds.size} 艘舰娘既不在舰娘百科快照里、也缺少游戏附加材料记录，其附加材料可能不完整。`
    )
  }

  // 装备图标：poi 的 SlotitemIcon 需要的是装备图标类型（api_type[3]），不是装备 ID
  const equipIconIds = {}
  for (const [id, row] of Object.entries(state.$equips || {})) {
    if (row && Array.isArray(row.api_type) && row.api_type[3] != null) {
      equipIconIds[String(id)] = num(row.api_type[3])
    }
  }

  return {
    ownedCount: ownedShips.length,
    inventory,
    equips: state.equips || {},
    equipIconIds,
    dataSource: {
      wiki: (wiki && wiki.source) || '',
      fetchedAt: (wiki && wiki.fetchedAt) || '',
      extra: (extras && extras.source) || '',
    },
    warnings,
    candidates,
  }
}

/*
  生成当前视图：
    - includeConversions：是否允许经过形态互转边（默认不允许，相关目标选项隐藏）
    - markedSet：标记为「不改造」的实例 id（不计入统计，默认从列表隐藏）
    - targetChoices：{ 实例id: 目标形态 id }，未指定时默认选当前等级可达的最远形态
*/
export const selectView = (report, includeConversions, markedSet, targetChoices) => {
  const marked = markedSet || new Set()
  const choices = targetChoices || {}
  const ready = []
  const waiting = []
  let hiddenConversionCount = 0

  for (const candidate of report.candidates) {
    const options = candidate.options.filter(
      (option) => includeConversions || !option.viaConversion
    )
    if (!options.length) {
      hiddenConversionCount += 1
      continue
    }

    const savedTarget = num(choices[String(candidate.instanceId)])
    let target = savedTarget ? options.find((option) => option.targetId === savedTarget) : null
    if (!target) {
      target = options[0]
      for (const option of options) {
        if (option.requiredLevel <= candidate.level) target = option
      }
    }

    const items = evaluateItems(target.requirements, report.inventory, report.equips)
    const shortageTypes = items.filter(
      (item) => item.shortage != null && item.shortage > 0
    ).length
    const unknownTypes = items.filter((item) => item.owned == null).length
    const status = shortageTypes > 0 ? 'short' : unknownTypes > 0 ? 'unknown' : 'ok'
    const isMarked = marked.has(String(candidate.instanceId))

    const prepared = {
      ...candidate,
      options,
      selectedTargetId: target.targetId,
      nextId: target.targetId,
      nextName: target.targetName,
      nextStypeId: target.targetStypeId || 0,
      nextStypeName: target.targetStypeName || '',
      afterLv: target.requiredLevel,
      stepCount: target.stepCount,
      viaConversion: target.viaConversion,
      items,
      status,
      shortageTypes,
      unknownTypes,
      ready: candidate.level >= target.requiredLevel,
      marked: isMarked,
    }

    if (prepared.ready) ready.push(prepared)
    else waiting.push(prepared)
  }

  const readySorted = sortByLevelDesc(ready)
  const waitingSorted = sortByLevelDesc(waiting)
  const unmarkedReady = readySorted.filter((c) => !c.marked)
  const unmarkedWaiting = waitingSorted.filter((c) => !c.marked)
  const markedReady = readySorted.filter((c) => c.marked)
  const markedWaiting = waitingSorted.filter((c) => c.marked)

  return {
    ready: unmarkedReady,
    waiting: unmarkedWaiting,
    markedReady,
    markedWaiting,
    markedCount: markedReady.length + markedWaiting.length,
    included: unmarkedReady,
    // 材料汇总覆盖所有计入的舰娘：可改造 + 未达等级（都按各自选定的目标形态累计），排除标记为不改造的
    summaryCounts: {
      ready: unmarkedReady.length,
      waiting: unmarkedWaiting.length,
      markedReady: markedReady.length,
      markedWaiting: markedWaiting.length,
    },
    summary: summarize(
      [...unmarkedReady, ...unmarkedWaiting],
      report.inventory,
      report.equips
    ),
    hiddenConversionCount,
  }
}
