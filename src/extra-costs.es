/*
  改造材料检查 —— 客户端规则补充材料表

  开发资材、高速建造材、新型火炮兵装资材、改修资材 这几项由游戏客户端
  main.js 的规则决定，不在 api_mst_shipupgrade 里；这里使用海色相簿
  （poi-plugin-navy-album，MIT）的 assets/remodel-info-useitem.json。

  读取顺序：
    1. 本机安装的海色相簿那份表（游戏更新后跟着更新）
    2. 插件自带的快照 data/remodel-extra-costs.json
*/
import fs from 'fs'
import path from 'path'

let cache = null

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    return null
  }
}

const parseTable = (rows) => {
  const map = {}
  if (!Array.isArray(rows)) return map
  for (const row of rows) {
    const id = Number(row && row.mstIdBefore)
    if (id > 0) map[id] = row
  }
  return map
}

const appDataCandidates = () => {
  const roots = []
  if (typeof window !== 'undefined' && window.APPDATA_PATH) roots.push(window.APPDATA_PATH)
  if (typeof process !== 'undefined' && process.env && process.env.APPDATA) {
    roots.push(path.join(process.env.APPDATA, 'poi'))
  }
  const files = []
  for (const root of roots) {
    files.push(
      path.join(root, 'plugins', 'node_modules', 'poi-plugin-navy-album', 'assets', 'remodel-info-useitem.json')
    )
    files.push(
      path.join(root, 'plugins-extra', 'node_modules', 'poi-plugin-navy-album', 'assets', 'remodel-info-useitem.json')
    )
  }
  return files
}

export const getExtraCosts = () => {
  if (cache) return cache

  const bundledCandidates = [
    path.join(__dirname, '..', 'data', 'remodel-extra-costs.json'),
    path.join(__dirname, 'data', 'remodel-extra-costs.json'),
    path.join(__dirname, '..', '..', 'data', 'remodel-extra-costs.json'),
  ]
  let bundledMap = {}
  for (const file of bundledCandidates) {
    const parsed = parseTable(readJson(file))
    if (Object.keys(parsed).length > 0) {
      bundledMap = parsed
      break
    }
  }

  let map = bundledMap
  let source = '内置快照（海色相簿 remodel-info-useitem）'
  const bundledCount = Object.keys(bundledMap).length

  for (const file of appDataCandidates()) {
    const rows = readJson(file)
    if (Array.isArray(rows) && rows.length >= bundledCount && bundledCount > 0) {
      map = parseTable(rows)
      source = '海色相簿（本机实时表）'
      break
    }
  }

  // 工厂资源（道具 id 104）由客户端按「改造后形态」决定，只有少数改造需要
  let arsenalByTarget = {}
  for (const file of [
    path.join(__dirname, '..', 'data', 'arsenal-costs.json'),
    path.join(__dirname, 'data', 'arsenal-costs.json'),
    path.join(__dirname, '..', '..', 'data', 'arsenal-costs.json'),
  ]) {
    const raw = readJson(file)
    if (raw && raw.byTarget && Object.keys(raw.byTarget).length > 0) {
      arsenalByTarget = raw.byTarget
      break
    }
  }

  cache = {
    map,
    source,
    count: Object.keys(map).length,
    arsenalByTarget,
  }
  return cache
}
