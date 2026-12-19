/*
  改造材料检查 —— 改造数据在线更新

  流程：
    1. 用 MediaWiki API 查询「模块:舰娘数据」「模块:舰娘装备数据改」的最新 revid
    2. 与本地快照的 revision 比较；相同则无需下载
    3. 不同则下载两个模块的 Lua 原文，用 kcwiki-builder 重新生成 forms
*/
import https from 'https'
import { buildWikiForms } from './kcwiki-builder'

const API_URL =
  'https://zh.kcwiki.cn/api.php?action=query&prop=revisions&rvprop=ids%7Ctimestamp&format=json&formatversion=2&titles=' +
  encodeURIComponent('模块:舰娘数据|模块:舰娘装备数据改')

const rawUrl = (title) =>
  `https://zh.kcwiki.cn/index.php?title=${encodeURIComponent(title)}&action=raw`

const SHIP_TITLE = '模块:舰娘数据'
const EQUIP_TITLE = '模块:舰娘装备数据改'

const fetchText = (url, redirects = 5) =>
  new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'poi-plugin-remodel-check/1.0 (poi plugin; kcwiki data updater)',
          'Accept-Encoding': 'identity',
        },
      },
      (res) => {
        const status = res.statusCode || 0
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirects > 0) {
          res.resume()
          const next = new URL(res.headers.location, url).toString()
          fetchText(next, redirects - 1).then(resolve, reject)
          return
        }
        if (status !== 200) {
          res.resume()
          reject(new Error(`HTTP ${status}`))
          return
        }
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        res.on('error', reject)
      }
    )
    req.setTimeout(30000, () => req.destroy(new Error('请求超时')))
    req.on('error', reject)
  })

export const fetchLatestWikiRevision = async () => {
  const text = await fetchText(API_URL)
  let json
  try {
    json = JSON.parse(text)
  } catch (error) {
    throw new Error('舰娘百科接口返回异常')
  }
  const pages = (json && json.query && json.query.pages) || []
  const findPage = (title) => pages.find((page) => page && page.title === title)
  const shipPage = findPage(SHIP_TITLE)
  const equipPage = findPage(EQUIP_TITLE)
  const shipRev = shipPage && shipPage.revisions && shipPage.revisions[0]
  const equipRev = equipPage && equipPage.revisions && equipPage.revisions[0]
  if (!shipRev || !equipRev) throw new Error('未找到舰娘百科改造数据模块')
  return {
    revision: `${shipRev.revid}|${equipRev.revid}`,
    timestamp: shipRev.timestamp || '',
    equipTimestamp: equipRev.timestamp || '',
  }
}

const todayString = () => {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const fetchWikiSnapshot = async (revisionInfo) => {
  const [shipLua, equipLua] = await Promise.all([
    fetchText(rawUrl(SHIP_TITLE)),
    fetchText(rawUrl(EQUIP_TITLE)),
  ])
  const built = buildWikiForms(shipLua, equipLua)
  if (built.errors.length > 0) {
    throw new Error(`解析到 ${built.errors.length} 个未知条目：${built.errors[0].join(' ')}`)
  }
  return {
    source: '舰娘百科（zh.kcwiki.cn）模块:舰娘数据 / 模块:舰娘装备数据改',
    fetchedAt: todayString(),
    revision: (revisionInfo && revisionInfo.revision) || '',
    forms: built.forms,
    stats: built.stats,
  }
}
