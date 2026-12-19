/*
  从舰娘百科 Lua 模块生成改造数据快照 data/kcwiki-remodels.json

  数据来源（zh.kcwiki.cn，MediaWiki 原始 wikitext）：
    1. 模块:舰娘数据
       https://zh.kcwiki.cn/index.php?title=模块:舰娘数据&action=raw
    2. 模块:舰娘装备数据改
       https://zh.kcwiki.cn/index.php?title=模块:舰娘装备数据改&action=raw

  用法（在 plugin 根目录）：
    node tools/build-kcwiki-data.cjs [shipData.lua] [equipData.lua]
  默认读取 tools/cache/kcwiki_shipdata.lua 与 tools/cache/kcwiki_equipdata.lua，
  输出覆盖 data/kcwiki-remodels.json。
*/
const fs = require('fs')
const path = require('path')
const luaparse = require('./vendor/luaparse')

const root = path.join(__dirname, '..')
const shipFile = process.argv[2] || path.join(__dirname, 'cache', 'kcwiki_shipdata.lua')
const equipFile = process.argv[3] || path.join(__dirname, 'cache', 'kcwiki_equipdata.lua')
const outFile = path.join(root, 'data', 'kcwiki-remodels.json')

function parseLuaTable(file) {
  const src = fs.readFileSync(file, 'utf8')
  const ast = luaparse.parse(src, { luaVersion: '5.3' })
  const env = {}
  const toJs = (node) => {
    switch (node.type) {
      case 'TableConstructorExpression': {
        const arr = []
        const obj = {}
        let isArray = true
        for (const field of node.fields) {
          if (field.type === 'TableKeyString') {
            isArray = false
            obj[field.key.name] = toJs(field.value)
          } else if (field.type === 'TableKey') {
            isArray = false
            obj[toJs(field.key)] = toJs(field.value)
          } else if (field.type === 'TableValue') {
            arr.push(toJs(field.value))
          } else throw new Error('field ' + field.type)
        }
        if (isArray) return arr
        for (let j = 0; j < arr.length; j++) obj[j] = arr[j]
        return obj
      }
      case 'StringLiteral': {
        if (node.value != null) return node.value
        const raw = node.raw || ''
        if (raw[0] === '"') {
          try { return JSON.parse(raw) } catch (e) {}
        }
        return raw.slice(1, -1)
      }
      case 'NumericLiteral': return node.value
      case 'BooleanLiteral': return node.value
      case 'NilLiteral': return null
      case 'UnaryExpression': return -toJs(node.argument)
      case 'Identifier': return node.name
      default: throw new Error('node ' + node.type)
    }
  }
  for (const st of ast.body) {
    if (st.type === 'LocalStatement') {
      st.variables.forEach((v, i) => { env[v.name] = st.init[i] ? toJs(st.init[i]) : undefined })
    } else if (st.type === 'AssignmentStatement') {
      st.variables.forEach((v, i) => {
        if (v.type === 'Identifier') env[v.name] = toJs(st.init[i])
        else if (v.type === 'MemberExpression') {
          const base = env[v.base.name] || (env[v.base.name] = {})
          base[v.identifier.name] = toJs(st.init[i])
        }
      })
    }
  }
  return env.d
}

const shipTb = parseLuaTable(shipFile).shipDataTb
const equipTb = parseLuaTable(equipFile).equipDataTb

// 舰娘百科「图纸」栏里的材料名 → 插件材料 key + 显示全名
const MATERIALS = {
  改装设计图: ['blueprint', '改装设计图'],
  试制甲板用弹射器: ['catapult', '试制甲板用弹射器'],
  战斗详报: ['report', '战斗详报'],
  新型航空兵装资材: ['aviationMat', '新型航空兵装资材'],
  新型兵装资材: ['armsMat', '新型兵装资材'],
  新型火炮兵装资材: ['gunMat', '新型火炮兵装资材'],
  新型炮熕兵装资材: ['gunMat', '新型火炮兵装资材'],
  新版火炮兵装资材: ['gunMat', '新型火炮兵装资材'],
  海外舰最新技术: ['tech', '海外舰最新技术'],
  新型高温高压锅炉: ['boiler', '新型高温高压缶'],
  新型高温高压缶: ['boiler', '新型高温高压缶'],
  开发资材: ['devMat', '开发资材'],
  高速建造材: ['instantBuild', '高速建造材'],
  高速建造资材: ['instantBuild', '高速建造材'],
  改修资材: ['screw', '改修资材'],
  工厂资源: ['arsenal', '工厂资源'],
}
const EQUIP_ALIASES = { 熟练瞭望员: 129, '潜水艇搭载电探&防水式望远镜': 210 }

const equipByName = new Map()
const equipNameById = new Map()
for (const code of Object.keys(equipTb)) {
  const e = equipTb[code]
  if (!e) continue
  if (e['中文名'] && !equipByName.has(e['中文名'])) equipByName.set(e['中文名'], Number(e.ID))
  if (e['中文名'] && !equipNameById.has(Number(e.ID))) equipNameById.set(Number(e.ID), e['中文名'])
}
const findEquipId = (name) => EQUIP_ALIASES[name] || equipByName.get(name) || 0

const forms = {}
const errors = []
const stats = { forms: 0, items: 0, equipment: 0 }

for (const code of Object.keys(shipTb)) {
  const form = shipTb[code]
  const id = Number(form.ID)
  const t = form['改造']
  if (!id || !t) continue
  const nextCode = t['改造后']
  if (typeof nextCode !== 'string' || nextCode === '-1' || nextCode === '0') continue
  const nextForm = shipTb[nextCode]
  const nextId = nextForm ? Number(nextForm.ID) : 0
  const level = Number(t['等级']) || 0
  if (!nextId || !level) continue

  const items = []
  const text = t['图纸'] != null ? String(t['图纸']).trim() : ''
  if (text) {
    for (const token of text.split(/\s+/).filter(Boolean)) {
      const m = token.match(/^(.*?)(?:x|X)(\d+)$/)
      if (!m) { errors.push(['bad-token', code, token]); continue }
      const name = m[1]
      const count = Number(m[2])
      if (MATERIALS[name]) {
        const [key, label] = MATERIALS[name]
        items.push({ kind: 'material', key, name: label, count })
        continue
      }
      const starMatch = name.match(/^(.*?)(?:\((★[^)]*)\))?$/)
      const base = starMatch[1]
      const starText = starMatch[2] || ''
      const equipId = findEquipId(base)
      if (!equipId) { errors.push(['unknown', code, token]); continue }
      let starMin = 0
      if (/★\s*MAX/i.test(starText)) starMin = 10
      else {
        const sm = starText.match(/★\s*\+?\s*(\d+)/)
        if (sm) starMin = Number(sm[1])
      }
      const displayBase = equipNameById.get(Number(equipId)) || base
      items.push({
        kind: 'equipment',
        key: `equip:${equipId}:${starMin}`,
        name: starText ? `${displayBase}(${starText})` : displayBase,
        equipId,
        starMin,
        count,
      })
      stats.equipment++
    }
  }

  // 正向改造：目标形态的「改造前」正好是当前形态；否则为形态互转（往回改）
  const forward = !!(nextForm && nextForm['改造'] && nextForm['改造']['改造前'] === code)

  forms[String(id)] = {
    code,
    name: form['中文名'] || form['日文名'] || String(id),
    stype: Number(form['舰种']) || 0,
    next: {
      id: nextId,
      name: (nextForm && nextForm['中文名']) || (nextForm && nextForm['日文名']) || String(nextId),
      stype: (nextForm && Number(nextForm['舰种'])) || 0,
      level,
      ammo: Number(t['弹药']) || 0,
      steel: Number(t['钢材']) || 0,
      forward,
      items,
    },
  }
  stats.forms++
  stats.items += items.length
}

if (errors.length) {
  console.error('有无法解析的条目：', errors.slice(0, 20))
  process.exitCode = 1
}

const today = new Date()
const fetchedAt = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
fs.writeFileSync(
  outFile,
  JSON.stringify(
    {
      source: '舰娘百科（zh.kcwiki.cn）模块:舰娘数据 / 模块:舰娘装备数据改',
      fetchedAt,
      forms,
    },
    null,
    1
  )
)
console.log(`已生成 ${path.relative(root, outFile)}：${stats.forms} 个形态 / ${stats.items} 个材料项 / ${stats.equipment} 条装备要求`)
