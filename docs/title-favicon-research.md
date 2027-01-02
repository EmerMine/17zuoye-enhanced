# 课堂主页标题与 favicon 自动变更异常专项调研报告

> 调研对象：`https://ppc.17zuoye.com/view/classroom.html#/main`
>
> 调研方式：Chrome DevTools MCP 实时页面观测 + `initScript` 文档级注入埋点 + 网络请求/响应抓取 + Vite 构建产物静态分析 + 本地用户脚本排查
>
> 脱敏说明：本文档不包含 Cookie、用户 ID、班级/教室等真实业务数据；接口响应仅保留与元信息相关的字段。

---

## 1. 结论摘要

### 1.1 直接根因

页面存在**两套互相冲突的页面元信息**：

| 阶段 | 标题 | favicon |
|---|---|---|
| HTML 静态声明 | `互动课堂` | `//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/favicon.ico` |
| 运行时远程配置覆盖 | `闵智作业` | `https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico` |

运行时覆盖来自构建产物中的独立模块：

- `static/js/set-company-icon.03783620.js`
- 其内部函数 `y()` 请求 `/base/loadLogo.vpage`，然后把返回的 `browserName` 直接赋给 `document.title`，把 `browserIcon` 直接赋给 `link[rel~='icon'].href`。

调用链为：

```text
classroom.html 解析（title=互动课堂，icon=favicon.ico）
  → 加载 entry chunk: classroom.fc593634.js
  → createApp(App).mount('#app')
  → App setup 中 onMounted 钩子
      → t()                     // 路由规范化 / 重定向检查
      → i()                     // queryCloudClassList
      → await store.dispatch('getBaseInfo')
      → await Ge()              // Ge = set-company-icon.js 导出的 s
          → POST /base/loadLogo.vpage
          → document.title = data.browserName   // 互动课堂 → 闵智作业
          → link[rel~='icon'].href = data.browserIcon // favicon.ico → staging/*.ico
```

### 1.2 关于“favicon 多次自动变换”

在单次完整文档加载的受控复现中，实测只有**一次** `link[rel~='icon']` 的 `href` 变更：

```text
t≈3.6ms     解析 HTML：<link rel="icon" href="//cdn-cnc.../favicon.ico">
t≈1574.9ms  document.title: 互动课堂 → 闵智作业
t≈1575.2ms  link[rel~=icon].href: favicon.ico → https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico
```

页面内部**不存在**定时器、路由守卫、`visibilitychange`、`focus/blur` 回调重复修改标题或 favicon 的代码。出现“多次自动变换”的客观条件为：

1. **每次完整页面加载 / 应用重新 mount 都会重新执行一次覆盖**：`/base/loadLogo.vpage` 响应头为 `cache-control: no-cache, no-store`，不会缓存；刷新页面、重新打开标签页、在课堂主页与授课页面之间切换（不同入口页重新加载）都会再次触发；
2. **HTML 初始图标与运行时远程图标不同**：浏览器先解析/请求 `favicon.ico`，随后 JS 在 `loadLogo` 返回后替换为远端 `staging` 图标，造成一次肉眼可见的切换/闪烁；若远端图标加载较慢或 CDN 返回变化，会表现为更明显的多次变化；
3. **当前构建还存在一个未被调用的 icon 修改辅助函数 `vK(e)`**（`classroom.c07217ba.js`），它也会设置/创建 `link[rel="icon"]`；当前已加载 chunk 中未发现调用点，属于潜在的第二修改入口，若后续版本或某个动态 chunk 调用它，会增加一次 favicon 变更；
4. 浏览器扩展注入的第三方脚本（实测环境中为 Kaspersky 扩展注入的 `gc.kis.v2.scr.kaspersky-labs.com/.../main.js`）运行在页面上下文，理论上也具备修改 DOM 的能力；本次复现未观察到它修改标题或 favicon，但属于环境层面的不确定因素。

---

## 2. 初始化加载全流程

### 2.1 HTML 静态入口

文件：`https://ppc.17zuoye.com/view/classroom.html`（下载后约 4206 字节）

关键头部：

```html
<!-- 约第 5 行 -->
<link rel="icon" href="//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/favicon.ico" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<!-- 约第 7 行 -->
<title>互动课堂</title>

<!-- 同步脚本 -->
<script src="//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/pixi-legacy.min.js"></script>
<script src="https://cdn-cnc.17zuoye.cn/s17/lib/MathJax/draw_mathjax.js?number=20220810"></script>

<!-- ES Module 入口 -->
<script type="module" crossorigin
  src="//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/classroom.fc593634.js"></script>

<!-- Vite modulepreload -->
<link rel="modulepreload" href="//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/set-company-icon.03783620.js">
<link rel="modulepreload" href="//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/classroom.c07217ba.js">
...
```

页面还包含 Vite 的 legacy 降级逻辑：现代浏览器加载 module 入口；不支持 dynamic import 的旧浏览器通过 `nomodule` 脚本加载 `polyfills-legacy` / `classroom-legacy`。旧浏览器对应同一逻辑的 `set-company-icon-legacy.2e7dc578.js`。

### 2.2 运行时加载时序（`initScript` 文档级埋点实测）

埋点在 `document-start` 注入，时间相对 `initScript` 执行时刻（毫秒）：

| 时间 (ms) | 事件 | 页面状态 |
|---:|---|---|
| 0.1 | `init` | `document.title=""`，`readyState=loading` |
| 3.6 | 解析出 `<link rel="icon">` | `href=//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/favicon.ico` |
| 3.9 | 解析出 `<title>` | `document.title=互动课堂` |
| 540.8 | `readystatechange` | `readyState=interactive` |
| 663.5 | `history.replaceState` | `#/main`（Vue Router 初始化/重定向） |
| 676.0 | XHR 发送 | `POST /portal/getBaseInfo.vpage` |
| 687.2 | `DOMContentLoaded` | `readyState=interactive` |
| 825.4 | `readystatechange` | `readyState=complete` |
| 825.6 | `window.load` | 页面资源加载完成 |
| 876.0 | `history.replaceState` | `#/main` |
| 1045.5 | XHR 完成 | `/portal/getBaseInfo.vpage` 200 |
| 1113.6 | XHR 发送 | `POST /base/loadLogo.vpage`（请求体 `{}`） |
| 1574.9 | `document.title` setter | `互动课堂 → 闵智作业` |
| 1575.2 | `link[rel~='icon']` 属性变更 | `href=https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico` |
| 1575.3 | XHR 完成 | `/base/loadLogo.vpage` 200 |
| 1581.1 | 轮询确认 | `title=闵智作业`，`icon=staging/*.ico` |

关键结论：

- 标题与 favicon 的变更发生在 `window.load` **之后**（约 1.57s），不在 HTML 解析阶段；
- 变更前置依赖：`getBaseInfo` 完成 → 才发送 `loadLogo`；`loadLogo` 返回后才写入标题与图标；
- `document.title` 赋值调用栈（实测）：

```text
at HTMLDocument.set [as title] (<anonymous>:1:776)
at https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/set-company-icon.03783620.js:1:380
at Generator.next (<anonymous>)
at l (https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/set-company-icon.03783620.js:1:54)
```

### 2.3 前端路由与组件挂载

入口 chunk：`classroom.fc593634.js`（单行压缩文件）

- 路由使用 `vue-router` hash 模式；路由表定义在 entry chunk 中，`/` 重定向 `/main`；
- 未发现全局 `router.beforeEach` / `router.afterEach` 修改标题或 favicon；
- 入口尾部创建应用并挂载：

```js
const p = je(go);                 // createApp(App)
Ze({ module: "KETANG_INDEX_PAGE", ... }, p);
p.component(U.name, U);
p.directive(Z.name, Z);
p.use(Fe);
p.use(Te);
p.use(no).use(Qe);                // use(router)
p.mount("#app");
```

- 根组件 `App` 的 `setup` 中通过 `onMounted`（压缩后别名 `he`）执行初始化：

```js
// classroom.fc593634.js 约第 1 行 21026 列附近（反编译还原）
return he(() => v(this, null, function* () {
  t();                            // 路由基础参数检查 / 必要时 replace({path:"/"})
  i();                            // queryCloudClassList
  yield a.dispatch(ee);           // ee = "getBaseInfo"
  const n = yield Ge();           // Ge = set-company-icon 导出的 s
  m.value = n || {};              // 同时把返回对象作为 header 组件的 logoInfo
}));
```

- 组件模板中根据路由渲染头部组件 `Co` 并传入 `logoInfo`；但**标题与 favicon 的写入不是响应式渲染，而是 `Ge()` 内部的直接 DOM 副作用**。

---

## 3. 标题与 favicon 修改点精确定位

### 3.1 唯一生效的标题 / favicon 覆盖点

文件：`https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/set-company-icon.03783620.js`

完整逻辑（反编译还原）：

```js
import { a as f } from "./reset.db0c18d0.js";

const y = () => i(void 0, null, function* () {
  const e = yield f.getLogoIcon({});
  if (!e) return;

  const { browserName: t, browserIcon: n } = e;

  document.title = t || "";

  const r = document.querySelector("link[rel~='icon']");
  return r && (r.href = n || ""), e;
});

export { y as s };
```

对应位置：

- 请求 API：`f.getLogoIcon({})`
- 标题写入：`document.title = t || ""`
- 图标写入：`link[rel~='icon']` 查询后 `r.href = n || ""`
- 压缩文件位置：第 1 行约 299–380 列；实测 `document.title` setter 栈指向 `set-company-icon.03783620.js:1:380`

接口路径映射位于 `reset.db0c18d0.js`：

```js
// 约第 1 行 3084 列
getLogoIcon: "/base/loadLogo.vpage",
getBaseInfo: "/portal/getBaseInfo.vpage",
```

### 3.2 接口返回内容（实测）

请求：`POST https://ppc.17zuoye.com/base/loadLogo.vpage`，请求体 `{}`，响应 200，`cache-control: no-cache, no-store`。

与元信息相关的响应字段：

```json
{
  "success": true,
  "code": 200,
  "data": {
    "browserName": "闵智作业",
    "browserIcon": "https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico",
    "tianshuIcon": "https://cdn-17pmc.17zuoye.cn/production/sass/1667817893623.png",
    "appIcon": "https://cdn-17pmc.17zuoye.cn/production/sass/1646802467137.png",
    "systemIcon": "https://cdn-17pmc.17zuoye.cn/production/sass/1659063214504.png",
    "pcIndexIcon": "https://cdn-17pmc.17zuoye.cn/production/sass/1659063211883.png"
  }
}
```

直接解释了：

- 为什么标题最终是 `闵智作业`：服务端配置 `browserName` 即 `闵智作业`，覆盖了 HTML 静态 `互动课堂`；
- 为什么 favicon 指向 staging：服务端返回的 `browserIcon` 就是 `https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico`，而 HTML 静态引用的是 `//cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/favicon.ico`；两个 `.ico` 文件内容哈希不同（大小同为 4286 字节，内容不同）。

### 3.3 潜在的第二 favicon 修改点（当前未调用）

文件：`https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/classroom.c07217ba.js`（约第 1 行 83522 列）：

```js
function vK(e) {
  var t = document.querySelector('link[rel="icon"]');
  t !== null
    ? t.href = e
    : (t = document.createElement("link"), t.rel = "icon", t.href = e, document.head.appendChild(t));
}
```

该函数在 chunk 末尾导出为 `ag`。对当前已加载入口、路由 chunk 及动态 chunk 的导入关系检查中未发现对它的调用（`classroom.fc593634.js`、`index.e3f8396e.js` 等只导入了该 chunk 的其他导出）。因此它不是本次现象的直接触发点，但属于后续版本可能被启用的图标变更入口。

### 3.4 用户脚本排查

项目内 `main.user.js` 全文检索 `document.title`、`favicon`、`rel="icon"`、`createElement("link")` 均无匹配；本次异常与 `闵智作业增强` 用户脚本无关。

---

## 4. 生命周期、可见性与焦点事件审计

对当前加载的全部页面脚本与公共 chunk 检索 `visibilitychange`、`visibilityState`、`document.hidden`、`pagehide`、`pageshow`、`beforeunload`、`focus`、`blur`、`focusin`、`focusout`：

| 文件 | 位置/用途 | 是否涉及 title/favicon |
|---|---|---|
| `element-plus.1e5bfd1b.js` | 约 567451 列：tabs 组件监听 `visibilitychange`，根据 `document.visibilityState` 设置 tab 导航可聚焦状态；约 567654 列绑定 `window blur/focus` 仅处理 tabs 焦点状态 | 否 |
| `classroom.c07217ba.js` | 输入框组件 emits `focus/blur`、`focus`/`blur` 事件监听用于输入框焦点态 | 否 |
| `OutsideClick.63374d88.js` | `beforeunload` 仅写 `sessionStorage`，用于页面状态标记 | 否 |
| `vue-router.96608a00.js` | `popstate`/`beforeunload` 路由监听 | 否 |
| `pixi-legacy.min.js` | 可访问性焦点处理 | 否 |

实测事件验证：

- 派发 `window blur` / `window focus` / `document visibilitychange`：标题与图标均保持 `闵智作业` / staging 图标不变；
- 切换路由 `#/main → #/homeworkList → #/main`：标题与图标均不变；
- 页面无 `pagehide`/`pageshow` 元信息处理逻辑；
- 根组件 `onMounted` 是唯一调用 `Ge()` 的生命周期入口，正常 SPA 路由切换不会重新执行 `onMounted`；只有整页刷新 / 重新创建应用才会再次执行。

---

## 5. 动态资源与远程配置排查

### 5.1 页面直接引入的脚本 / 资源

| 来源 | 说明 |
|---|---|
| `cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/pixi-legacy.min.js` | 同步脚本，绘制相关 |
| `cdn-cnc.17zuoye.cn/s17/lib/MathJax/draw_mathjax.js` | 数学公式渲染 |
| `cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/classroom.fc593634.js` | Vite ES Module 入口 |
| `cdn-cnc.17zuoye.cn/.../static/js/*.js` | Vite 按路由/组件拆分的动态 chunk（`import()` 加载） |
| `cdn-cnc.17zuoye.cn/.../static/css/*.css` | 样式 |
| `cdn-17pmc.17zuoye.cn/...` | 图片 / 品牌图标资源 |
| `17xue-doc.oss-cn-beijing.aliyuncs.com/...` | 探究资源图标图片 |

页面 HTML 中未配置 CSP meta；外链脚本均未设置 `integrity`（SRI）属性（module 入口仅带 `crossorigin="anonymous"`）。

### 5.2 动态脚本注入逻辑

- Vite 动态 chunk 通过静态的 `import("./xxx.js")` 路径加载，文件名与路径来自构建产物，不接受 URL 参数或远程配置控制；
- legacy 降级逻辑仅在浏览器不支持 dynamic import 时创建 `<script>` 加载固定 `polyfills-legacy` 并 `System.import` 固定 legacy 入口；
- `classroom.fc593634.js` 中存在 `function So(){import("data:text/javascript,")}`，这是 Vite legacy guard 的探测函数，不加载外部可控代码；
- 未发现 `eval`、`new Function`、动态创建 script 指向用户输入/远程配置 URL 的代码路径。

### 5.3 远程配置分支

页面初始化期间会调用多个业务接口，其中与页面元信息相关的只有：

- `/portal/getBaseInfo.vpage`：获取学科/班级等基础信息，完成后才继续执行 `loadLogo`；
- `/base/loadLogo.vpage`：返回品牌配置，直接决定 `document.title` 与 favicon。

未发现通过远程配置动态注入第三方脚本或跨域脚本的分支。

### 5.4 安全风险点（非本次故障直接原因，但需关注）

1. **远程配置直接控制页面元信息**：`browserName` 未经校验直接赋给 `document.title`，`browserIcon` 未经协议/域名白名单校验直接赋给 `link.href`。若接口配置被篡改或服务端异常，可导致页面标题被任意覆盖、浏览器向任意外部域名发起 favicon 请求（隐私/追踪风险）或加载恶意图标；
2. **CDN 脚本无 SRI、无 CSP**：`cdn-cnc.17zuoye.cn` 上任一脚本被篡改即可在页面上下文执行任意 JS，属于供应链风险；
3. 未发现沙箱逃逸或利用 URL 参数进行跨域脚本注入的证据；`loadLogo` 为同源 HTTPS 接口，响应 CORS 限制为 `https://ppc.17zuoye.com`。

---

## 6. 异常复现与时序链路

### 6.1 复现步骤

1. 打开 `https://ppc.17zuoye.com/view/classroom.html#/main`；
2. 在文档开始阶段注入埋点：
   - 拦截 `Document.prototype.title` setter；
   - `MutationObserver` 监听 `document` 的 `childList`/`attributes`/`characterData`；
   - 包装 `XMLHttpRequest.open/send` 记录 `getBaseInfo` 与 `loadLogo`；
   - 每 20ms 采样 `document.title` 与 `link[rel~='icon'].href`；
3. 等待页面加载完成并记录完整时间线。

### 6.2 状态链路

```text
[状态 0] 文档开始
  title = ""
  icon  = null
  ready = loading

[状态 1] HTML 解析出头部
  title = 互动课堂
  icon  = https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/favicon.ico
  ready = loading

[状态 2] 页面加载完成（window.load）
  title = 互动课堂
  icon  = favicon.ico
  ready = complete
  // 此时 loadLogo 尚未发送

[状态 3] getBaseInfo 返回，发送 loadLogo
  title = 互动课堂
  icon  = favicon.ico
  XHR POST /base/loadLogo.vpage

[状态 4] loadLogo 返回并执行副作用
  document.title = "闵智作业"          // t≈1574.9ms
  link[rel~='icon'].href = "https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico" // t≈1575.2ms

[状态 5] 稳定态
  title = 闵智作业
  icon  = staging/*.ico
  // 后续路由切换、focus/blur、visibilitychange 均不再变化
```

### 6.3 触发条件汇总

| 变更 | 触发代码 | 触发条件 | 依赖 |
|---|---|---|---|
| 标题 `互动课堂 → 闵智作业` | `set-company-icon.03783620.js` 中 `document.title = t \|\| ""` | 根组件 `App` 挂载完成 + `getBaseInfo` 完成 + `loadLogo` 返回 | `data.browserName` |
| favicon `favicon.ico → staging/*.ico` | 同文件 `r.href = n \|\| ""` | 同上 | `data.browserIcon` |
| 重复触发 | 上述整条链 | 整页刷新 / 新标签页 / 重新 mount 应用；`loadLogo` 响应 `no-store` 每次重新拉取 | 无页面内定时/事件重复触发 |

---

## 7. 修复方案建议

### 7.1 方案 A（推荐，站点侧）：统一静态元信息与运行时配置，并让写入幂等

**目标**：消除“先 `互动课堂`/`favicon.ico`，后 `闵智作业`/远端图标”的两阶段跳变；同时避免重复写入。

1. 将 `classroom.html` 静态标题与图标改为与当前租户配置一致的默认值，例如：

```html
<link rel="icon" href="https://cdn-17pmc.17zuoye.cn/staging/sass/1644810990556.ico" />
<title>闵智作业</title>
```

> 若产品要求固定显示 `互动课堂` 与本地 favicon，则应走方案 B，而不是仅改 HTML。

2. 修改 `set-company-icon.03783620.js`：只在值确实变化时写入，校验 URL 协议，并对重复调用做去重/缓存：

```js
import { a as api } from "./reset.db0c18d0.js";

let pending = null;

async function loadCompanyMeta() {
  const data = await api.getLogoIcon({});
  if (!data) return null;

  const name = typeof data.browserName === "string" ? data.browserName.trim() : "";
  const icon = typeof data.browserIcon === "string" ? data.browserIcon.trim() : "";

  if (name && document.title !== name) {
    document.title = name;
  }

  if (icon && /^https:\/\//i.test(icon)) {
    const link = document.querySelector("link[rel~='icon']");
    if (link && link.getAttribute("href") !== icon) {
      link.setAttribute("href", icon);
    }
  }

  return data;
}

export function s() {
  if (!pending) pending = loadCompanyMeta();
  return pending;
}
```

3. 若希望彻底避免加载期闪烁：在首屏渲染前预取配置（例如服务端注入或 `sessionStorage` 缓存上次配置），或先隐藏页面/使用与配置一致的静态默认值。

### 7.2 方案 B（站点侧，保留 `互动课堂` 静态标题）：移除/条件化运行时覆盖

如果 `互动课堂` 和本地 `favicon.ico` 才是期望行为，应直接移除 `set-company-icon` 中的 DOM 覆盖，或加白名单/开关控制：

```js
// set-company-icon.03783620.js
const y = async () => {
  const data = await f.getLogoIcon({});
  if (!data) return;

  // 仅返回配置供组件使用，不再无条件覆盖页面标题与 favicon
  return data;
};
```

如确需按租户动态切换标题/图标，建议只覆盖与静态默认值不同的字段，并在配置中明确 `browserName`/`browserIcon` 的目标值，避免 HTML 与接口默认配置不一致。

### 7.3 方案 C（用户脚本侧临时缓解）

若暂时无法修改站点代码，可在 `main.user.js` 中按需锁定标题与图标（注意：会覆盖站点动态品牌配置，需用户确认产品预期）：

```js
const FIXED_TITLE = "互动课堂";
const FIXED_ICON = "https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/favicon.ico";

function lockClassroomPageMeta() {
  if (!location.pathname.endsWith("/view/classroom.html")) return;

  const apply = () => {
    if (document.title !== FIXED_TITLE) document.title = FIXED_TITLE;
    let link = document.querySelector('link[rel~="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    if (link.getAttribute("href") !== FIXED_ICON) {
      link.setAttribute("href", FIXED_ICON);
    }
  };

  apply();
  new MutationObserver(apply).observe(document.head, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["href", "rel"]
  });
  // 标题变化可通过拦截 setter 或轮询兜底
  setInterval(apply, 500);
}
```

### 7.4 方案 D（安全加固建议）

- 为 `browserName` 增加长度/字符校验，为 `browserIcon` 增加 HTTPS + 域名白名单校验（仅允许 `cdn-17pmc.17zuoye.cn`、`cdn-cnc.17zuoye.cn` 等可信域）；
- 对 CDN 外链脚本增加 SRI 或迁移到带版本锁定的自建资源，并配置 CSP；
- 排查并规范浏览器扩展注入脚本的影响。

---

## 8. 验证标准

修复后应满足以下全部条件：

1. **标题一致性**
   - 打开 `https://ppc.17zuoye.com/view/classroom.html#/main`，从 `DOMContentLoaded` 到 `loadLogo` 返回后，`document.title` 不再出现非预期跳变；
   - 若采用方案 A：标题始终为 `闵智作业`（或服务端配置值），无 `互动课堂 → 闵智作业` 闪烁；
   - 若采用方案 B：标题始终保持 `互动课堂`，`loadLogo` 返回后不再被覆盖；
2. **favicon 一致性**
   - `link[rel~='icon']` 的 `href` 在单次加载内最多变更一次（方案 A 下应为 0 次；方案 B 下应保持 `favicon.ico` 不变）；
   - 连续观察 10 秒，`link[rel~='icon']` 属性变更次数 ≤ 1（预期为 0）；
   - 刷新页面 3 次、切换 `#/main` 与 `#/homeworkList`、触发 `focus/blur/visibilitychange` 后，标题与图标均不再出现额外变化；
3. **请求行为**
   - `/base/loadLogo.vpage` 每次应用 mount 最多调用 1 次（若实现缓存则更少），不出现重复请求；
   - 页面无新增控制台错误；
4. **兼容性**
   - `loadLogo` 接口失败/返回空值时，页面标题与 favicon 保持静态默认值，不出现空白标题或错误图标；
   - 现有 `main.user.js` 其他功能（记忆设置、隐藏提示、授课页扩展显示范围等）不受影响；
5. **安全验证**
   - 构造异常 `browserIcon`（如 `http://`、`javascript:`、任意外域）时，修复后的代码拒绝写入或仅使用白名单域名；
   - 页面不出现未预期的第三方脚本注入。

---

## 9. 附录：本次调研证据索引

| 证据 | 位置/内容 |
|---|---|
| 静态 HTML 标题/图标 | `https://ppc.17zuoye.com/view/classroom.html` 约第 5、7 行 |
| 标题/favicon 覆盖代码 | `https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/set-company-icon.03783620.js` 第 1 行 299–380 列 |
| 根组件 `onMounted` 调用 | `https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/classroom.fc593634.js` 第 1 行约 21026 列（`yield Ge()`）、21432 列（`p.mount("#app")`） |
| API 路径映射 | `https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/reset.db0c18d0.js` 第 1 行约 3084 列 |
| 潜在 `vK` 图标设置函数 | `https://cdn-cnc.17zuoye.cn/s17/pen-paper-classroom/static/js/classroom.c07217ba.js` 第 1 行约 83522 列 |
| 远程配置接口 | `POST https://ppc.17zuoye.com/base/loadLogo.vpage`，响应 `browserName=闵智作业`、`browserIcon=staging/*.ico`，`cache-control: no-cache, no-store` |
| 实测时间线 | `initScript` 埋点：`t≈3.6ms` 静态 icon；`t≈3.9ms` 静态 title；`t≈1574.9ms` title setter；`t≈1575.2ms` icon href 变更 |
| 用户脚本排查 | `main.user.js` 无 `document.title` / favicon / `link[rel=icon]` 修改代码 |
