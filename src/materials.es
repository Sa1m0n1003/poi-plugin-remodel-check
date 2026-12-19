/*
  改造材料检查 —— 材料目录与库存读取

  材料分三类：资源（resource）、道具（item）、装备（equipment）
  库存来源：
    - 弹药 / 钢材：info.resources[1] / info.resources[2]
    - 高速建造材 / 开发资材 / 改修资材：info.resources[4] / [6] / [7]（与 poi 资源栏同源，最及时）
    - 其他道具：info.useitems（按道具 id 取 api_count；读不到按 0 计）
    - 改装设计图：道具 58 的数量 + 勋章（道具 57）数量 ÷ 4 向下取整
    - 装备类（新型高温高压缶、改造要求的装备）：info.equips，按装备 id 与改修星数过滤后计数（含已装备）
*/

export const MATERIALS = [
  { key: 'ammo', name: '弹药', kind: 'resource', category: 'resource', index: 1 },
  { key: 'steel', name: '钢材', kind: 'resource', category: 'resource', index: 2 },
  { key: 'devMat', name: '开发资材', kind: 'useitem', category: 'resource', id: 3, pattern: /^開発資材$/, resourceIndex: 6 },
  { key: 'instantBuild', name: '高速建造材', kind: 'useitem', category: 'resource', id: 2, pattern: /^高速建造材$/, resourceIndex: 4 },
  { key: 'screw', name: '改修资材', kind: 'useitem', category: 'resource', id: 4, pattern: /^改修資材$/, resourceIndex: 7 },
  { key: 'blueprint', name: '改装设计图', kind: 'useitem', category: 'item', id: 58, pattern: /^改装設計図$/ },
  { key: 'catapult', name: '试制甲板用弹射器', kind: 'useitem', category: 'item', id: 65, pattern: /^試製甲板カタパルト$/ },
  { key: 'report', name: '战斗详报', kind: 'useitem', category: 'item', id: 78, pattern: /^戦闘詳報$/ },
  { key: 'aviationMat', name: '新型航空兵装资材', kind: 'useitem', category: 'item', id: 77, pattern: /^新型航空兵装資材$/ },
  { key: 'armsMat', name: '新型兵装资材', kind: 'useitem', category: 'item', id: 94, pattern: /^新型兵装資材$/ },
  { key: 'gunMat', name: '新型火炮兵装资材', kind: 'useitem', category: 'item', id: 75, pattern: /^新型砲熕兵装資材$/ },
  { key: 'tech', name: '海外舰最新技术', kind: 'useitem', category: 'item', id: 100, pattern: /^海外艦最新技術$/ },
  { key: 'arsenal', name: '工厂资源', kind: 'useitem', category: 'item', id: 104, pattern: /^工廠資源$/ },
  { key: 'boiler', name: '新型高温高压缶', kind: 'equipment', category: 'equipment', id: 87, pattern: /^新型高温高圧缶$/ },
]

const BLUEPRINT_ID = 58
const MEDAL_ID = 57
const MEDAL_PER_BLUEPRINT = 4

const toCount = (value) => {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

// 优先按主数据里的日文名找 id（防止以后道具/装备编号变动），找不到再用内置 id
const resolveId = (material, master) => {
  if (!material.pattern || !master) return material.id
  const hit = Object.values(master).find(
    (row) => row && material.pattern.test(String(row.api_name || ''))
  )
  return hit ? Number(hit.api_id) : material.id
}

const readUseitem = (useitems, known, id) => {
  if (!known) return null
  const row = useitems[id] != null ? useitems[id] : useitems[String(id)]
  if (row == null) return 0
  if (typeof row === 'object') return Math.max(0, toCount(row.api_count) ?? 0)
  return Math.max(0, toCount(row) ?? 0)
}

// 统计持有装备数量；equips 未读取时返回 null
export const countEquip = (equips, equipId, starMin = 0) => {
  if (!equips || typeof equips !== 'object' || Object.keys(equips).length === 0) return null
  let total = 0
  for (const item of Object.values(equips)) {
    if (!item) continue
    if (Number(item.api_slotitem_id) !== equipId) continue
    if (Number(item.api_level || 0) < starMin) continue
    total += 1
  }
  return total
}

export const readInventory = (state) => {
  const useitems = state.useitems || {}
  const useitemsKnown = Object.keys(useitems).length > 0
  const resources = Array.isArray(state.resources) ? state.resources : null
  const equipsKnown = !!(state.equips && Object.keys(state.equips).length > 0)

  const resourceAt = (index) => (resources ? toCount(resources[index]) : null)
  const useitemAt = (id) => readUseitem(useitems, useitemsKnown, id)

  // 道具类优先用 info.resources 里对应的资源位（ms 级更新），没有时退回 info.useitems
  const fromResourceOrUseitem = (resourceIndex, useitemId) => {
    const value = resourceAt(resourceIndex)
    if (value != null) return value
    return useitemAt(useitemId)
  }

  // 改装设计图：道具 58 + 勋章 57 ÷ 4（向下取整）
  const blueprintRaw = useitemAt(BLUEPRINT_ID)
  const medals = useitemAt(MEDAL_ID)
  let blueprintFromMedals = 0
  let blueprint = blueprintRaw
  if (blueprintRaw != null && medals != null) {
    blueprintFromMedals = Math.floor(medals / MEDAL_PER_BLUEPRINT)
    blueprint = blueprintRaw + blueprintFromMedals
  }

  const counts = {}
  const useitemIds = {}
  const equipIds = {}
  for (const material of MATERIALS) {
    if (material.kind === 'resource') {
      counts[material.key] = resourceAt(material.index)
    } else if (material.kind === 'useitem') {
      const id = resolveId(material, state.$useitems)
      useitemIds[material.key] = id
      if (material.key === 'blueprint') counts[material.key] = blueprint
      else if (material.resourceIndex != null && id === material.id) {
        counts[material.key] = fromResourceOrUseitem(material.resourceIndex, id)
      } else counts[material.key] = useitemAt(id)
    } else {
      const id = resolveId(material, state.$equips)
      equipIds[material.key] = id
      counts[material.key] = countEquip(state.equips, id, 0)
    }
  }

  return {
    counts,
    meta: {
      useitemsKnown,
      resourcesKnown: !!resources,
      equipsKnown,
      blueprint: {
        raw: blueprintRaw,
        medals,
        fromMedals: blueprintFromMedals,
        perMedal: MEDAL_PER_BLUEPRINT,
      },
    },
    useitemIds,
    equipIds,
  }
}
