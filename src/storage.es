/*
  改造材料检查 —— 标记持久化

  保存内容：
    marked        : 标记为「不改造」的舰娘实例 id（字符串数组）
    targets       : { 舰娘实例 id: 目标形态 id }
    hiddenColumns : 隐藏的材料列 key（字符串数组）

  优先写到 %APPDATA%/poi/remodel-check/<提督ID>/state.json（跨重启可靠），
  同时写一份 localStorage 兜底。
*/
import fs from 'fs'
import path from 'path'

const storageKey = (admiralId) => `poi-plugin-remodel-check:state:${admiralId || 'default'}`

const appDataRoot = () => {
  if (typeof window !== 'undefined' && window.APPDATA_PATH) return window.APPDATA_PATH
  if (typeof process !== 'undefined' && process.env && process.env.APPDATA) {
    return path.join(process.env.APPDATA, 'poi')
  }
  return null
}

const filePath = (admiralId) => {
  const root = appDataRoot()
  if (!root) return null
  return path.join(root, 'remodel-check', String(admiralId || 'default'), 'state.json')
}

const normalize = (data) => {
  const marked = Array.isArray(data && data.marked) ? data.marked.map(String) : []
  const targets = {}
  if (data && data.targets && typeof data.targets === 'object') {
    for (const [key, value] of Object.entries(data.targets)) {
      const n = Number(value)
      if (Number.isFinite(n) && n > 0) targets[String(key)] = n
    }
  }
  const hiddenColumns = Array.isArray(data && data.hiddenColumns)
    ? data.hiddenColumns.map(String)
    : []
  return { marked, targets, hiddenColumns }
}

export const loadState = (admiralId) => {
  const file = filePath(admiralId)
  if (file) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (data && typeof data === 'object') return normalize(data)
    } catch (error) {
      // 文件不存在或损坏，尝试 localStorage
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(storageKey(admiralId))
      if (raw) return normalize(JSON.parse(raw))
    }
  } catch (error) {
    // 忽略
  }
  return { marked: [], targets: {}, hiddenColumns: [] }
}

export const saveState = (admiralId, state) => {
  const payload = {
    version: 1,
    marked: [...new Set((state && state.marked ? state.marked : []).map(String))],
    targets: { ...((state && state.targets) || {}) },
    hiddenColumns: [
      ...new Set((state && state.hiddenColumns ? state.hiddenColumns : []).map(String)),
    ],
  }

  const file = filePath(admiralId)
  if (file) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      const text = JSON.stringify(payload, null, 2)
      fs.writeFileSync(tmp, text, 'utf8')
      try {
        fs.renameSync(tmp, file)
      } catch (error) {
        fs.writeFileSync(file, text, 'utf8')
        try {
          fs.unlinkSync(tmp)
        } catch (cleanupError) {
          // 忽略
        }
      }
    } catch (error) {
      // 写文件失败时继续尝试 localStorage
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(storageKey(admiralId), JSON.stringify(payload))
    }
  } catch (error) {
    // 忽略
  }
}

export const storagePath = (admiralId) => filePath(admiralId)
