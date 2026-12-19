/*
  改造材料检查 —— 舰娘百科改造数据读取与保存

  data/kcwiki-remodels.json 由 zh.kcwiki.cn 的「模块:舰娘数据」与
  「模块:舰娘装备数据改」整理而来：
    forms[游戏舰娘 ID] = { code, name, stype, next: { id, name, stype, level, ammo, steel, forward, items } }
  items 里：
    kind: 'material'  -> 道具类材料（key 对应 MATERIALS 里的 key）
    kind: 'equipment' -> 装备要求（含改修星数下限 starMin，equipId 为游戏装备 ID）
  revision 记录生成该快照时两个模块的 revid（ship|equip），用于启动时比对是否有更新。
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

const normalize = (parsed) => ({
  forms: (parsed && parsed.forms) || {},
  source: (parsed && parsed.source) || '舰娘百科',
  fetchedAt: (parsed && parsed.fetchedAt) || '',
  revision: (parsed && (parsed.revision || parsed.sourceRevision)) || '',
})

export const wikiDataPath = () => {
  const candidates = [
    path.join(__dirname, '..', 'data', 'kcwiki-remodels.json'),
    path.join(__dirname, 'data', 'kcwiki-remodels.json'),
    path.join(__dirname, '..', '..', 'data', 'kcwiki-remodels.json'),
  ]
  for (const file of candidates) {
    if (fs.existsSync(file)) return file
  }
  return candidates[0]
}

export const getWikiData = (force = false) => {
  if (cache && !force) return cache

  const candidates = [
    path.join(__dirname, '..', 'data', 'kcwiki-remodels.json'),
    path.join(__dirname, 'data', 'kcwiki-remodels.json'),
    path.join(__dirname, '..', '..', 'data', 'kcwiki-remodels.json'),
  ]
  let parsed = null
  for (const file of candidates) {
    const raw = readJson(file)
    if (raw && raw.forms && Object.keys(raw.forms).length > 0) {
      parsed = raw
      break
    }
  }

  cache = parsed
    ? normalize(parsed)
    : { forms: {}, source: '', fetchedAt: '', revision: '' }
  return cache
}

export const setWikiData = (parsed) => {
  cache = normalize(parsed)
  return cache
}

export const saveWikiData = (parsed) => {
  const file = wikiDataPath()
  const payload = {
    source: parsed.source || '舰娘百科（zh.kcwiki.cn）模块:舰娘数据 / 模块:舰娘装备数据改',
    fetchedAt: parsed.fetchedAt || '',
    revision: parsed.revision || '',
    forms: parsed.forms || {},
  }
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 1), 'utf8')
  try {
    fs.renameSync(tmp, file)
  } catch (error) {
    fs.writeFileSync(file, JSON.stringify(payload, null, 1), 'utf8')
  }
  return file
}
