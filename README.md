# 改造材料检查（poi-plugin-remodel-check）

[poi](https://github.com/poooi/poi) 插件：列出已满足改造等级的舰娘及所需材料，并对照现有库存算出不足。

## 功能

- **目标形态可选**：每行可在「目标形态」下拉里选择改造链上的任意后续形态（如 大和改 → 大和改二 → 大和改二重），默认选当前等级可达的最远形态；材料与等级要求按路径累计（多段改造会累加）
- **舰种区分**：舰娘与目标形态都带舰种标签（如 光荣改（正规空母）→ 光荣改（战舰）），同名不同舰种的形态可区分
- **材料按列**：每个材料一列、带图标，显示 `需 N` 与 `有 M / 缺 Z`；表头按「资源 / 道具 / 装备」三类分组（资源=弹药/钢材/开发资材/高速建造材/改修资材，道具=设计图等道具，装备=新型高温高压缶及改造要求的装备），材料汇总表也带类别列；装备要求按装备与改修星数统计
- **隐藏列**：工具栏点「列设置」可勾选显示/隐藏任意材料列，隐藏选择按提督 ID 保存，重启 poi 仍保留；「全部显示」一键恢复
- **不改造标记**：行内点「不改造」即标记并从统计中排除，可勾选「显示已标记不改造」查看/取消；标记与目标形态按提督 ID 保存到 `%APPDATA%\poi\remodel-check\<提督ID>\state.json`，重启 poi 仍保留
- **未达等级**：按当前等级从高到低排序；也可在「目标形态」里选更高的形态，该舰娘会进入未达等级页
- **材料汇总**：按「可改造」页计入的已达标舰娘（排除标记为不改造的）各按所选目标形态改造一次汇总，与库存对比并标出不足；未达等级舰娘不计入
- **形态互转**：只把「往回改」算互转（如 铃谷航改二 → 铃谷改二、大和改二重 → 大和改二、加贺改二护 → 加贺改二），默认不进入目标选项；正向改造（铃谷改二 → 铃谷航改二、加贺改二 → 改二戊 → 改二护）正常可选；勾选顶部「允许选择形态互转目标」后才可选互转目标
- **改装设计图**：可用数 = 持有设计图 + ⌊勋章 ÷ 4⌋
- **自动刷新**：每秒比对 poi store，舰娘/道具/资源/装备有变化时重算

## 安装

`npm install poi-plugin-remodel-check`，或复制整个 `poi-plugin-remodel-check` 文件夹到 `%APPDATA%\poi\plugins-extra\node_modules\`，完全关闭 poi（含托盘）后重开，在插件列表启用「改造材料检查」。窗口模式，不依赖第三方 npm 包。

## 数据来源

- **改造信息**：优先用 `data/kcwiki-remodels.json`（由 [舰娘百科](https://zh.kcwiki.cn/) 的「模块:舰娘数据」「模块:舰娘装备数据改」整理，快照 2026-12-19），含游戏主数据还没有的新形态与装备要求；未收录的舰娘回退到游戏主数据 + 附加材料表
- **库存**：弹药/钢材 `info.resources[1]/[2]`；高速建造材/开发资材/改修资材 `info.resources[4]/[6]/[7]`；其余道具 `info.useitems`；装备（新型高温高压缶及改造要求的装备）`info.equips`，按装备 id 与改修星数统计（含已装备）
- **图标**：资源/道具类用 `assets/material-icons/item-*.png`（取自游戏 `common_itemicons` 精灵图，与「信息中心」插件同款图标），弹药/钢材用 poi 自带资源图标；装备类（新型高温高压缶及改造要求的装备）用 poi 装备图标（按装备的图标类型 `api_type[3]` 取图标）

## 更新改造数据

- 插件启动时会自动查询舰娘百科两个模块的最新修订版本（只比对 revid，不相等才下载 Lua 原文并重建快照），也可随时点顶部「更新改造数据」按钮手动检查；更新成功后写入 `data/kcwiki-remodels.json` 并立即刷新界面
- 也可以手动运行工具重新生成快照（插件根目录执行）：

```bash
curl -L "https://zh.kcwiki.cn/index.php?title=模块:舰娘数据&action=raw" -o tools/cache/kcwiki_shipdata.lua
curl -L "https://zh.kcwiki.cn/index.php?title=模块:舰娘装备数据改&action=raw" -o tools/cache/kcwiki_equipdata.lua
node tools/build-kcwiki-data.cjs
```

- `模块:舰娘数据`：每艘舰娘的 `中文名 / 舰种 / 改造{等级,弹药,钢材,改造前,改造后,图纸}`
- `模块:舰娘装备数据改`：装备中文名与 ID（用于解析改造要求里的装备及名称）

## 注意

- 装备要求按持有装备的改修星数统计（★MAX 按 +10 计），包含已装备的
- 读不到的库存显示「未知」，不会当成 0
- poi 的道具库存不保证实时，刚消耗过可回母港或打开游戏道具页同步后点刷新

## 许可

MIT。`data/remodel-extra-costs.json` 来自 [poi-plugin-navy-album](https://github.com/poooi/plugin-navy-album)（MIT）；`assets/material-icons/item-*.png` 裁自游戏 `common_itemicons` 图标；`data/arsenal-costs.json` 数值来自 [poi-plugin-rika-misc-utils](https://www.npmjs.com/package/poi-plugin-rika-misc-utils)（GPL-3.0）；`data/kcwiki-remodels.json` 数据来自舰娘百科。
