/*
  改造材料检查 —— 与 poi 交互

  poi 把游戏数据解析后写进自己的 redux store，插件通过 window.getStore 读取；
  这里只取需要的几块数据，其它逻辑全部放在纯函数模型里。
*/
import { store } from 'views/create-store'

// poi 的 store 读取：优先用 window.getStore（poi 暴露的辅助函数）
const getStore = (pathName) => {
  if (typeof window !== 'undefined' && typeof window.getStore === 'function') {
    return window.getStore(pathName)
  }

  const state = store && typeof store.getState === 'function' ? store.getState() : null
  if (!pathName) return state
  return String(pathName)
    .split('.')
    .reduce((value, key) => (value == null ? undefined : value[key]), state)
}

const asObject = (value) => (value && typeof value === 'object' ? value : {})
const asArray = (value) => (Array.isArray(value) ? value : [])

// 读取一次当前状态快照
const readState = () => ({
  $ships: asObject(getStore('const.$ships')),
  $shipUpgrades: asArray(getStore('const.$shipUpgrades')),
  $useitems: asObject(getStore('const.$useitems')),
  $equips: asObject(getStore('const.$equips')),
  ships: asObject(getStore('info.ships')),
  useitems: asObject(getStore('info.useitems')),
  resources: asArray(getStore('info.resources')),
  equips: asObject(getStore('info.equips')),
  theme: getStore('config.poi.appearance.theme'),
  admiralId: getStore('info.basic.api_member_id'),
})

// 给当前快照算个指纹：舰娘等级/持有、道具、资源、装备任一变化才触发重算
const snapshotSignature = (state) => {
  const ships = Object.values(state.ships || {})
    .map((ship) => `${ship && ship.api_id}:${ship && ship.api_ship_id}:${ship && ship.api_lv}`)
    .sort()
    .join(',')
  const upgrades = (state.$shipUpgrades || []).length
  const useitems = Object.values(state.useitems || {})
    .map((item) => `${item && item.api_id}:${item && item.api_count}`)
    .sort()
    .join(',')
  const equips = Object.values(state.equips || {})
    .map((item) => `${item && item.api_id}:${item && item.api_slotitem_id}:${item && item.api_level}`)
    .sort()
    .join(',')
  return [
    ships,
    upgrades,
    useitems,
    (state.resources || []).join(','),
    equips,
    state.theme || '',
    state.admiralId == null ? '' : String(state.admiralId),
  ].join('|')
}

export { getStore, readState, snapshotSignature }
