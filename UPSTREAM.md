# 上游同步规则

上游仓库：`dsh-market/dsh-market`
本地仓库：`dshcrate/dsh-crate`（远端 `origin`）

原则：**不整包 merge，不照抄版本号，只按提交搬需要的东西。**

触发同步的三种情况，除此之外不动：

1. 宿主 `dsh` 升级导致 API 不兼容
2. 上游修了我们需要的 bug（安装、滚动、吸顶、图标、升级链路等）
3. 上游发布安全修复

## 固定动作

```bash
# 1. 拉取上游标签
git fetch upstream --tags

# 2. 看两个版本之间改了什么
git log --oneline --no-merges v1.73.16..v1.73.17
git diff --stat v1.73.16..v1.73.17

# 3. 判断单个提交的改动面
git show --stat <sha>

# 4. 只搬需要的提交（冲突时手工合并，禁止 --theirs 整段覆盖）
git cherry-pick <sha>

# 5. 三道门
npm test
npm run typecheck
npm run build:client
```

`npm test` 会跑 `tests/brand-guard.spec.ts`，品牌、数据源、三语文案、视觉几何、赞助商开关共 32 项断言，任何一项红都说明同步把本地定制覆盖了。

## 分类与处理

| 上游改动类型 | 处理方式 |
|---|---|
| 宿主 API 兼容、启动崩溃、安装/升级逻辑 | 必须跟，优先 cherry-pick |
| 插件页 / 设置页 bugfix | 跟，但落到本地定制 UI 上手动适配 |
| 纯品牌、文案、发布脚本、版本号、README | 跳过 |
| 大范围重命名 / 重构（包名、namespace 批量替换） | 不整段照抄，只提取功能点重写 |

## 文件边界

| 路径 | 策略 |
|---|---|
| `src/`（`src/client/` 除外） | 可以直接搬 |
| `src/client/` | 本地定制 UI，**不整体覆盖**；只手工移植单个修复 |
| `src/client/locales.ts` | 三语文案与品牌措辞，任何覆盖都要人工核对 |
| `client/client.js` | 构建产物，搬完源码后跑 `npm run build:client` 重建 |
| `locale/*.json` | 插件元信息，保留本地描述 |
| `package.json` | 保留 `name: dsh-crate`、`version: 0.5.x`、`icon`、`repository`、`files` |
| `src/crate-catalog.ts` | 本仓专属目录适配层（含 `fc → functionalCategories` 功能分类），上游没有；禁止删除或替换 |
| `tests/crate-catalog.spec.ts` | 本仓专属适配层测试（含功能分类映射与回退），上游没有；禁止删除或替换 |
| `src/client/market-data.ts` | 功能分类筛选与卡片单分类（`cardCategory`），上游改动只手工移植 |
| `src/client/market-render.tsx` | 卡片只渲染一个分类标签；最近收录的赞助商 logo 与点击上报必须用 `SHOW_SPONSORS` 门控 |
| `src/client/market-install.ts` | 赞助商置顶 `withSponsoredFirst` 必须随 `SHOW_SPONSORS` 关闭 |

## 本仓专属文件与目录契约

上游没有下面这些文件，同步时不得删除或替换：

| 路径 | 作用 |
|---|---|
| `src/crate-catalog.ts` | crate 紧凑目录（`entries` + `i/n/d/s/...`）→ 内部 `Registry` 的唯一桥接层 |
| `tests/crate-catalog.spec.ts` | 桥接层测试，覆盖字段映射与脏输入回退 |

目录条目契约：`dsh-crate.json` 每条带 `a`（我方首次收录时间，ISO），由网页端 `dshcrate-web` 的 `MarketEntry.a` 生成；`asCratePlugin` 必须把 `row.a` 映射到 `added`，缺失、空串、非法日期或非字符串一律退回 `''`。

卡片图片契约：`dsh-crate.json` 可选带 `sh`（最多 3 张精选截图）与 `ic`（图标），由网页端从上游目录保留并经 `enrichCatalogMedia` 全量回填；`asCratePlugin` 映射到 `screenshots` / `icon`，只收 https、去重、最多 3 张，缺失就不设置。不从 README 逐卡抓图，没有精选图就保持纯文字卡片。

客户端依赖这个字段：

- 「最近收录」按 `added` 最近 7 天过滤，空值会被跳过
- 「收录时间」排序用 `added-desc` / `added-asc`，空值排在后面

同步后若这两处同时失效，先查 `a → added` 映射，不要先怀疑客户端。网页端改了字段名，插件端必须同步跟进。

### 功能分类契约（2026-12-05 加）

`dsh-crate.json` 可选带 `fc`（功能分类 id 数组），由网页端生成、插件端消费。它与 `category`（类型）是两个维度，必须分开存放。

| id | 中文 | 英文 | 网页端命中标签 |
|---|---|---|---|
| `mcp` | MCP与集成 | MCP & Integrations | mcp、工具集成 |
| `ai` | AI与模型 | AI & Models | AI 助手、模型配置、模型适配、llm、视觉理解、多模态 |
| `efficiency` | 效率与快捷 | Efficiency | 效率提升、快捷操作、工作流增强、零配置 |
| `memory` | 会话与记忆 | Sessions & Memory | 会话管理、状态持久化、memory、上下文 |
| `ui` | 界面增强 | Interface | 前端增强、设置面板、可视化、界面美化、交互体验、sidebar |

- 顺序即契约：`plugin → skill → theme → mcp → ai → efficiency → memory → ui → other`，`other` 永远最后。网页端按此顺序写 `fc`，插件端 `CATEGORY_ORDER` 必须一致。
- 只对 `cordis-plugin` 输出；`skill` / `theme` / `unknown` 不带功能分类。
- 插件端 `asCratePlugin` 把 `fc` 解析到独立的 `functionalCategories`（白名单、去重、固定顺序），**不要合并进 `category`**；`category` 继续只表示类型。
- 顶部 chips 来自 `Registry.categories`；`visiblePlugins` 按 `category + functionalCategories` 联合筛选。
- 卡片只显示一个分类：`cardCategory` 返回 `functionalCategories[0]`，没有时退回 `pluginCategories[0]`；`market-render.tsx` 不得再遍历渲染全部 category。
- 网页端来源：`dshcrate-web/packages/collector/src/functional-categories.ts`（规则）与 `emit.ts`（写 `fc`），字段定义在 `packages/schema/src/index.ts` 的 `MarketEntry.fc`。字段改名或调整顺序时，两侧必须同一轮同步。
- 兼容性：旧客户端忽略 `fc`；新客户端在旧数据上只显示原 4 类。网页端数据先上线、插件端后发版，双向安全。

本轮涉及的本地文件：

| 侧 | 路径 | 作用 |
|---|---|---|
| 插件端 | `src/crate-catalog.ts` | `fc` → `functionalCategories`、分类字典与顺序 |
| 插件端 | `src/registry.ts` | `RegistryPlugin.functionalCategories` 类型 |
| 插件端 | `src/client/market-data.ts` | 功能分类筛选、`cardCategory` |
| 插件端 | `src/client/market-render.tsx` | 卡片只渲染一个分类 |
| 网页端 | `packages/schema/src/index.ts` | `FunctionalCategory` 与 `MarketEntry.fc` |
| 网页端 | `packages/collector/src/functional-categories.ts` | 标签 → 功能分类规则 |
| 网页端 | `packages/collector/src/emit.ts` | `toMarketEntry` 输出 `fc` |

## 保护机制

目的：上游同步时，凡本地定制一律不自动覆盖；被覆盖时测试立即变红，不靠肉眼检查。

### 保护清单 `sync/protected.json`

列出禁止整文件覆盖的路径，字段为 `path` / `why` / `merge`。同步脚本读取该文件；命中的文件只输出 diff，不写盘，由人工逐块合并。

覆盖范围：数据源地址、插件身份与自识别集合、三语文案、插件端界面、滚动与吸顶样式、导航图标、构建产物、插件元信息、包身份、logo、目录适配层、最近收录契约与功能分类契约。

### 防护断言

`tests/brand-guard.spec.ts` 共 32 项，随 `npm test` 运行：

| 组 | 覆盖内容 | 数量 |
|---|---|---|
| A | 身份与升级 | 9 |
| B | 数据源 | 1 |
| C | 品牌文案 | 10 |
| D | 视觉与几何 | 4 |
| E | 设置页布局与滚动（吸顶与背景色、无内层滚动、吸顶变量） | 3 |
| F | 导航图标（行选择器、尺寸与掩膜、标记与清除） | 3 |
| G | 赞助商开关（`withSponsoredFirst` 必须随 `SHOW_SPONSORS` 关闭） | 1 |

上游同步后若 E/F/G 变红，说明设置页吸顶、导航背景色或图标定制、赞助商置顶开关被覆盖，按清单恢复后再提交。

## 已知坑

- 上游和本地都改过的文件（`locales.ts`、`MarketSection.tsx`、`client.js`）cherry-pick 必冲突，必须逐块手工合并
- 上游版本号是 `1.73.x`，本地是 `0.5.x`；不要引入上游版本号、tag、包名
- 上游的品牌字符串（`dsh-market`、`Plugin Market`、`插件市场`）不能进入 `src/client` 与 `locale`
- v1.74.0 起上游文案改用通用词，品牌回写还要覆盖 `plugin market`（小写）、`プラグインマーケット`、`dsh-plugin-catalog` 索引地址与 `plugin_market` 工具名；`locales.ts` 直接以本地 HEAD 为准、只补上游新增键，比逐条改文案稳
- 品牌统一后，上游测试里的包名 `dshmarket` 与头部仓库链接文字都会变成 `dsh-crate`，`queryByText('dsh-crate')` 这类整屏断言会误命中链接；改用 `queryByTitle('dsh-crate')` 或限定行元素
- `src/client/sponsors.generated.ts` 已纳入保护清单；同步后仍要确认 `SHOW_SPONSORS=false` 还在，且 `client.js` 里没有 `qiniu` 等赞助商数据
- 上游的 registry / catalog 源地址不能覆盖 `src/regions.ts` 里的 `CATALOG_OFFICIAL`
- 插件页整页滚动和底部 64px 跟随上游，不是本地定制；同步时不要回贴，也不要为它们单独改断言
- 品牌回写必须在**所有合并完成后**统一再跑一遍：合并会把上游新片段带进 `src`/`tests`/`locale`，合并前替换会漏；CSS 里的 `data-dsh-market-*` 属性名是最容易漏的点（2026-11-19 漏了两条吸顶规则）
- 替换后要修语法：对象键 `{ dsh-crate: … }` 加引号，属性访问 `x.dsh-crate` 改成 `x['dsh-crate']`
- v1.77 起 AI 功能依赖宿主 `llm` / `commands` 服务：`src/index.ts` 的 `setModelAccess` 与 `ctx.inject(['commands'])` 不能丢；旧宿主会自动降级为“没有模型”，不要删降级分支
- `search-synonyms.ts` 已从 `src/client/` 移到 `src/`，同步时删除旧文件并更新两处 import，避免重复模块
- 构建产物也要查：`client/client.js` 中上游品牌必须为 0，`lib/registry.js` 必须含 `parseCatalog`；再用 `lib/registry.js` 的 `loadRegistry()` 真实加载一次线上目录，确认 `entries` 桥接可用
- 非保护文件按文件清单 checkout，不要 `git checkout <tag> -- tests` 整目录覆盖，否则会冲掉本地定制测试（品牌防护、滚动、图标、拓扑适配）
- `src/client/MarketHead.tsx` 顶部 logo 固定 `size={15}` + `translateX(2px)`；上游 v1.73.24 起是 18px 且无位移，cherry-pick 后会覆盖，必须回贴（brand-guard 17b 会拦）。投稿链接固定 `https://dshcrate.com/submit`，不要退回首页
- v1.78 起新增企业策略/目录/离线导入：`src/policy.ts`、`src/catalogs.ts`、`src/npmrc.ts`、`src/offline.ts`、`src/client/CatalogsPanel.tsx`、`SourceParts.tsx`、`source-status.ts`、`org-policy.ts`。新路由 `/dsh-crate/catalogs`、`/dsh-crate/catalogs/add`、`/dsh-crate/catalogs/remove`、`/dsh-crate/offline/import` 要按本地品牌回写
- `src/telemetry.ts` 的组织策略检查必须排在本地开关之前，但本地默认仍是开启；环境变量保留 `DSH_CRATE_TELEMETRY` / `DSH_CRATE_TELEMETRY_URL`，不要退回 `DSH_MARKET_*`
- `src/regions.ts` 的策略 mirrors 可以覆盖区域与环境，但本地目录仍只有一份 `https://dshcrate.com/data/dsh-crate.json`；不要把上游的 npm 目录包重新带回来
- `src/registry.ts` 的 `parseCatalog` 分派（crate 的 `entries` 与上游的 `plugins`）不能丢；`src/routes.ts` 继续用 `statePath`，不要退回 `.dsh-crate` 拼接
- `src/client/comments.ts` 的 giscus 配置是本地值：`dshcrate/dsh-crate`、`R_kgDOVeu1VA`、`Announcements`、`DIC_kwDOVeu1VM4DLuXo`；上游同步后要回贴。仓库 Discussions 已开启，giscus 只装在 `dsh-crate` 仓库
- `tsdown.config.ts` 的 `const id` 必须是 `dsh-crate`；上游 v1.80 是 `dshmarket`，构建后 `client/client.js` 头必须是 `window.__ModuleLoader__.load({ id: "dsh-crate"`，否则 normalize 会直接报错
- v1.79 起入口默认值改为：设置页入口默认关闭，Plugins 页签与侧栏默认开启；这是上游产品决定，不要无理由改回
- v1.80 的 self-reload 路由是 `/dsh-crate/reload-self`，安装包回退名是 `dsh-crate`；`src/self-reload.ts`、`src/client/client-version.ts`、`AddMenuMarketItem.tsx` 同步后要按本地品牌检查
- v1.80.1 起 e2e 不再假设设置页入口始终可见：`tests/web/scaffold.ts` 先走侧栏/Plugins 页签，只有确实需要设置页时才调用 `enableMarketSettings()`；`tests/catalogs.spec.ts` 用原生路径 + `pathToFileURL`，Windows 不再依赖 POSIX 字面量
- v1.80.3 起宿主请求网关优先用 `connection.admit`（`src/index.ts` 的 `gateScope` + `src/http.ts` 的 `admissionFacts`）；这段必须逐块合并，丢掉会让 0.2.3 宿主所有市场路由 403
- v1.80.3 新增 `tests/setup/jsdom-storage.ts`（Node 26 `localStorage` 遮蔽修复）；本仓原有的 `tests/setup/storage-globals.ts` 仍保留，`vitest.config.ts` 两者都挂，`jsdom-storage` 在前
- v1.80.2/3 的赞助商数据取上游 `sponsors.json` 与 `assets/partners/modelgo-*.svg`，但 `src/client/sponsors.generated.ts` 必须保留 `SHOW_SPONSORS = false`；`tests/web/sponsor-sidebar.e2e.ts` 在本地按 `SHOW_SPONSORS` 跳过，否则必红
- 外部赞助商 URL（如 `https://dsh-market.hualong-ai.com/`、`utm_source=dsh-market`、`campaign_id=dsh-market`）不做品牌回写；只回写代码标识、路由与产品名。2026-11-28 批量回写曾误改 `src/client/sponsors.generated.ts` 的 `campaign_id`，该文件应整份保持 HEAD，不参与品牌替换
- `src/crate-catalog.ts` 的 `a → added` 映射是「最近收录」和「收录时间」排序的唯一数据来源；上游没有这个文件，`a` 字段由网页端 `MarketEntry.a` 生成。同步时不要删除本仓专属文件，也不要把 `added` 改回空串（2026-11-25 加）
- v1.84.2 起 `MarketTabs.tsx` 的最近收录会自动翻页；该文件还有两处本地路由定制（`/dsh-crate/backup`、`/dsh-crate/webdav`），整文件取上游后必须回贴，否则备份与 WebDAV 会打到不存在的 `/dsh-market/*`
- v1.81.0/1 的 `sponsored-plugins` 置顶必须在 `market-install.ts` 调用处按 `SHOW_SPONSORS` 关闭；只关 logo 会继续把赞助商插件放到「最近收录」最前面
- v1.85.0 起 `MarketLayout.tsx` 上游自带「任一高度非有限或 ≤0 就跳过平衡」的守卫，已覆盖本地 jsdom 保护；合并时直接用上游守卫，不要回贴旧的 `every(height => height === 0)` 判断
- v1.85.0 的 `desktop-update.e2e.ts` 已按 settings / restart / reinstall / in-place 四种宿主模式分支，不再需要本地 `<0.2.1` 跳过；合并后不要回贴旧的 `describe.skipIf` 门
- v1.85.0 品牌回写还要覆盖大写环境变量 `DSH_MARKET_*`、行首对象键 `dsh-crate:`、属性访问 `.dsh-crate`；`tests/brand-guard.spec.ts` 与 `tests/web/desktop-settings.e2e.ts` 的禁用词和历史正则不能参与批量回写，否则防护会自伤
- `routes.ts` 的 `settledRoutes` + `buildRouteTable()` + try/catch 是 #1309 的注册失败清理逻辑，必须保留；路由路径继续用 `/dsh-crate/*`
- v1.85.0 新增 `findPluginCommand` 配置（`src/index.ts` 的 type、zod 与提前 return）和 `official-desktop.ts` 的 `updatable` 兼容行，逐块合并，不要整文件覆盖
- v1.85.0 的 `self-reload-banner.e2e.ts` 会断言确认对话框按钮；本仓文案是「Reload Plugin Crate now」，测试里的上游 `Reload market now` 要同步改，否则 0.2.x 的 web-e2e 会超时
- v1.85.1 起市场自更新改走 `updateMarketInPlace(manager, ..., plan)`：有 launcher pnpm 或 Git spec 时原地覆盖，失败保留旧版本；`selfSwapped` 字段已从 `official-desktop.ts` 删除，`routes.ts` 里的读取分支成为无害死代码，不要反向补回
- v1.85.1 的 `official-desktop.ts` 新增 `canStartOverlay`、`listVersions` 校验和 `withIdleProfileAsync` 锁；合并时保留本地 `SELF_NAMES={'dsh-crate'}`、`Symbol.for('dsh-crate.*')` 三个槽位、`console.warn('dsh-crate: ...')` 前缀与 `/dsh-crate/status` 注释
- v1.85.1 的测试仍以 `dshmarket`/`dsh-market` 为样本包名，取入后要把这两个词全部回写为 `dsh-crate`（含 `it.each` 两个参数、`node_modules/` 路径、journal 断言），否则用例会走非自身分支而失败
- v1.85.1 的 `desktop-update.e2e.ts` 新增 `DSHM_E2E_DESKTOP_PNPM` 开关；这是测试脚手架约定，不参与品牌回写，保持原名
- v1.85.2 新增 `/dsh-market/startup-repair/dismiss` 路由（`routes.ts`）与 `market-sync.ts` 的同名 fetch，本地必须一起改成 `/dsh-crate/startup-repair/dismiss`，只改一边会 404
- v1.85.2 再次踩到大写环境变量：`DSH_MARKET_INSTALL_TIMEOUT_MS`（`dsh-cli.ts`）、`DSH_MARKET_HOT_MOUNT_TIMEOUT_MS`（`hot.ts`）、`DSH_MARKET_POLICY`（测试）必须回写为 `DSH_CRATE_*`，否则超时用例和 org-policy 用例会整组失败
- v1.85.2 的测试回写同样会产生行首/对象键 `dsh-crate:` 与属性访问 `.dsh-crate`：`tests/client/market-section.client.spec.tsx`、`flows.spec.ts`、`install.spec.ts` 批量回写后必须扫描并改成 `'dsh-crate':` / `['dsh-crate']`，否则 Vite 直接 PARSE_ERROR
- v1.85.2 的 `market-section.client.spec.tsx` 用 `queryByText('dsh-crate')` 断言市场自身不在 Installed，会命中头部仓库链接；必须改回 `queryByTitle('dsh-crate')`
- v1.85.2 起 GitHub 子包安装/回滚支持 `#path:` + commit（`acceptsManagedAddTarget`）；`official-desktop.ts` 的 `installedGithubSubpackage` 与 `routes.ts` 的 `beforeVersion` 回滚校验要一起保留
- v1.86.0 新增 `policy` 配置（cordis.yml 的 `policy` 路径）与策略字段 `deny`/`sponsors`/`selfUpdate`/`submitUrl`；`policy.ts` 的 `DSH_MARKET_POLICY` 与 `/etc/dsh-market/`、`<DSH_HOME>/dsh-market/`、`%ProgramData%\dsh-market` 必须回写为 `dsh-crate`
- v1.86.0 的 `MarketHead.tsx` 投稿链接改为策略驱动：默认值必须保持 `https://dshcrate.com/submit`，`policy.submitUrl` 为字符串时优先、为 false 时隐藏；logo 15px 与 `SHOW_SPONSORS &&` 赞助商门控继续保留
- v1.86.0 的 `market-install.ts` 取上游后必须回贴 `SHOW_SPONSORS ? withSponsoredFirst(...) : recent`；只关 logo 不够，`brand-guard` 第 33 项会拦
- v1.86.0 的 `tests/catalogs.spec.ts` mock host 上游是 `awesome-dsh-plugin.com`，本地要改成 `dshcrate.com` 且完整 URL 是 `https://dshcrate.com/data/dsh-crate.json`
- v1.86.0 的 `tests/sponsors-readme.spec.ts` 依赖本仓没有的 `scripts/sponsors.mjs` 与上游 README，跳过不取
- v1.86.0 起 `brand-guard` 第 17 项的投稿断言要匹配动态三元里的字符串 `'https://dshcrate.com/submit'`，不能要求静态 `href=`
- v1.86.1 新增 `src/catalog-served-cache.ts`：目录快照按来源 key 落盘 DSH_HOME，重启后仍先请求 origin，304 才复用；网络失败绝不能拿磁盘快照兜底。`registry.ts` 取上游时必须保留本地 `parseCatalog`（`isCrateCatalog`/`asCrateRegistry`）桥接，否则 crate 的 `entries` 载荷会被当成空目录
- v1.86.1 的 `tests/registry.spec.ts` 按上游「china 有 npm 目录包 + 两镜像 + 跨区兜底」写（`dsh-plugin-catalog`、`mirrors.cloud.tencent.com`、5/6/4 attempts）；本地 `regions.ts` 只有官方 JSON 单源，取入后必须回贴单源断言（2 attempts、`keeps the validator for the same URL across a region switch`），并删掉 npm 包/镜像用例；served 用例的 `OFFICIAL` 是 `https://dshcrate.com/data/dsh-crate.json`
- v1.86.1 再次带回 `tests/catalogs.spec.ts` 的 `awesome-dsh-plugin.com` mock host：本地要改成 `dshcrate.com`，完整 URL 是 `https://dshcrate.com/data/dsh-crate.json`（v1.86.0 已记过）
- v1.86.1 的 `tests/changelog.spec.ts` 目录 mock 只匹配 `plugins.json`/`dsh-plugin-catalog`，本地目录是 `dshcrate.com/data/dsh-crate.json`，必须补上 `dshcrate.com`，否则 release-history 用例整组拿不到目录条目
- v1.86.1 的批量回写 `dshmarket` → `dsh-crate` 会再次产生行首/对象键 `dsh-crate:` 与属性访问 `.dsh-crate`（`flows.spec.ts`、`updates.spec.ts`、`market-section.client.spec.tsx`），必须改成 `'dsh-crate':` / `['dsh-crate']`，否则 Vite 直接 PARSE_ERROR；`result.dsh-crate` 这类漏网会在运行期报 `crate is not defined`
- v1.86.1 上游把 `market-section.client.spec.tsx` 的自身不在 Installed 断言改回 `queryByText('dsh-crate')`，会命中头部仓库链接；必须继续用 `queryByTitle('dsh-crate')`（v1.85.2 已记过）
- v1.86.1 的 `find-plugin.ts` 提示词与错误文案用小写 `plugin market` 和中文「插件市场」，批量回写只处理大写 `Plugin Market`，取入后要手动改回「插件箱子 / plugin crate」；`routes.ts` 的 #1358 恢复失败文案同理
- v1.86.1 的 `routes.ts` 把上游 `['dshmarket','dsh-market']` 回写成两个相同的 `'dsh-crate'`（`selfPackageName`、self-uninstall 的 `selfName`），回写后要收敛成单元素判断
- 功能分类与类型分类必须分字段：不要把 `fc` 合并进 `category`，否则 `market-render.tsx` 会给每张卡片渲染最多 4 个额外标签（2026-12-05 方案审核时发现）
- 上游 `market-render.tsx` 的卡片页脚遍历 `pluginCategories(p)` 渲染全部标签；取入上游后必须回贴「只渲染 `cardCategory(p)` 一个」，否则卡片分类显示退化成多个
- 上游 `market-data.ts` 的 `visiblePlugins` 只按 `pluginCategories` 筛选；取入后必须合并 `functionalCategories`，否则点击顶部新 chips 结果为空
- 网页端 `functional-categories.ts` 与 `MarketEntry.fc` 是本仓专属；上游没有的功能分类不要删，网页端 collector 同步时不要覆盖 `emit.ts` 的 `fc` 输出
- `fc` 的顺序就是卡片显示顺序：网页端规则顺序、插件端 `FUNCTIONAL_IDS`、`CATEGORY_ORDER` 三处必须一致，改一处要三处同改
- 数据里的标签大小写/中英混杂，网页端映射必须 `trim().toLowerCase()`；标签来自采集 topics，不要用描述正文猜分类
- 上线顺序：网页端每日构建先产出 `fc`，插件端再发版；如果顺序反过来，新插件只会显示原 4 类，不会报错
- v1.87.1 是大版本（56 文件、+4699/−215）：`official-desktop.ts`、`routes.ts`、`index.ts`、`registry.ts` 改动量大，必须以上游为基底逐块回贴本地身份（`SELF_NAMES`、符号槽、`statePath`、`/dsh-crate/*`）
- v1.87.1 新增 `src/action-cards.ts` 与 `src/local-backup.ts`：品牌回写要覆盖 action-card 的 `name`/`provider`/提示词，以及本地备份状态路径 `<DSH_HOME>/dsh-crate/local-backup.json`
- v1.87.1 新增本地文件夹备份路由 `/dsh-crate/local-backup`，与既有 `/dsh-crate/backup`、`/dsh-crate/webdav` 并存；`market-groups-backup.ts` 里的上游 `/dsh-market/local-backup` 必须回写，否则请求 404
- v1.87.1 上游测试新增大量 `/dsh-market/install`、`/dsh-market/update`、`/dsh-market/installed` stub 与 `it.each(['dshmarket','dsh-market'])`；回写后必须检查重复别名，测试否则报 `no route`
- v1.87.1 起 `src/client/market-data.ts` 与 `market-render.tsx` 已在保护清单：上游新增的下载量拆分、`hostProvided`、`hostBusyNames` 只能逐块合并，并保留 `functionalCategories` / `cardCategory` 单分类
- v1.87.1 的 `package.json` 只改了 peer `@deepseek-ai/dsh-settings`（增加 `^0.2.3-alpha.1`）与版本号；本地保留 `dsh-crate` 身份与 0.6.x 版本
- v1.87.1 的 `telemetry/*`、`site/privacy*`、`SECURITY.md`、`.github/workflows/ci.yml`、`package-lock.json` 按既有规则跳过；本地 CI/遥测/站点文档不跟上游
- v1.87.1 新增日文 action-card 文案用 `プラグインマーケット`、英文用 `check in Market`，`brand-guard` 只校验 `ja.nav`，取入后要手动改成 `プラグインボックス` / `Plugin Crate`
- v1.88.0 新增 #898 分类分组（`src/client/market-category-groups.ts`）：分组直接使用目录 `categories` 字典，功能分类会自动成为可分组项；合并 `market-data.ts` / `market-render.tsx` 时必须保留 `functionalCategories` 与 `cardCategory` 单分类，不能退回按类型分类分组
- v1.88.0 的 `tests/client/market-section.client.spec.tsx` 仍假设卡片同时显示多个分类；本仓卡片只显示一个，取入后要把第二个分类断言改成 `queryByText(...)` 为 `null`
- v1.88.0 的赞助商测试（最近收录置顶、README 赞助商区块）在 `SHOW_SPONSORS=false` 下不适用；`tests/sponsors-readme.spec.ts` 的 README describe 已 `describe.skip`，`scripts/sponsors.mjs` 仅为测试取入，不运行站点生成
- v1.88.0 起 `src/client/SettingsCard.tsx` 的自更新读取用 `updates['dsh-crate']`；批量回写后不能出现 `updates.dsh-crate` 或 `activationOf(res).dsh-crate`，Vite 会在转换阶段直接报 PARSE_ERROR 或 ReferenceError
- `src/client/sponsors.generated.ts` 的外部赞助商 URL（`utm_source=dsh-market`、`dsh-market.hualong-ai.com`）不参与品牌回写；`client.js` 品牌自检只统计代码文案，不把赞助商 URL 计入
- v1.88.0 的最近收录赞助商 logo（`recentSponsorLogo`）与点击上报不读 `SHOW_SPONSORS`，只受组织策略与到期时间约束；本仓在 `market-render.tsx` 的 `recentTile` 用 `SHOW_SPONSORS ? sponsorOfPlugin(p) : undefined` 门控。重建后 `sponsored-plugins.ts` 会被整体 tree-shake，`client.js` 不再包含赞助商数据，品牌自检命中 0
- 品牌回写会把上游同一条件里的 `dshmarket` / `dsh-market` 双别名折叠成同一个 `'dsh-crate'`，留下 `x ?? x`、`a || a`、`a && a` 这类死条件；回写后必须逐处删掉重复项（v1.88.0 在 `SettingsCard.tsx`、`routes.ts`、`InstalledTab.tsx` 和两个测试里留下 6 处，2026-12-11 已清理）
- 新增源码模块会产出新的 `lib/*.js` 与 `lib/types/*.d.ts`（v1.88.0 的 `declaration-removal`、`row-conflicts`）；`npm run check` 重建后要按文件名把这些新产物一并加入提交，否则 `lib/` 与源码不一致
- v1.88.1 起 `tests/compatibility.spec.ts` 会读取 `package.json` 的 peer 范围与 `.github/workflows/ci.yml` 的 `dsh` 矩阵，断言矩阵里每个版本都满足 peer 范围；同步时必须同一轮把 `^0.3.0-alpha.1` 补进 `package.json` 与矩阵（本仓矩阵只加 `0.3.0-alpha.1` + Windows exclude，不补上游的 0.2.2/0.2.3 项），否则该测试必红
- v1.88.1 的 #1384 `reportDroppedBundles` 在 install、update、uninstall 三处共用；`market-install.ts` 已在保护清单，合并后要确认 `SHOW_SPONSORS` 门控与 `/dsh-crate/*` 路由仍在；install 侧 `droppedBundles` 非空时不再自动跳转 Themes
- v1.88.2 的 #1401 把恢复横幅的关闭从「每次启动」改成「按最新备份名 + 补丁 mtime 持久化」：`HostRecoveryBanner.tsx` 改用 `localStorage`（键仍是 `dshm-host-recovery-dismissed`），拉取状态时每轮重读一次；`host-recovery.ts` 新增 `currentMtimeMs` 字段与 `isEmptyPatchShell()`（空壳 = 文件缺失、只有注释、或空 YAML 数组 `[]`），判定不再看字节大小。客户端 `HostRecoveryView` 接口要同步加 `currentMtimeMs`，路由保持 `/dsh-crate/host-recovery` 与 `/dsh-crate/host-recovery/restore`
- v1.88.2 的 `host-recovery.ts` 新增对 `./check.ts` 的 `parsePatchFile` / `parsePatchText` 依赖（配置型补丁行也要能识别），合并时不能把这两个导出删掉
- v1.88.2 的 #1402 在 `check.ts` 新增 `notABundle`：只有「安装自带作用域」且清单完全没有 `dsh` 字段才算跳过行，并只记 warning；有 `dsh` 但没有 `patch` 的仍是 error。不要放宽成按名字判断
- v1.88.2 的 #1397 在 `official-desktop.ts` 新增 `stillInstalledAndDeclared()` 与 `missingNote()`：卸载步骤失败时按「构建是否还在 + `dependencies` 是否还声明」判定插件是否真的掉了，**不要**按 `dsh.profile.bundles` 行判断（宿主会先删该行）。合并时保留 `SELF_NAMES` 与 `console.warn('dsh-crate: ...')` 前缀
- v1.88.2 的 #1396 让 `updates.ts` 的检查失败条件变为 `byVersion === null && (latest === null || current === null)`；`InstalledTab.tsx` 单行失败改用新键 `updateCheckFailedTag`（三语已补，文案里的品牌词要以本地为准），整屏全失败时仍不显示行标签
- v1.88.2 的 #1384 把取消路径也纳入 `droppedBundles` 提示：`market-operations.ts` 的 `lostRows` 提前到取消分支之前计算，卸载分支条件变为 `body.reconciled === true || body.cancelled === true`；`market-install.ts` 取消且有丢失行时进 `warned` 状态并展开操作面板。两份文件都在保护清单，合并后确认 `SHOW_SPONSORS` 门控未丢
- 本仓在 v1.88.2 上新增了取消语义文案（上游仍复用「已完成」文案）：`bundleRowsLostNoteCancelled`、`installBundleRowsLostNoteCancelled`、`uninstallBundleRowsLostNoteCancelled` 三个键，只在 `body.cancelled === true` 时使用，中英日三语都要保留；同步时若上游改了这三个原始键，取消键要一起跟着改，否则文案会分叉
- v1.88.2 新增测试的 stub 与临时目录仍用上游品牌：`market-section.client.spec.tsx` 的 `/dsh-market/*` 四个用例要回写 `/dsh-crate/*`，`host-recovery.spec.ts` 的 `dsh-market-no-such-profile` 要回写 `dsh-crate-no-such-profile`
- v1.88.2 的 CI 改动只跟一半：`scripts/install-e2e-host.mjs` 增加 `@deepseek-ai/cordis-plugin-include: 1.0.10`（1.2.0 删了 `entryListSchema`，0.1.x 宿主装不上）；`.github/workflows/ci.yml` 矩阵加 `0.3.0-rc.1` 并保留 Windows exclude，不跟上游把 0.2.2-rc.5 挪进 exclude 的调整
- v1.88.2 的赞助商 SubRouter 只取数据与图片（`sponsors.json`、`assets/partners/subrouter*.png`、`sponsors.generated.ts` 手工合并），`SHOW_SPONSORS=false` 必须保留；重建后 `client.js` 里赞助商数据应被整体 tree-shake（`subrouter` / `qiniu` 命中 0）
- v1.88.2 的 `tests/setup/jsdom-storage.ts` 兼容 Node 25 的空 stub（`getItem` 不存在也要修复），本仓 `vitest.config.ts` 仍把它排在 `storage-globals.ts` 之前
- v1.88.3 的公共目录测试仍用上游地址：`tests/catalogs.spec.ts` 的 `awesome-dsh-plugin.com` 必须回写为 `dshcrate.com`，期望 URL 用 `https://dshcrate.com/data/dsh-crate.json`；品牌回写要包含 `awesome-dsh-plugin` 词根，否则 7 个 `loadRegistry` 用例会打真实网络并 404
- v1.88.3 的 `tests/compatibility.spec.ts` 断言 CI 矩阵包含 `0.3.0-rc.2`；本地 `.github/workflows/ci.yml` 必须同轮加入 `0.3.0-rc.2`（并加 Windows exclude），否则必红
- v1.88.3 是安全加固版：`routes.ts` 的 `build-env` 仅限本地、`restore` 强制策略/剥离生命周期脚本/保护 `.npmrc` 与 `pnpm-workspace.yaml`、`catalogs/add` 限制本地路径并在每一跳拦截云元数据/链路本地地址；`backup.ts` 拒绝 pnpmfile、`catalogs.ts` 远程强制 HTTPS+公网地址+3 次重定向、`dsh-cli.ts` 用 `buildEnvFromUnknown` 再清洗并让 `policy.mirrors.npm` 优先。合并 `routes.ts` 的 4 处冲突只保留 `[dsh-crate]` 前缀 + 上游 `routeErrorLogDetail`
- v1.88.3 的 `market-install.ts` 用 `useCompatibilityDemand` 接管兼容性需求，`MarketTabs.tsx` 改用 `compatible` / `hostVerdict`；合并后确认 `SHOW_SPONSORS` 门控与 `/dsh-crate/*` 路由仍在，`market-state.tsx` 不再传 `compatibilityDemandOwner`
- v1.88.3 把 `@deepseek-ai/dsh-acp-app`、`@deepseek-ai/dsh-sdk-app` 加进宿主内置包：`src/profile.ts`、`src/order.ts`、`src/check.ts` 的 `corePackageNames` 三处都要同步，少一处会把它们当社区插件计费/计数
- 以下上游原样函数超过 50 行，登记豁免，不因行数规则拆分（拆分会让后续同步冲突扩大，保持上游结构）：
  - `src/action-cards.ts` `registerMarketActionCards`（约 128 行）
  - `src/client/ActionCardBody.tsx` `MarketActionCardBody`（约 120 行）
  - `src/local-backup.ts` `readLocalFolderBackup`（约 69 行）
  - `src/routes.ts` `readNotificationLocalState`（约 97 行，#1463 通知快照缓存）
  - `src/client/InstalledHostPreview.tsx` `InstalledHostPreviewDialog`（约 238 行）与 `PreviewList`（约 69 行，#1451 兼容性预览）
  - `src/client/MarketLayout.tsx` `LightboxImage`（约 60 行，v1.88.8 灯箱预加载）
  - `src/profile.ts` `readInstalledRepoEvidence`（约 77 行，#1474 增加 `git+https` 身份识别后超限）
  - `src/tarball.ts`（v1.89.1 新增，上游原样英文注释；示例里的 `dsh-plugin-catalog` 是外部 npm 包名，不做品牌回写）
  - 上游原样新增模块（`src/installed-host-preview.ts`、`src/host-preview-versions.ts`、`src/client/InstalledHostPreview.tsx`）保留英文注释，与 `src/` 既有上游模块一致，不逐行翻译
  - `src/presets.ts` `planPreset`（约 75 行）、`applyPreset`（约 72 行）与 `src/patch.ts` `planPresetSwitchPatch`（约 51 行，v1.89.4 预设保护与加载顺序预览）
- v1.88.4 起取消分支的提示统一用非 Cancelled 文案：`market-operations.ts`（更新、卸载）与 `market-install.ts`（安装）三处必须用 `bundleRowsLostNote` / `installBundleRowsLostNote` / `uninstallBundleRowsLostNote`；本地保留的 `*RowsLostNoteCancelled` 三语键已无引用，留着不影响，但不要再接回代码，否则 #1384 用例红
- v1.88.4 新增 `tests/normalize-chunk-comments.spec.ts` 依赖 `scripts/normalize-chunk-comments.mjs`；只取测试不取脚本会 `Cannot find module`，该脚本属于测试依赖，必须同轮取入
- `sponsors.json` 只放外部赞助商链接，**禁止品牌回写**：本轮误把 `utm_source`/`campaign_id`/`channel` 与 `dsh-crate.hualong-ai.com` 等 9 处改成 `dsh-crate`，已恢复 `dsh-market`；赞助商隐藏时不会报错，但 `sponsors-readme.spec.ts` 的数据断言会红
- 品牌回写 regex 要覆盖**行首对象键**：多行对象里的 `dsh-crate:` 前一行没有 `{` 或 `,`，只按 `[{,]` 匹配会漏，产生 `backupManifest.json. = …` 这类 PARSE_ERROR（`flows.spec.ts`、`profile.spec.ts` 本轮各中一处）
- #1371 的卡片分类标签按钮在本仓只渲染首个分类（`cardCategory`）：上游测试点 `Skills`（第二个分类）会找不到按钮，按首个分类 `Tools` 断言，并相应放宽 `dsh-notify` 的可见性；`sponsors-readme.spec.ts` 的 MAILTO 用本地 `fkysly@gmail.com`，README 赞助商 describe 整块跳过

## 同步后品牌自检（每次必跑）

2026-11-24 同步 v1.80.3 时漏掉过下面几处，均已补回；下次同步按这张表逐项过：

- [ ] `grep -rn "plugin market" src/find-plugin.ts src/client tests/web --include='*.ts' --include='*.tsx'`：只允许 `tests/web/desktop-settings.e2e.ts` 的历史兼容正则；`src/find-plugin.ts` 的系统提示词、e2e describe 标题不能留小写上游品牌。
- [ ] `grep -rn "name !== 'dsh-crate' && name !== 'dsh-crate'" src tests`：上游两个别名（`dsh-market` / `dshmarket`）回写成同一个后，同一表达式里会出现恒假或重复条件；合并后改成单个判断。不同字段（如 `plugin.npm` 与 `plugin.name`）各判一次是正常的，不算重复。
- [ ] `grep -rn "awesome-dsh-plugin" src tests --include='*.ts' --include='*.tsx'`：整文件取上游会把本地注释退回上游目录名；恢复 `dshcrate` 说明后重建 `client.js`，产物里不能再出现。
- [ ] 新增文案/提示词逐个看品牌词：`Plugin market`、单独的 `market`、`插件市场` 要改成 `Plugin Crate`、`插件箱子`；brand-guard 18 只拦大写 `Plugin Market`/`插件市场`，拦不住小写和单个 `market`。
- [ ] `src/client/sponsors.generated.ts` 头注不能照抄上游 `scripts/sponsors.mjs`（本仓没有该脚本）；写明从上游同步、手工维护、开关位置。
- [ ] `src/client/market-install.ts` 的 `withSponsoredFirst` 必须包在 `SHOW_SPONSORS ? ... : recent` 里；只关 header logo 不等于关赞助商置顶，`tests/brand-guard.spec.ts` 第 33 项会拦。
- [ ] 批量回写品牌后，`dsh-crate` 作为对象键必须加引号（`'dsh-crate':`），属性访问必须用方括号（`obj['dsh-crate']`）；直接写 `dsh-crate:` / `.dsh-crate` 会让测试在 Vite 转换阶段直接 PARSE_ERROR。
- [ ] `DSH_CRATE_POLICY`、`DSH_CRATE_INSTALL_TIMEOUT_MS` 等环境变量名要和 `src/policy.ts` / `src/dsh-cli.ts` 一致；上游的 `DSH_MARKET_*` 不能留，测试里的旧名也要一起改。
- [ ] 最后 `grep -c "dshmarket\|dsh-market\|Plugin Market\|插件市场\|awesome-dsh-plugin" client/client.js`，期望 0；外部赞助商 URL（`dsh-market.hualong-ai.com`、`utm_source=dsh-market` 等）允许留在数据里，不计入代码品牌命中。

## 同步后测试自检

- [ ] v1.89.1 的 `ci.yml` 带了一个 `sponsors-guard` job（调用不存在的 `scripts/sponsors-rollout.mjs`），跳过赞助商子系统时必须整段删除，否则 PR 上必红；同时把提交入口改回 `https://dshcrate.com/submit`、`dsh-market` 命名空间说明改回 `dsh-crate`（2026-12-27）。
- [ ] **动态赞助商子系统不要导回**：上游 v1.89 起的 `src/sponsors.ts`、`sponsors-verify.ts`、`sponsors-store.ts`、`sponsors-rollout.ts`、`sponsors-builtin.generated.ts`、`sponsors-keys.ts` 与 `sponsors-release.yml` 均属被跳过子系统；`routes.ts` 的 `/dsh-market/sponsors*` 路由、page0 赞助商预算、`MarketSection` 的赞助商生命周期 effect、`MarketTabs` 的 `SponsorErrorBoundary` 都随之不取，合并时若出现这些片段直接丢弃（2026-12-27）。
- [ ] 跨插件跳转协议名 `dsh://market/...` 与 `dshmarket://go-install/...` 是**外部契约**，不参与品牌回写；`market-jump.ts`/`open-request.ts` 里的协议前缀与 client 产物中的同名命中属正常。
- [ ] `registry.spec.ts` 的 #1489 三条依赖上游多源目录（多个 host、6/4 次尝试），本仓单源 `dshcrate.com` 只有一次重试：断言需改为「保留 transport code、同主机重试不误报 DNS（2 次调用）」；#1500 的 npm 镜像 tarball 用例本仓无回退链，保持 `it.skip`。
- [ ] `tests/brand-guard.spec.ts` 第 18 项的禁用词表在上游 v1.89 被改成了品牌词本身，合并后必须恢复为上游品牌（`Plugin Market`/`插件市场`/`dsh-market`/`dshmarket`/`dsh-plugin-catalog`），否则本仓自己的品牌会被判为残留。
- [ ] tsdown 合并默认参数时会生成带行尾空格的 `lib/*.js`（如 `catalog-npm.js` 的 `file = 'package/plugins.json', `）；提交前跑一次 `git diff --check` 并对 `lib/` 做 rstrip，避免触发工作区规范。

- [ ] 整文件取上游测试时，品牌回写要覆盖**属性名与包名子串**，不只是引号里的 `dsh-market`：`data-dsh-market-root`（e2e 选择器）、`p-dsh-market-*` / `@p-dsh-market/`（patch 夹具）、模板字符串里的 `# dsh-market`、`dshmarket 1.81.1` 日志夹具都会被带回上游品牌，且 `skipIf` 可能把失败掩盖成跳过（2026-12-24）。
- [ ] `package.json` 新增 `engines.dsh` 后，`tests/compatibility.spec.ts` 会同时校验 peer 与 engines 两条范围；CI 矩阵里新增宿主版本时，两处范围和矩阵要同一轮更新，否则该用例必红（2026-12-24）。
- [ ] `patch.ts` 的市场行标记现在是 `# dsh-crate`；测试夹具把标记写在模板字符串里（`# dsh-market\n`），品牌回写只替换带引号的形式会漏，表现为 `patch.spec.ts` 多条红。
- [ ] `official-desktop.spec.ts` 的自更新规格夹具用 `dsh-crate@1.66.36`；只改 `dshmarket@` 不改 `dsh-market@` 会让「市场不卸载自己」用例返回 exitCode 0。
- [ ] `assets/partners/hualong*.png` 与 `sponsors.generated.ts` 的 logo 数据要一起取；本仓 `SHOW_SPONSORS=false` 不渲染，但文件保持与上游同步，方便后续接入自家赞助商。

- [ ] `tests/client/motion-perf.spec.ts` 里有一条只读上游 `site/*.html` 的用例，本仓没有 `site/` 目录，必须 `it.skip`，否则 `readFileSync` 直接抛错（2026-12-21）。
- [ ] `tsdown.config.ts` 的 CSS 注入已改为「复用已有 `<style>` 并更新 textContent」，`tests/client-css-inject.spec.ts` 读的是构建后的 `client/client.js`，同步后必须先 `npm run build:client` 再跑，否则必红。
- [ ] `package.json` 的三方合并冲突不要用正则整体吞掉：上游只改版本号时，直接 `git show HEAD:package.json` 恢复本地文件，再 `npm version` 升版本，避免把 `|||||||` 标记行拼进 JSON。
- [ ] 新增宿主预览路由是 `/dsh-crate/host-versions` 与 `/dsh-crate/installed-compatibility`（`routes.ts` 内 `path:` 常量），整文件取上游后会退回 `/dsh-market/*`，改完要搜 `path: '/dsh-market`。
- [ ] CI 矩阵最新线已到 `0.3.0-rc.4`（双平台），`0.3.0-rc.3` 转 Windows exclude；`tests/compatibility.spec.ts` 会读取矩阵并断言 peer 范围，加版本时同轮补一条 `toContain`。

- [ ] `tests/style-tokens.spec.ts` 不能整文件取上游：本地把「`logoCell`/`logoPlug` 双半动画」改成了「`logoSweep` 三秒扫光」，取上游会让两条 logo 断言变红；只补 `button.tag` 字号新用例（2026-12-20）。
- [ ] 新测试与夹具里的上游自识别要回写：`/dsh-market/*`、`'dshmarket'`、`node_modules/dshmarket`、`.dsh-market` 日志目录、`optionalBundles` 里的 `dshmarket` 全部改成 `dsh-crate`；`updates.ts` 的 `(name === 'dshmarket' || name === 'dsh-market')` 合并成单个 `dsh-crate`。
- [ ] `src/client/locales.ts` 的 ru 字典会带上游品牌：`dsh-plugin-catalog`、`dsh-market-log.txt`、`plugin_market`，按本地 `https://dshcrate.com/data/index.json`、`dsh-crate-log.txt`、`plugin_crate` 回写；本仓 5 个独有键（3 个 `*RowsLostNoteCancelled`、`hostFilterLoading`、`ignoreAllUpdateNotices`）必须补进 ru，否则 `Record<MarketKey, string>` 缺键。
- [ ] `MarketDialogs.tsx` 的版本输入依赖 `chooseVersion`/`installVersion`/`installVersionHint`、分组移动依赖 `groupMoveUp`/`groupMoveDown`、设置卡依赖 `setSelfBundled*`、更新说明依赖 `notesAllReleases`：中/英/日/ru 四份字典都要补齐。
- [ ] `src/presets.ts` 虽在保护清单里，但 #1455 会把它整段改成 `writeFileAtomicSync`；同步时不要漏，本地 `stateDir()` 与 `MARKET_SELF_NAMES={'dsh-crate'}` 必须保留。
- [ ] 上游 v1.88.6 的 main `ci` 仍红在 `web-e2e (windows-latest, 0.3.0-rc.3)`（self-reload 502，`outcome=restart-needed`，`the host reported done but the old code is still running`）；这是上游未修问题，不作为同步阻断条件。

- [ ] `src/client/MarketLayout.tsx` 的 `Masonry` 在测量高度全为 0（jsdom、无布局引擎）时必须退回交替分列；否则 `market-section.client.spec.tsx` 的 masonry、Installed 排序、行菜单与冲突决策会连锁失败（2026-11-25 实际踩到 16 条）。
- [ ] `tests/web/desktop-update.e2e.ts` 的官方桌面分支只在 dsh 0.2.1+ 运行；`updateBundle` 原地更新只在 0.2.2+ 断言。低于 0.2.1 的宿主必须在 `describe.skipIf` 跳过，否则 0.1.x / 0.2.0 的 e2e 会红。
- [ ] `tests/client/market-section.client.spec.tsx` 里“市场自身不出现在 Installed”的断言用 `queryByTitle('dsh-crate')`，不能用 `queryByText`；头部仓库链接文字也是 `dsh-crate`，整屏文本查询会误命中。
- [ ] `npx vitest run tests/crate-catalog.spec.ts`：目录条目的 `a` 必须映射到 `added`，缺失/非法日期退回空串。这两处失效时「最近收录」会整块消失、「收录时间」排序变成无效排序，而且不会报错。
- [ ] `npx vitest run tests/crate-catalog.spec.ts tests/market-data.spec.ts`：确认 `fc → functionalCategories`、分类顺序（`other` 最后）、`visiblePlugins` 功能分类筛选、`cardCategory` 单分类都还在；`grep -n "FUNCTIONAL_IDS\|cardCategory" src/crate-catalog.ts src/client/market-data.ts src/client/market-render.tsx` 三处都不能缺。

## 同步记录

| 日期 | 上游范围 | 采纳提交 | 本地提交 | 跳过项与原因 |
|---|---|---|---|---|
| 2026-12-27 | v1.88.11 → v1.89.1（`95e8ce9e`） | DSH 0.4.0-rc.1 兼容（矩阵/兼容测试）、#1502 bundle 更新前缺失检查、#1468 离线本地分组编辑、#1504 多 catalog DNS 提示、#1489 失败 cause code、#1499 跨插件市场跳转协议、#1497/#1500 tarball 前缀与体积上限、#1491 卸载后 HMR 同步、#1493 预设保存控件、#1484 分类 chips 收窄 | 本次提交（0.6.24） | 33 个非赞助商文件全部落地；**动态赞助商子系统整体跳过**（`sponsors.ts`/`sponsors-verify.ts`/`sponsors-store.ts`/`sponsors-rollout.ts`/`sponsors-builtin.generated.ts`/`sponsors-keys.ts`/schema/rollout 脚本/sponsors-release 工作流与 8 个 sponsors 测试），保持静态 `sponsors.generated.ts` + `SHOW_SPONSORS=false`；跳过 `site/*`、README、上游版本号、`client/client.js`（重建）；测试基线 5,014 通过 / 11 跳过 |
| 2026-12-24 | v1.88.8 → v1.88.11（`e228b538`） | #1481 DSH 0.4.0 兼容（`engines.dsh >=0.1.0-rc.7`、peer `^0.4.0-alpha.1`、矩阵加 `0.3.0-rc.5`/`0.4.0-alpha.1`、lockfile 同步）、#1474 识别 pnpm 回写的 `git+https` 规格并接受重写式重装、#1466 具名 pnpm 错误优先于 Windows abort 退出码、#1469 `dsh-subagent-*` provider 恢复可开关、#1473 Tasks 层级与对比度、#1476 详情页隐藏安装命令折叠、#1475 桌面端「已取消操作收尾中」提示、#1483 华龙 logo、tokenbank 置顶（受 `SHOW_SPONSORS` 门控） | 本次提交（0.6.23） | 33 个上游文件：5 个保护文件三方合并（`package.json` 回 HEAD 后手补 engines/peer）、14 个非保护取入、2 个既有测试三方合并；矩阵 `0.3.0-rc.4` 与 `0.4.0-alpha.1` 转 Windows exclude、`0.3.0-rc.5` 双平台；跳过 `site/*`、`scripts/build-site.mjs`、`scripts/site-content.mjs`、`scripts/site-geo.mjs`、README、`telemetry/worker.js`、上游版本号、`package-lock.json`、`client/client.js`（重建）；测试基线 4,961 通过 / 10 跳过 |
| 2026-12-21 | v1.88.6 → v1.88.8（`be75b052`） | #1451 Installed 宿主兼容性预览（新增 `installed-host-preview.ts`、`host-preview-versions.ts`、`InstalledHostPreview.tsx`，含更新/Release 检查与 scoped registry 回退修复）、#1463 通知快照缓存（`routes.ts`/`profile.ts`/`hot.ts`/`patch.ts`）、#1464 verify 忽略被注释的 `configForms.get`、v1.88.8 仅合成器动效与瀑布流增量加载、灯箱预加载（`MarketLayout`/`MarketImages`/CSS/`tsdown` CSS 注入）、矩阵加 `0.3.0-rc.4`、`0.3.0-rc.3` 转 Windows exclude（本地裁剪，规避上游同题的 self-reload 502） | 本次提交（0.6.22） | 40 个上游文件全部落地（30 个源码/测试 + 版本号 + 构建产物）；3 个新增源码 + 10 个新测试；8 个保护文件三方合并（`package.json` 仅有版本冲突，直接回 HEAD 后升版）；`locales.ts` 四语各 1,102 键；`market-section`/`verify` 测试 0 冲突；`motion-perf` 官网用例跳过（本仓无 `site/`）；跳过 `site/*`、`scripts/build-site.mjs`、`scripts/site-content.mjs`、`build-site.yml`、上游版本号、`package-lock.json`、`client/client.js`（重建）；测试基线 4,951 通过 / 10 跳过 |
| 2026-12-20 | v1.88.4 → v1.88.6（`382bb89d`） | v1.88.5：Installed 固定顺序与列、显式排序不被更新置顶打乱、打开 Installed 只重读本地（#1437/#1440/#1441）、数字开头 SHA 缩短（#1449）、桌面端内置市场自更新抑制（#1439）、dist-tag 解析与精确版本校验（#1404/#1436）、更新说明链接全部版本（#1193）、主题桥接兼容（#1448）、分类标签字号；v1.88.6：Windows 原子写重命名重试（#1455，新增 `src/atomic-write.ts`）、分组上移/下移（#1420）、俄语 locale（#1419）、版本选择默认折叠 | 本次提交（0.6.21） | 40 个上游文件全部落地（37 个源码/测试 + 版本号 + 构建产物）：5 个新增、12 个非保护取入、9 个保护文件三方合并（`routes.ts`/`client/index.ts` 各 1 处冲突）、9 个测试合并（`market-section` 6 处、`self-reload` 10 处冲突）；`presets.ts` 补并入 #1455 原子写；`locales.ts` 四语各 1,065 键；`style-tokens.spec.ts` 保留本地 `logoSweep` 适配；跳过 `README*`、`site/*`、`scripts/site-*`、上游版本号、`package-lock.json`、`client/client.js`（重建）；上游 main `ci` 的 windows 0.3.0-rc.3 self-reload 502 与本仓无关；测试基线 4,914 通过 / 9 跳过 |
| 2026-12-17 | v1.88.3 → v1.88.4（`5cdbf235`） | `undici` 升 7.30.4（CVE-2026-141997）、#1371 卡片分类标签可点筛选且不与 chips 误命中、#1423 更新失败提示留在头部内边距、#1422 工作区 profile 的 pnpm overlay 补 `-w`、隐藏 DSH Desktop 内置 `dsh-tauri` 并按精确 spec 判内置、中断更新修复保留 GitHub 来源、scoped 主题按 npm 包名识别、备份超限点名条目、client chunk 注释跨系统归一化、CI 矩阵加 `0.3.0-rc.3` | 本次提交（0.6.20） | 上游 `ci`/`release`/`Build site` 绿，`Site health` 定时失败与插件无关；5 个非保护源码取入，8 个保护文件三方合并（`market-render.tsx` 1 处冲突：保留单分类渲染 + 上游可点筛选）；13 个测试取入并按单分类/无赞助商/品牌适配；补入 `scripts/normalize-chunk-comments.mjs`（测试依赖）；`sponsors.json` 外部 URL 恢复 `dsh-market`；CI 矩阵加 `0.3.0-rc.3`、`0.3.0-rc.2` 转为 Windows exclude；跳过 `README*`、`site/*`、`scripts/site-*`、`sponsors.json` 数据更新、`package-lock.json`、`client/client.js`（重建）；测试基线 4,876 通过 / 7 跳过 |
| 2026-12-16 | v1.88.2 → v1.88.3（`037bb46e`） | 安全加固（build-env 环境过滤与本地限制、restore 策略/脚本剥离/npmrc 保护、catalogs/add SSRF 与云元数据拦截）、#1417 启动修复清除 brokenPlugins 与运行时错误栈、AI 搜索隐藏插件/重复 Enter/当前版本兼容性（#1406/#1410/#1414-#1416）、Installed 行按磁盘版本判兼容、INBOX_BUNDLES 加 acp-app/sdk-app、CI 加 0.3.0-rc.2 | 本次提交（0.6.19） | 上游 `ci`/`release`/`Build site` 绿；8 个服务端源码文件与 6 个测试跟随，4 个保护文件三方合并（`routes.ts` 4 处品牌/日志冲突）；`tests/catalogs.spec.ts` 目录地址回写 `dshcrate.com`；CI 矩阵加 `0.3.0-rc.2`；品牌回写 18 文件；跳过 `README*`、`sponsors.json`、`scripts/site-geo.mjs`、`package-lock.json`；测试基线 4,857 通过 / 7 跳过 |
| 2026-12-14 | v1.88.1 → v1.88.2（`57aca961`） | #1402 宿主组件无 `dsh` 块视为跳过行（`notABundle`）、#1401 恢复横幅空壳判定与持久化关闭（`currentMtimeMs`、`isEmptyPatchShell`）、#1397 卸载失败按构建与依赖判定并保留修复记录（`stillInstalledAndDeclared`、`missingNote`）、#1396/#1227 git 更新检查失败标记与单行「无法检测更新」、#1384 取消路径 `droppedBundles` 提示、SubRouter 赞助位数据、`cordis-plugin-include@1.0.10` pin、CI 矩阵加 `0.3.0-rc.1` | 本次提交（0.6.18） | 上游 `ci`/`release`/`Build site` 绿，`Site health` 定时失败与插件无关；17 个源码/测试文件三方合并（2 个冲突手工解决），`client.js` 与 `lib/` 本地重建；品牌回写 10 处（测试 stub `/dsh-market/*` → `/dsh-crate/*`、临时目录名）；赞助商仅取数据与图片，`SHOW_SPONSORS=false` 保留；跳过 `README*`、`site/*`、`scripts/site-geo.mjs`、`scripts/build-site.mjs`、`site/page-template.html`、上游版本号、`client.js`；测试基线 4,830 通过 / 7 跳过 |
| 2026-12-12 | v1.88.0 → v1.88.1（`ce264438`） | DSH 0.3.0-alpha.1 peer 范围与 CI 矩阵、#1384 安装/卸载旁观 bundle 行报告（`reportDroppedBundles`）、站点指南 15 篇与 `/p/` 桩页移除 | 本次提交（0.6.17） | 上游 `ci`/`release`/`Build site` 绿；3 个源码文件与 3 个测试跟随，4 个保护文件三方合并（0 冲突）；CI 矩阵例外加 `0.3.0-alpha.1`（不跟上游 0.2.2/0.2.3 项）；品牌回写 25 处；跳过 `site/*`、`scripts/build-site.mjs`、`scripts/site-content.mjs`、`package-lock.json`；测试基线 4,816 通过 / 7 跳过 |
| 2026-12-11 | v1.87.1 → v1.88.0（`fe64ada`） | #898 未分组按目录分类分组、#1260 行 id 预检、#1278 缺失插件移除声明、#1384 bystander bundle 报告、#1372 过期任务清理、#1370 补丁重复行、#1373 pnpm frozen-lockfile、#1363 发布时间诊断、日志 token 脱敏、备份排除 `.tmp`、AI 搜索清空重置、轮播悬停恢复、Cheso 赞助位与点击统计 | 本次提交（0.6.16） | 上游 `ci`/`release`/`Build site` 绿，`Site health` 定时失败与插件无关；31 个源码文件全量取入（10 个保护文件逐块合并）、28 个测试取入；保留 `functionalCategories`/`cardCategory`、单源目录、`SHOW_SPONSORS=false`；品牌回写后修复对象键/属性访问与测试期望；赞助商相关 4 条测试跳过；跳过 `README*`、`site/*`、`.github/workflows/*`、`package-lock.json`；额外取入 `scripts/sponsors.mjs` 仅供测试；测试基线 4,810 通过 / 7 跳过 |
| 2026-12-09 | v1.86.1 → v1.87.1（`116d506`） | v1.87.0：适配 DSH 0.2.2/0.2.3 宿主 API（`pluginChanges`、`pendingBuilds`/`approvedBuilds`、原生 Action Cards、Format 1 市场索引）、本地文件夹备份 #1336、npm+npmmirror 下载量拆分、最近收录整卡轮播吸附、宿主 bundle 折叠 #1367、Desktop/update/drain 修复 #1354/#1357/#1360/#1362/#1364；v1.87.1：#1375 action-card skill provider schema 回退修复 | 本次提交（0.6.15） | 上游 tag 的 `ci` 仅 `web-e2e (windows-latest, 0.2.2-rc.5)` 失败，`release` 成功、main CI 绿；16 个文件跟随、其余逐块合并；新增 `action-cards.ts`、`local-backup.ts` 与客户端组件；品牌回写覆盖 action-card 名称/provider、`<DSH_HOME>/dsh-crate/local-backup.json`、`/dsh-crate/local-backup` 与 locales 新键；保留 0.6.14 功能分类契约；跳过 `telemetry/*`、`site/privacy*`、`SECURITY.md`、`.github/workflows/ci.yml`、`package-lock.json`；测试基线 4,710 通过 / 3 跳过 |
| 2026-12-05 | v1.86.0 → v1.86.1（`7eb3cb2`） | `#1358` Desktop restore 等待新 runtime 移交（`waitForReplacement`、`runtimeDisposed`、`MAX_RUNTIME_HANDOFFS`）、`#1356` 启动修复「已超越目标版本」结算与尝试上限、`#1346` registry 无 `/latest` 回退 packument、`#1345` HTTP gate fail-closed 与 body 超时、`#1338`/`#1341` 目录 served 快照落盘、`#1350`/`#1351` 最近收录恢复仓库链接、`.npmrc` `${ENV}` 展开、routed registry 父路径凭据、dev build 归 dev channel、find-plugin 稳定 `sessionId` | 本次提交（0.6.13） | 上游文档/站点无改动；6 个保护文件逐块合并（`index.ts`/`registry.ts`/`official-desktop.ts`/`routes.ts`/`package.json`/`client.js`）；新增 `catalog-served-cache.ts` 并保留本地 `parseCatalog` 桥接；`tests/registry.spec.ts` 的 china 多源用例回贴本地单源（2 attempts、无 npm 目录包）；`catalogs`/`changelog` 目录 mock 改 `dshcrate.com`；修复批量回写产生的对象键/属性访问与 `queryByText` 误命中；`client.js` 与 `lib/` 本地重建；测试基线 4,648 通过 / 3 跳过 |
| 2026-11-07 | v1.73.7 → v1.73.14 | 服务端与界面层整批（`cd92fa0`、`d6a4680`） | `ff4d0e7`、`fb490bd`、`f31dcd2` | 上游品牌与版本号，未采纳 |
| 2026-11-07 | 同步后修复 | — | `d9eb738`、`004e363`、`0a6101f` | 文案被覆盖，补 e2e 断言与品牌防护 |
| 2026-11-08 | v1.73.14 → v1.73.15 | `588b0cf`（#1140 状态 busy 与队列静默）、`4241cc9`（#1134 drain 空转）、`c798139`（#1137 bundle 已挂载包不再套 shim）、`6b946f6`（#1136 恢复补丁先写临时文件）、`d5b5271`（#1135 用户补丁 UTF-8 BOM） | `892c4fa` | `ed92edf`（仅版本号）；新增品牌串已改写为 `dsh-shelfry` |
| 2026-11-09 | v1.73.15 → v1.73.16 | `7b1e1d8`（#1148 raw 声明走地区线路并重试）、`f1d8ffa`（部分版本区间解析）、`c85abec`（Release 归档 URL 识别为目录身份）、`e937554`（#1102 热挂载失败原因分类）、`f529980`（#1144 测试固定 region）、`ecc35a8`（#1134 drain 有界性测试） | `1877b00` | `3616c43`（仅版本号）；新增测试串已改写为 `dsh-crate` |
| 2026-11-10 | v1.73.16 → v1.73.17 | `1e86641`（#1146 .asar 内 CLI 继承启动器 cwd）、`0c34344`（#1154 origin fence 信任监听地址）、`ab8ede5`（启动重放期间保持载体 gate）、`e30ea78`（市场页避免每次渲染重扫目录）、`211cd9d`（#1156 pnpm 12 折行报错识别被拦构建脚本）、`2ee6600`（#1161 稳定版不推荐预发布）、`ed32903`（#1151 宿主重载互等与断线重连）、`cf37fd1`（#1158 载体 gate 自愈守卫） | `4317992` | `12f2d71`（client.js 重建，本地自行构建）、`f76b5f5`（仅版本号）；测试路径串改写为 `dsh-crate` |
| 2026-11-12 | v1.73.17 → v1.73.19 | `3e8249d`（发布等待期只在必要时提示）、`4ad7295`（带版本号的 Release 归档名识别）、`a36b3ab`（#1164 按包名清移除提示）、`ddf269d`（verify 点名预设）、`1e80e61`（#1097 屏蔽表为空跳过整份目录匹配）、`b5bedf4`（#1137 安装目录下 bundle 的热挂载）、`2a59625`（#1056 卸载中轮询状态）、`a5e6e6e`（#1167 停止运行文案）、`0115789`（#1168/#1144 插件 Config schema）、`320c98c`（#1169/#1129 分组全部收起/展开）、`3db619a`（宿主核心包写成普通 dependency 的兼容判定）、`1b8dd27`（#244/#715 pnpm store 重连建议）、`3003487`（#1175 保留 `disabled: !!js`）、`6b68de4`（宿主重载时安装不算失败）、`0642760`（#1172 lockstep 依赖判定）、`b707b7d`、`3fc4a65`（测试补齐）、`7edf0ef`（#1151 完成态不被卸载改写）、`664c0fa`、`d9b8135`（#1150 补丁状态判定）、`0094745`（#1170 缓存容量）、`19d9c22`（#1103 中止提示）、`f27305b`（#1093 清理 minimumReleaseAgeExclude） | `66b47b5` | 8 个纯站点提交（本仓无 `site/`、`scripts/site-*`）、`7f32bb6`/`da77482`（仅版本号）；新增测试里的 `/dsh-market/`、`.dsh-market`、`dshmarket` 改写为 `dsh-crate`，`client.js` 本地重建 |
| 2026-11-16 | v1.73.19 → v1.73.20 | 服务端热挂载/发现/安装/更新/patch/CLI 整批；客户端背景更新检查、安装时间、更新提示；测试同步（52 提交） | 本次提交 | 2 个站点截图、3 个文档截图、1 个仓库清理、1 个版本号；品牌串改写为 `dsh-crate`，`client.js` 本地重建 |
| 2026-11-19 | v1.73.20 → v1.73.22 | 45 个功能/修复提交：设置页市场迁移提示（SettingsNotice）、更新批量重启与 release blocker、收藏移除、自更新可用时间、导出与更新状态 i18n、Release 归档描述、排序偏好、启动修复报告、release history、registry 并发请求合并；依赖 `undici ^7.30.2` | 本次提交 | README/站点/文档/演示截图/站点构建脚本（本仓无 `site/` 发布链路）、两个版本号提交；保护文件逐块合并，`registry.ts` 保留 `entries` 桥接，品牌串改写为 `dsh-crate`，`client.js` 本地重建 |
| 2026-11-20 | v1.73.22 → v1.73.24 | MarketSection 组件拆分重构（`dac32de`、`5e5a8b6`、`f716b32`、`16976f8`）、启动修复收尾 remove-then-install（`bdfa1c3`）、scoped 包逐个判定（`6a7a02d`）、WebDAV 记住密码（`c866d50`）、搜索同义词与排序（`2328396`、`ce59e0c`）、赞助商换行（`f9e516f`）、匿名遥测（`bbe6e25`、`9aaff8e`，本地改为默认开启） | `d74e132`（同步）、`c51d68a`（legacy 清理）、`7fe9c77`（默认开启） | README/站点/`SECURITY.md`、`telemetry/` 上游服务端、`package-lock.json`、版本号提交；保护文件逐块合并并回贴箱子 logo、设置页吸顶；品牌串改写为 `dsh-crate`，遥测 URL 改为 `https://dshcrate.com/api/telemetry`、状态目录 `dsh-crate`，`client.js` 本地重建 |
| 2026-11-20 | v1.73.24 → v1.73.25 | `71d3dfc`（当天打开页面额外上报 `opened:true`、`lastOpenDay`、`/telemetry/opened`）；`d0967c7` 仅版本号跳过 | `a754937`（插件）、`df5f032`（测试 stub）、`03174c7`（站点服务端与看板） | `e6a2b4b` README 商务合作、上游站点隐私页、版本号；D1 增加 `opened` 列，Pages Function 与看板同步 |
| 2026-11-21 | v1.73.25 → v1.74.0（含 `fb38e08`、`a05f16d`） | `196ace9`（紧凑头部、卡片标题进详情、两行卡片元信息、最近收录翻页箭头）、`b05db65`（赞助商华龙算力）、`9aeab86`（收藏/主题/隐藏页目录重试）、`b9438a7`（发布等待期只标注被拦的更新）、`fb38e08`（测试先打开已安装页）、`a05f16d`（搜索框 × 保留焦点） | 本次提交 | 版本号 `4c5b8f6`/`76f4132`、README 与站点截图 `899c0f8`/`acad04b`/`e6a2b4b`；保护文件逐块合并，设置页吸顶与箱子 logo 回贴，`locales.ts` 回到本地 HEAD 再补新键，赞助商默认关闭，品牌串与测试断言同步修正，`client.js` 本地重建 |
| 2026-11-21 | v1.74.0 → v1.75.0（`upstream/main` `f763bf6`） | `54de7b2`（Installed 页显示市场自身新版本提示：版本号、重启生效说明、更新按钮、按版本关闭、页签圆点） | 本次提交 | `4f449ec` 私有遥测看板与 `f763bf6` 删除看板净变化为 0、`6fd478f` 版本号、`SECURITY.md` 看板保留说明；保护文件逐块合并，保留 `SHOW_SPONSORS=false`、投稿链接与仓库链接修正，`locales.ts` 补三语 `marketOfferBanner`/`marketOfferHint`，`client.js` 本地重建 |
| 2026-11-23 | v1.78.0 → v1.80.0（`upstream/main` `8747e07`） | `c196186`（入口默认值、Plugins 页 logo 标题、Add plugin 菜单）、`36bf883`（自身更新后旧服务端提示）、`f105db3`（reload-self 热替换服务端）、`9673b89`（reload-self 返回 `{outcome,error}` 并保持版本真实）、`0f7bf14`（旧服务端横幅等待 /status、错误文案、Apply now）、`d610293`（e2e 公共构建 helper 与横幅截图） | 本次提交 | `db03a60`/`8747e07` 仅版本号；8 个保护文件三方合并，保留 `dsh-crate` 身份、设置页吸顶、顶部 logo 15px+右移 2px、投稿 `/submit`、`SHOW_SPONSORS=false`、giscus 配置；`tsdown` loader id 回写 `dsh-crate`，reload 路由 `/dsh-crate/reload-self`，包回退名 `dsh-crate`；`client.js` 与 `lib/` 本地重建；测试基线 4,386 通过 / 3 跳过 |
| 2026-11-24 | v1.80.0 → v1.80.3（`upstream/main` `6ef6055`） | `ae3402a`（Windows 原生目录路径、e2e 可见入口）、`5dd2017`（self-reload e2e 不阻塞 fixture）、`8f00457`（恢复安装任务等待）、`1952232`（AI 结果保留精确来源）、`cac579b`（AI 用 DSH 模型默认值）、`fa51888`（`engines.dsh` 覆盖宿主 peer）、`f4b70a8`（Installed 行不再误报 on）、`b3689dd`（THEMING.md）、`29dc1ee` + `e576c13`（`connection.admit` 网关与登录注册表）、`48c3e6d`（monorepo 子包 commit）、`cab3bd8`（离线包新导入替换旧包）、`bbe4713`（jsdom localStorage 修复）、`62940e4`/`6ef6055`（ModelGo 与侧栏赞助位） | 本次提交 | 上游站点/`scripts/sponsors.mjs`/`ENTERPRISE*`（本仓无站点链路）；版本号取本地 `0.6.3`；保护文件逐块合并，保留 `dsh-crate` 身份、logo 15px+右移 2px、投稿 `/submit`、`SHOW_SPONSORS=false`、giscus、设置页吸顶；赞助商数据取上游但渲染开关保持关闭，`sponsor-sidebar.e2e.ts` 本地跳过；`client.js` 与 `lib/` 本地重建 |
| 2026-11-24 | v1.80.3 → v1.81.1（`upstream/main` `ddf2424`） | `53b8d2a`（赞助商插件置顶、最近收录卡片变高）、`fdab350`（README 安装说明）、`ddf2424`（头部与 logo 对齐、AI 提示移到搜索框下、最近收录名称/描述打开详情弹窗、新版标签显示可更新时间） | 本次提交（0.6.4） | README/`scripts/sponsors.mjs` 跳过；保护文件逐块合并；`sponsored-plugins` 置顶按 `SHOW_SPONSORS` 关闭；`locales.ts` 新增两键并保留本地品牌；`client.js` 本地重建 |
| 2026-11-25 | v1.81.1 → v1.84.1（`nightly1014` `b8147f2`） | `04a98ff`（官方桌面走宿主 `updateBundle`，市场自身也走宿主）、`7f370dd`（宿主原地替换后报告 live）、`7249559`/`7f370dd`（0.2.1 保留 remove+install）、`0bb6f28`（registry 无 bundle 回退、下载缺失提示）、`37fcc52`（赞助商行悬停大卡片）、`056229e`（按实测高度平衡瀑布流）、`8a68ceb`（Tasks 按钮显示 Uninstalling/Updating）、`188c1fc`（记住每页条数、表达式门控可重新开启）、`235f488`（目录分页下发）、`ac39cdb`（Installed 页显示被关闭但可更新的数量） | 本次提交（0.6.5） | README/站点/`scripts/sponsors.mjs`/版本号 `1.84.1` 跳过；保护文件三方合并，保留 `dsh-crate` 身份、logo 15px+右移 2px、投稿 `/submit`、`SHOW_SPONSORS=false`、giscus、设置页吸顶；`sponsored-plugins` 置顶继续按开关关闭；新增 `desktop-update.e2e.ts` 按宿主版本跳过 0.2.1 以下；`Masonry` 零高度时保持交替分列；`client.js` 与 `lib/` 本地重建；测试基线 4,465 通过 / 3 跳过 |
| 2026-11-27 | v1.84.1 → v1.84.2（`nightly1014` `325c5bc`） | `06a0588`/`ab74033`/`739750e`（最近收录每 10 秒自动翻页，悬停/聚焦/隐藏标签页暂停，减少动态效果直接跳转）、`86d1026`（#1306 registry latest 读不到时记 warn） | 本次提交（0.6.7） | `telemetry/schema.sql`（本仓无该文件）、版本号 `1.84.2` 跳过；`MarketTabs.tsx` 保留 `/dsh-crate/backup`、`/dsh-crate/webdav` 两处本地路由；`routes.ts` 逐块合并；新增测试品牌回写为 `dsh-crate`；`client.js` 与 `lib/` 本地重建；测试基线 4,469 通过 / 3 跳过 |
| 2026-12-03 | v1.85.2 → v1.86.0（`nightly1014` `b13dfa1`） | `295cf42`/`71a3d24`（企业策略：`deny`、`sponsors`、`selfUpdate`、`submitUrl`、cordis `policy` 路径）、`f40d68c`（allow/deny/pins 在更新、迁移、兼容搜索强制执行）、`595e22d`/`026a325`（URL 凭据统一脱敏、防 ReDoS）、`faaf4d6`/`a01a0fe`（跨域重定向剥离自定义头、拒绝带凭据重定向） | 本次提交（0.6.12） | DEVELOPMENT/ENTERPRISE/README/sponsors.mjs 跳过；`sponsors-readme.spec.ts` 因依赖本仓没有的构建脚本不取；4 个保护文件逐块合并；`policy.ts` 路径与环境变量品牌回写；`market-install.ts` 回贴 `SHOW_SPONSORS` 门控；`brand-guard` 投稿断言适配动态链接；`catalogs.spec` mock host 改 `dshcrate.com`；`client.js` 与 `lib/` 本地重建；测试基线 4,592 通过 / 3 跳过 |
| 2026-12-02 | v1.85.1 → v1.85.2（`nightly1014` `dd3e85a`） | `ff23f94`/`af5303b`（commit 锁定的 GitHub 子包更新与回滚）、`e209f4b`/`3f010ee`（启动修复可清除、放弃记录只报一次）、`76d6800`（`isLiveFiber`，卸载后重装不再误判）、`2a94f58`（筛选时隐藏 AI 推荐）、`39810b1`/`a88eb81`（漂移清单推断 release-age 阻塞）、`5316718`/`bf45a28`（缩略图区域线路回退）、`138b0a9`（目录索引复用、tarball 异步解压） | 本次提交（0.6.11） | 版本号 `1.85.2` 跳过；8 个保护文件逐块合并，新路由用 `/dsh-crate/startup-repair/dismiss`；补回大写环境变量 `DSH_CRATE_*` 并修批量回写产生的对象键/属性访问；`client.js` 与 `lib/` 本地重建；测试基线 4,570 通过 / 3 跳过 |
| 2026-11-29 | v1.85.0 → v1.85.1（`nightly1014` `842005f`） | `0f2e1af`（自更新失败保留已安装市场，不再先卸载）、`ff62d7f`/`a54ed23`（undici `UND_ERR_*` 重试、直连 Release 下载失败说明）、`18e258f`（AI 推荐 prose 回答带格式提醒再问一次，区分没回答与格式不对） | 本次提交（0.6.10） | TESTING/版本号 `1.85.1` 跳过；`official-desktop.ts` 逐块合并（新增 `canStartOverlay`、`listVersions` 校验、`withIdleProfileAsync` 锁，删除 `selfSwapped`），保留 `dsh-crate` 身份与符号槽；测试里 `dshmarket`/`dsh-market` 全部回写为 `dsh-crate`；`client.js` 与 `lib/` 本地重建；测试基线 4,536 通过 / 3 跳过 |
| 2026-11-28 | v1.84.2 → v1.85.0（`nightly1014` `0229558`） | `0981e2d`（待激活插件默认下次重启生效）、`d4f3b72`（Desktop 更新失败恢复 bundle 行、不再假称可重试）、`858a818`（0.14 bundle 行 `updatable` 视为可更新）、`0adfbba`（排名卡片保持顺序）、`43d92f0`（按运行宿主解析更新兼容性）、`5cf2c1f`（注册失败撤销已挂路由）、`65fe798`（`findPluginCommand` 可关闭）、`59aa08d`（peer 增加 `^0.2.2-rc.1`）、`1de3a7e`/`48de0f5`（`#path:` 子包提交、git 代理/网络失败分类） | 本次提交（0.6.9） | README/TESTING/版本号 `1.85.0` 跳过；保护文件逐块合并；`MarketLayout.tsx` 直接采用上游「任一高度非有限或 ≤0 就跳过」守卫；`desktop-update.e2e.ts` 采用上游 settings/restart/reinstall/in-place 四模式，不再保留本地 `<0.2.1` 跳过；品牌回写后修 4 处语法；`client.js` 与 `lib/` 本地重建；测试基线 4,521 通过 / 3 跳过 |
| 2027-01-01 | v1.89.1 → v1.89.4（`a5195371`） | #1539 宿主 `listBundles` 版本优先与 `availability` 行（`hostProvidedBundles`）、#1526 `dsh-free-search` 扩展不再判 inactive（`extensionOf`）、#1535 非 release 包跳过目录扫描、#1532 批量更新丢失回复等待退役、#1523 缺失插件暂停「全部更新」、#1512 GitHub 更新显示仓库版本与 changelog 提交边界、#1516 Modal 宽度特异性、#1511 收藏本地兼容单列、预设保存/读取保护（`readStateForChange`/`persistMarketState`/`ensureMarketState`）、恢复重试保留已装插件、npmrc 支持 `${VAR:-default}`/`${VAR-default}`/`${VAR?}`、DSH 0.4.0-rc.2 适配（`order.ts`/`profile.ts`/CI 矩阵）、`cordis-plugin-timer@1.1.6` pin | 本次提交（0.6.25） | 赞助商子系统整体跳过（rollout 50%/100%、Hualong logo、`sponsors.json`、`tests/sponsors-*`）；`routes.ts`/`presets.ts`/`locales.ts`/`market-data.ts`/`official-desktop.ts`/`Market.module.css`/`MarketHead.tsx`/`market-render.tsx` 三方合并（0 冲突）；`presets.ts` 自识别集合收回 `new Set(['dsh-crate'])`；`MarketCardParts.tsx` 本地仍是 v1.88.11 基线，只补 `labelTemplate`/`labelCatalogVersion` 两处；`locales.ts` 手工补 4 语种 9 键（`batchMissingPlugin`、`favorite*`、`stateFreeSearchExtension`、`presetDisabledFail`）；CI 矩阵加 `0.4.0-rc.2` 并同步 Windows exclude；`client.js` 与 `lib/` 本地重建（`CLIENT_VERSION` 0.6.25，682 class-map 键）；测试基线 5,086 通过 / 11 跳过 |

新的同步完成后，在表里追加一行：上游版本范围、采纳的 commit、对应的本地 commit、跳过项及原因。
