# 课堂主页「学科班级（班级 / 教室切换）」技术调研文档

> 调研对象：`https://ppc.17zuoye.com/view/classroom.html#/main`
>
> 调研方式：Chrome DevTools MCP 实时页面观测 + 页面运行时状态检查 + 构建产物静态分析
>
> 访问约束：全程仅访问 `ppc.17zuoye.com`
>
> 脱敏说明：本文档中所有具体班级名称、教室名称、教室编号、用户标识、学科名称及业务 ID 均已使用占位符或泛化描述处理，不包含真实业务数据。

---

## 1. 调研概述

本次调研围绕课堂主页左侧面板中的 `change-sub-grade-btn` 按钮，完整梳理了「学科班级」切换对话框的触发条件、加载过程、渲染结构、选项交互、确认提交、关闭行为、接口契约以及前端数据存储与流转路径。

核心结论：

1. 页面为 Vue 3（`3.2.37`）+ Vuex 4 + Vue Router + Element Plus 构建的单页应用（Vite 产物），应用根节点为 `#app`。
2. `change-sub-grade-btn` 是 `LeftPanel` 组件中的普通 `div`（非 `button` 元素），通过 Vue `onClick` 绑定打开「学科班级」对话框。
3. 对话框由 `SubjectGradeDialog` 组件实现，内部复用 `BgDialog`（对 Element Plus `el-dialog` 的封装），最终渲染为 `.el-dialog.bg-panel-dialog`。
4. 对话框打开时会异步请求 `/portal/findClassroom.vpage` 加载可选教室列表；确认提交时先调用 `/portal/bindApClassroom.vpage` 完成教室与班级的绑定，再通过 Vuex mutation `SET_SUB_GRAD_CLASS_ACT` 更新全局状态并写入 `localStorage`。
5. 班级 / 教室数据的核心存储载体是 **Vuex store** 与 **`localStorage[<userId>]`**；`localStorage` 仅持久化学科、年级班级、班级对象，不包含教室对象（`actRoom` 在写入前被删除），教室由页面初始化流程通过接口重新解析恢复。
6. 页面加载阶段对 `groupType === "TEACHER_GROUP"` 的班级存在自动绑定逻辑：`findClassroom` → `findClassroomBindList` → `bindApClassroom` → `SET_SUB_GRAD_CLASS_ACT`。

---

## 2. 页面技术栈与组件层级

| 项目 | 调研结果 |
|---|---|
| 前端框架 | Vue 3.2.37（`#app.__vue_app__`） |
| 状态管理 | Vuex 4（`app.config.globalProperties.$store`，同时通过 `provides.store` 注入） |
| 路由 | Vue Router（hash 路由，`#/main`） |
| UI 组件库 | Element Plus（`el-dialog`、`el-overlay`、`el-config-provider` 等） |
| 构建工具 | Vite（按路由/组件拆分为多个 chunk） |
| 页面入口 | `index.*.js` → 根组件 `App` |
| 左侧面板 | `BgPanel.*.js` 导出 `BgPanel`、`SubjectGradeDialog`、`BgDialog`、`useClassroom` 组合式函数等 |
| 状态与接口定义 | `classroom.*.js`（Vuex store、路由、API 封装入口）与 `reset.*.js`（接口路径表与请求封装） |

### 2.1 组件层级（与本次功能相关的链路）

```text
App
└─ ElConfigProvider
   └─ RouterView
      └─ index（课堂主页）
         └─ BgPanel
            └─ LeftPanel
               ├─ .change-sub-grade-btn            ← 触发按钮
               └─ SubjectGradeDialog（条件渲染）
                  └─ BgDialog
                     └─ ElDialog（custom-class="bg-panel-dialog"）
```

### 2.2 全局访问入口

- 应用实例：`document.querySelector('#app').__vue_app__`
- Vuex store：`document.querySelector('#app').__vue_app__.config.globalProperties.$store`
- 路由实例：`...globalProperties.$router` / `$route`
- `window` 上不存在业务 store 全局变量（仅 `cookieStore` 等浏览器原生属性命中关键字）。

---

## 3. 元素定位与点击交互验证

### 3.1 触发按钮 `change-sub-grade-btn`

**DOM 结构（脱敏后）：**

```html
<div class="change-sub-grade-btn" data-v-270a3e99="">
  <div class="template-icon-box symbol-icon" data-v-5bcb4ef8="" data-v-270a3e99="">
    <svg class="icon" aria-hidden="true" data-v-5bcb4ef8="">
      <use xlink:href="#switch-1" data-v-5bcb4ef8=""></use>
    </svg>
  </div>
</div>
```

**定位特征：**

| 特征 | 值 |
|---|---|
| 选择器 | `.change-sub-grade-btn`（页面内唯一） |
| 元素类型 | `DIV`（无 `role`、无文本内容，仅图标） |
| 所属组件 | `LeftPanel`（scoped 样式标识 `data-v-270a3e99`） |
| 祖先链路 | `.change-sub-grade-btn` → `.top-sub-out-box` → `.top-panel-top` → `.top-panel` → `.panel-contain` → `.left-panel` → `.main-contain` → … → `#app` |
| 可见性 | 实测可见（`display: flex`，`visibility: visible`，有有效布局尺寸，位于左侧面板顶部信息区） |
| 绑定方式 | Vue 模板 `onClick: _e` |

**点击处理逻辑（反编译自 `index.*.js` 中的 `LeftPanel`）：**

```js
// LeftPanel setup 内部
const A = ref(false); // 控制 SubjectGradeDialog 显示
const L = ref(false); // 点击后置为 true（控制提示/弹层相关状态）

const _e = () => {
  A.value = true;
  L.value = true;
};
```

按钮渲染存在分支条件：

```js
isCloudMode
  ? h('div', { class: 'change-cloud-btn', onClick: pe })
  : h('div', { class: 'change-sub-grade-btn', onClick: _e }, [/* switch 图标 */]);
```

> **前置条件**：仅当 `store.state.isCloudMode === false` 时渲染 `change-sub-grade-btn`；云课堂模式下同一位置渲染 `.change-cloud-btn`，不会触发本对话框。

### 3.2 对话框元素定位

**核心选择器：**

| 目标 | 选择器 |
|---|---|
| 对话框本体 | `.el-dialog.bg-panel-dialog` |
| 遮罩层 | `.el-overlay`（对话框父级） |
| 对话框角色属性 | `role="dialog"`、`aria-modal="true"` |
| 标题 | `.el-dialog__title`（实测文本：`学科班级`） |
| 关闭按钮 | `.el-dialog__headerbtn` |
| 主体容器 | `.el-dialog__body` 内 `.main-box` |
| 学科区域 | `.subject-box`（标题 `.title` 文本：`请选择学科：`） |
| 班级区域 | `.grade-box`（标题 `.title` 文本：`请选择班级：`） |
| 教室区域 | `.classroom-box`（标题 `.title` 文本：`请选择教室：`） |
| 选项项 | `.subject-box .item`、`.grade-box .item`、`.classroom-box .item`，选中态类名 `active` |
| 教室标签 | `.classroom-box .tag`（文本：`默认教室` / `上次选择`） |
| 空态文案 | `.classroom-box .empty`（文本：`暂无推荐教室，请联系服务人员设置`） |
| 底部已选信息 | `.foot-message .selected-item` |
| 底部提示 | `.foot-tip`（文本：`确定后，学生笔将自动绑定至该教室`） |
| 确认按钮 | `.confirm-btn`；禁用态为 `.confirm-btn.disabled` |
| 云课堂切换（条件渲染） | `.header-container .btn-normal`（互动课堂）/ `.btn-cloud`（云课堂） |

**实测 DOM 挂载位置：**

```text
.left-panel.panel-item.left-panel-com
  └─ .el-overlay
       └─ .el-dialog.bg-panel-dialog[role="dialog"][aria-modal="true"]
```

> 该对话框未 teleport 到 `document.body`，而是渲染在 `LeftPanel` 子树内。因此监听 DOM 变化时应观察 `document.body` 或 `document.documentElement` 的 `subtree: true`，仅监听 `body` 直接子节点会遗漏。

**对话框内部结构（简化）：**

```text
.el-dialog.bg-panel-dialog
├─ .el-dialog__header
│  ├─ .el-dialog__title（学科班级）
│  └─ .el-dialog__headerbtn（关闭按钮）
└─ .el-dialog__body
   └─ .main-box
      ├─ .subject-box（请选择学科 + 学科列表）
      ├─ .grade-box（请选择班级 + 年级班级列表）
      ├─ .classroom-box（请选择教室 + 教室列表 / 空态）
      └─ .foot-message / .foot-tip
   └─ .confirm-btn（确定）
```

### 3.3 点击交互实测时序

在页面中安装运行时探针（MutationObserver + XHR/fetch 拦截 + Vuex subscribe）后，通过 `document.querySelector('.change-sub-grade-btn').click()` 触发点击，观测结果如下（时间为实测参考值，受环境影响会有波动）：

| 阶段 | 时间（相对点击） | 观测结果 |
|---|---|---|
| 点击触发 | 0ms | `LeftPanel` 的 `_e` 执行，`A.value = true` |
| 对话框节点挂载 | ≈ 6ms（微任务后） | `.el-overlay` 与 `.el-dialog.bg-panel-dialog` 已插入 DOM，`display: block` |
| 进入过渡动画 | ≈ 6ms → ≈ 300ms | `el-overlay` 依次带有 `dialog-fade-enter-from dialog-fade-enter-active`、`dialog-fade-enter-to`，结束后恢复为 `el-overlay` |
| 数据加载中 | ≈ 6ms → ≈ 260ms | 学科列表、班级列表已按 props 渲染；教室列表为空，显示 `.classroom-box .empty` 空态文案；同时发出 `POST /portal/findClassroom.vpage` |
| 教室列表渲染 | ≈ 260ms ~ 660ms | 接口返回后渲染教室选项（接口返回项 + 末尾追加伪选项「不用笔，直接上课」） |
| 稳定状态 | 数据返回后 | 标题「学科班级」、学科/班级/教室三段列表、底部已选信息、确定按钮均正常展示 |

**关键点：**

1. 对话框是**先挂载、后加载数据**：DOM 与过渡动画不等接口返回，教室区域在加载期间显示空态占位。
2. 打开对话框不会修改 Vuex 状态（实测打开阶段 `store.subscribe` 捕获到的 mutation 数为 0）。
3. 打开时发出的请求：`POST /portal/findClassroom.vpage`，请求体为 `{ subjectId, classId }`。

### 3.4 触发前置条件与异常边界场景

| 场景 | 条件 / 触发方式 | 行为与结果 |
|---|---|---|
| 云课堂模式 | `store.state.isCloudMode === true` | `change-sub-grade-btn` 不渲染，渲染 `.change-cloud-btn`；本对话框无入口 |
| 正常互动课堂模式 | `isCloudMode === false` | 按钮可见，点击后正常打开对话框 |
| 页面数据未就绪 | `subjectId` 或 `classId` 暂未取得 | `LeftPanel` 的 `onMounted` 逻辑 `$e()` 每 500ms 重试，直到两者存在才调用 `initClassroom`；按钮本身仍可点击，但对话框列表可能为空 |
| 无当前教室 | `store.state.selectClassroom` 为空 / `id` 为空 | 左侧面板显示提示「请确认授课班级和教室点击按钮可进行更换」；按钮仍可点击；对话框初始 `selectedClassroom` 为空对象，教室列表加载完成后若列表非空则确定按钮禁用，需先选择教室 |
| 初始打开且已有当前教室 | `selectClassroom.id` 存在 | 对话框初始选中当前教室（对应列表项带 `active`），确定按钮可用，底部显示三段已选信息与绑定提示 |
| 切换学科 / 班级 | 点击 `.subject-box .item` 或 `.grade-box .item` | 内部先清空当前教室选择并重新请求 `findClassroom`；请求期间确定按钮处于禁用态（若列表非空），接口返回后自动选中「上次选择 / 默认教室」列表首项 |
| 选择「不用笔，直接上课」 | 点击教室列表末尾伪选项（`id = "no_classroom"`） | 确认后不调用绑定接口，直接提交状态并关闭弹窗；`selectClassroom` 变为该伪选项对象 |
| 确认时绑定接口失败 | `bindApClassroom` 抛错 / 非成功 | 确认处理捕获异常后中止，不提交 Vuex、不关闭弹窗 |
| 连续点击触发按钮 | 弹窗已打开时再次触发按钮 | `A.value` 已为 `true`，组件不会重复挂载，不会产生多个对话框实例 |
| 关闭按钮关闭 | 点击 `.el-dialog__headerbtn` | 触发 `before-close` → 父组件将 `A.value = false` → 对话框卸载；不提交、不改状态、无接口请求（实测） |
| 遮罩点击 | 点击 `.el-overlay` | 自动化 DOM `.click()` 未触发关闭；如需依赖遮罩关闭，建议在真实交互中复核或通过显式点击关闭按钮处理 |
| 教室列表为空 | 接口返回空数组 | 仍会追加伪选项「不用笔，直接上课」；确认按钮禁用条件取决于列表长度与已选教室状态 |
| 云课堂数据非空且处于首页 | `cloudListInfo.length > 0` 且 `isHomePage` | 标题区显示「互动课堂 / 云课堂」切换；切到云课堂后主体渲染云课堂列表，确认 payload 变为 `{ isCloudMode: true, cloud }`（当前测试环境 `cloudListInfo` 为空，该分支未实际展示） |

---

## 4. 功能链路深度分析

### 4.1 对话框打开与数据加载

**触发链路：**

```text
点击 .change-sub-grade-btn
  → LeftPanel._e()
  → A.value = true（挂载 SubjectGradeDialog）
  → 传入 props：
       isHomePage = true
       selectedSubject = store.selectedSubject
       subjectList = store.subjectList
       gradeList = store.gradeList
       selectClass = store.selectClass
       selectClassroom = store.selectClassroom
  → SubjectGradeDialog.setup()
  → onMounted：
       B = selectedSubject
       z = flatten(selectedSubject.gradeVos → classVos)
       _ = selectClass
       u(true)：
         C = props.selectClassroom
         initClassroom(subjectId, classId, C.id, false)
           → POST /portal/findClassroom.vpage
           → 组装 classroomList / lastSelectedClassroomId / defaultClassroomId
  → BgDialog 内部 el-dialog 以 modelValue=true 渲染
  → 页面出现 .el-dialog.bg-panel-dialog
```

**`useClassroom` 组合式函数职责：**

| 成员 | 说明 |
|---|---|
| `inited` | 教室列表是否已完成初始化 |
| `classroomList` | 教室选项列表（接口数据 + 伪选项 `no_classroom`，经排序去重） |
| `lastSelectedClassroomId` | 接口返回的 `lastClassroomId` |
| `defaultClassroomId` | 列表中 `isDefault === true` 的教室 ID |
| `isXZClass` | `selectClass.groupType === "TEACHER_GROUP"` |
| `isJXClass` | `selectClass.groupType === "WALKING_GROUP"` |
| `isCurrentNoClassroom` | `selectClassroom.id === "no_classroom"` |
| `hasRoom` | `!!selectClassroom?.id` |
| `currentClassroomName` | 有教室 ID 时取 `selectClassroom.name`，否则显示「未选教室」 |
| `initClassroom(subjectId, classId, selectedClassroomId, autoBind)` | 请求 `findClassroom`，构建教室列表；`autoBind` 为 true 且为 `TEACHER_GROUP` 时执行自动绑定流程 |
| `setRelativeStoreState(payload)` | 提交 `SET_SUB_GRAD_CLASS_ACT`，同步 Vuex 与 localStorage |
| `bindClassroom(classroomId, classId)` | 请求 `bindApClassroom`，绑定学生笔与教室 |

**教室列表组装规则：**

1. 取接口返回 `data.classrooms`（每项结构 `{ id, name, isDefault }`）。
2. 末尾追加伪选项：`{ id: "no_classroom", isDefault: false, name: "不用笔，直接上课" }`。
3. 取 `lastClassroomId` 作为上次选择，取 `isDefault === true` 作为默认教室。
4. 排序：若上次选择存在且不等于默认教室，先放上次选择（并标记 `lastUsed = true`，对应「上次选择」标签）；再放默认教室（对应「默认教室」标签）；其余按接口顺序追加；按 `id` 去重。
5. `defaultPickedClassroom = 排序后列表首项`（当存在上次选择或默认教室时）。

### 4.2 对话框内交互

**组件内部状态（`SubjectGradeDialog`）：**

| 变量 | 含义 |
|---|---|
| `B` | 当前选中的学科对象 |
| `_` | 当前选中的班级对象（含 `gradeName/levelName/gradeId/classId/...`） |
| `C` | 当前选中的教室对象 |
| `k` | 对话框内云课堂 / 互动课堂切换状态，默认取 store 的 `isCloudMode` |
| `D` | 云课堂模式下选中的课程对象 |
| `z` | 当前学科下扁平化后的班级列表 |
| `ae` | 接口返回的 `enable` 标记（保存在本地状态，当前构建中未参与确认按钮禁用判断） |

**交互行为：**

- **切换学科**：`B = 新学科` → 重新扁平化班级列表 `z` → 默认选中首个班级 `_ = z[0]` → 调用 `u()` 重新加载该学科/班级的教室列表。
- **切换班级**：`_ = 新班级` → 调用 `u()` 重新加载教室列表。
- **切换学科 / 班级时的教室自动选择**：`u(false)` 先将 `C` 置为 `{}`，调用 `initClassroom(..., '')`；接口返回后若存在 `defaultPickedClassroom` 则自动选中列表首项（上次选择优先，其次默认教室），并更新 `ae = enable`。
- **选择教室**：`C = 选中项`；底部已选信息更新为「学科、年级班级、教室」三段；当 `C.id` 存在时显示提示「确定后，学生笔将自动绑定至该教室」。
- **确定按钮禁用规则（源码逻辑）：**
  - 云课堂模式且已选课程 `D` → 可用
  - `hiddenClassroom` 为 true（本页面未传入）→ 可用
  - 否则若 `classroomList.length > 0` → 仅当 `C.id` 存在时可用
  - 若 `classroomList.length === 0` → 不禁用
- **关闭**：点击右上角关闭按钮 → `BgDialog` 触发 `beforeClose` → `SubjectGradeDialog` 发出 `beforeClose` → `LeftPanel` 将 `A.value = false` → 组件卸载、DOM 移除。

### 4.3 确认提交全链路（核心业务链路）

```text
点击 .confirm-btn（非 disabled）
  → BgDialog.confirm()
  → SubjectGradeDialog.S() 发出 confirm 事件
  → 非云课堂 payload：
       {
         actSub: 学科对象,
         actGrade: { gradeName, gradeId },
         actClass: 班级对象,
         actRoom: 教室对象
       }
  → LeftPanel 的确认处理 Y(q)：
       1) 若 q.isCloudMode 为真：
            q.cloud ? commit("SET_CURCLOUD_INFO", q.cloud)
                    : commit("SET_CURCLOUD_INFO", null)
          关闭弹窗
       2) 非云课堂：
           commit("SET_CURCLOUD_INFO", null)
           解构 actSub / actGrade / actClass / actRoom
           若 actRoom.id === "no_classroom"：
              setRelativeStoreState(q) → commit("SET_SUB_GRAD_CLASS_ACT", ...)
              关闭弹窗
           否则：
              若 actRoom.id 存在：
                await bindClassroom(actRoom.id, actClass.classId)
                  → POST /portal/bindApClassroom.vpage
                  → 失败则中止（不提交、不关闭）
              setRelativeStoreState(q) → commit("SET_SUB_GRAD_CLASS_ACT", ...)
              关闭弹窗
  → mutation SET_SUB_GRAD_CLASS_ACT 执行：
       state.selectedSubject = actSub
       state.selectGrade = actGrade
       state.selectClass = actClass
       state.selectClassroom = actRoom || {}
       userId = state.userInfo.userId
       delete payload.actRoom
       localStorage.setItem(userId, JSON.stringify(payload))
  → 下游响应式更新：
       左侧面板顶部学科 / 年级班级 / 教室名称刷新
       右侧面板等依赖 selectedSubject / selectClass 的组件重新拉取数据
       （实测确认后触发 POST /assignment/loadLastAssignment.vpage 重新加载最近作业）
```

**实测确认阶段记录（脱敏）：**

| 观测项 | 结果 |
|---|---|
| 请求 1（打开时） | `POST /portal/findClassroom.vpage`，请求体键：`subjectId`、`classId`，响应 200 |
| 请求 2（确认时） | `POST /portal/bindApClassroom.vpage`，请求体键：`classroomId`、`classId`，响应 200，`data` 为字符串 |
| 请求 3（状态更新后的下游请求） | `POST /assignment/loadLastAssignment.vpage`，由右侧面板监听状态变化后触发 |
| Vuex mutation 顺序 | 先 `SET_CURCLOUD_INFO`（payload 为 `null`），绑定成功后 `SET_SUB_GRAD_CLASS_ACT` |
| 确认后弹窗状态 | `.el-dialog.bg-panel-dialog` 从 DOM 移除 |
| 确认后 `localStorage` | 键 `<userId>` 被重写，顶层键仍为 `actSub`、`actGrade`、`actClass`（不包含 `actRoom`） |

### 4.4 页面初始化阶段的恢复与自动绑定链路

页面加载时存在两条与班级 / 教室相关的链路，是理解「刷新后当前教室如何恢复」的关键。

#### 链路 A：`getBaseInfo` action（应用启动）

```text
App onMounted
  → commit("SET_CLOUDMODE_INFO", await queryCloudClassList(...))
  → dispatch("getBaseInfo")
      Promise.all([
        getUserInfo,        // POST /portal/getUserInfo.vpage
        getBaseInfo,        // POST /portal/getBaseInfo.vpage
        getRecentFilterJiaoCai, // POST /base/getRecentFilterJiaoCai.vpage
        loadBackground      // POST /base/loadBackground.vpage
      ])
  → commit("SET_USER_INFO", userInfo)
  → 读取 localStorage[userId] 中的 actClass
  → 组装初始 payload：
       actSub   = { id: recentFilterJiaoCai.classSubjectId }
       actGrade = { gradeId: recentFilterJiaoCai.gradeId }
       actClass = localStorage[userId].actClass || { classId: recentFilterJiaoCai.classId }
       actRoom  = {}
  → commit("SET_SUB_GRAD_CLASS_ACT", payload)
  → commit("SET_RECENT_FILTER_JIAO_CAI", recentFilterJiaoCai)
  → commit("SETBASEINFO", baseInfo)
  → commit("updateCacheInitStatus", true)
  → commit("SET_CLASSROOM_BG", background)
```

> 说明：初始化阶段 `actRoom` 为空对象，`localStorage` 只用于恢复 `actClass`；最终当前教室由链路 B 的 `initClassroom` 与自动绑定流程恢复并写回 store。

#### 链路 B：`LeftPanel` 初始化（`onMounted`）

```text
LeftPanel onMounted → $e()
  → 若 subjectId 或 classId 不存在，500ms 后重试
  → initClassroom(subjectId, classId)  // 第 4 个参数 autoBind 默认 true
      → POST /portal/findClassroom.vpage
      → 构建 classroomList，得到 lastClassroomId / defaultClassroomId
      → 若 autoBind && isXZClass（groupType === "TEACHER_GROUP"）：
           ae()：
             targetId = lastClassroomId || defaultClassroomId
             找到对应教室对象
             POST /portal/findClassroomBindList.vpage { classroomId }
               → 返回已绑定该教室的 classId 数组
             若返回数组为空 或 包含当前 classId：
               POST /portal/bindApClassroom.vpage { classroomId, classId }
               commit("SET_SUB_GRAD_CLASS_ACT", { actSub, actGrade, actClass, actRoom })
               → 同步写入 localStorage[userId]
  → inited = true
```

**页面首次加载实测网络顺序（性能条目，时间近似值）：**

```text
/portal/getUserInfo.vpage
/portal/getBaseInfo.vpage
/base/getRecentFilterJiaoCai.vpage
/base/loadBackground.vpage
...
/portal/findClassroom.vpage
/portal/findClassroomBindList.vpage
/portal/bindApClassroom.vpage
```

> 这解释了为何页面加载完成后，store 中的 `selectClassroom` 已经被填充为当前教室，且 `localStorage[<userId>]` 已存在数据。

### 4.5 接口契约汇总

| 接口 | 方法 | 请求体 | 响应结构（已脱敏为字段类型） | 触发时机 |
|---|---|---|---|---|
| `/portal/findClassroom.vpage` | POST | `{ subjectId: number, classId: number }` | `{ data: { classId: number, enable: boolean, lastClassroomId: string, classrooms: Array<{ id: string, name: string, isDefault: boolean }> }, success: boolean, message: string, code: string, extensions: object }` | 打开对话框、切换学科/班级、页面初始化 |
| `/portal/findClassroomBindList.vpage` | POST | `{ classroomId: string }` | `{ data: number[], success: boolean, code: ..., message: string }`（`data` 为已绑定该教室的班级 ID 数组） | `TEACHER_GROUP` 班级自动绑定前校验 |
| `/portal/bindApClassroom.vpage` | POST | `{ classroomId: string, classId: number }` | `{ data: string, success: boolean, message: string, code: string, extensions: object }` | 对话框确认（非 `no_classroom`）、页面自动绑定 |
| `/portal/getUserInfo.vpage` | POST | `{}` | 用户信息（含 `userId`、`userName`、`avatarImg`、`teachingRegionCode`、功能开关等） | 应用启动 `getBaseInfo` action |
| `/portal/getBaseInfo.vpage` | POST | `{}` | 学科 / 年级 / 班级树（用于 `subjectList`、`gradeList`、`selectedSubject` 等） | 应用启动 `getBaseInfo` action |
| `/base/getRecentFilterJiaoCai.vpage` | POST | `{}`（独立 baseURL，携带凭证） | 最近筛选教材信息（含 `classSubjectId`、`gradeId`、`classId` 等） | 应用启动 `getBaseInfo` action |
| `/assignment/loadLastAssignment.vpage` | POST | `{ classId, subjectId, homeworkType }` | `{ data: Array<{ homeworkId, homeworkName, homeworkType, dataId, classId, groupId, createTime, wrongQuestions, questionSize, joinRate, type }>, ... }` | 右侧面板监听学科/班级变化后刷新最近作业 |
| `/portal/queryCloudClassList.vpage`（对应 `queryCloudClassList`） | - | - | 云课堂列表 | 应用启动 `SET_CLOUDMODE_INFO` |

> 以上接口均走同源请求（`ppc.17zuoye.com`），实测为 XHR POST + JSON 请求体，响应统一带有 `success` / `code` / `message` 包装字段，业务数据位于 `data`。

### 4.6 数据流向总览

```text
[页面加载]
  getUserInfo / getBaseInfo / getRecentFilterJiaoCai / loadBackground
        │
        ▼
  Vuex SET_USER_INFO / SETBASEINFO / SET_SUB_GRAD_CLASS_ACT / ...
        │                              │
        │                              └─ localStorage[<userId>]（actSub / actGrade / actClass）
        ▼
  store.selectedSubject / selectGrade / selectClass / selectClassroom

[左侧面板初始化]
  initClassroom → /portal/findClassroom.vpage
        │
        ├─ 填充组件内 classroomList / lastSelectedClassroomId / defaultClassroomId
        └─ TEACHER_GROUP 自动绑定：
             /portal/findClassroomBindList.vpage
             /portal/bindApClassroom.vpage
             → commit SET_SUB_GRAD_CLASS_ACT
             → 更新 store + 写 localStorage

[点击 change-sub-grade-btn]
  SubjectGradeDialog 挂载
        │
        ├─ props 读取 store 当前值（初始选中项）
        └─ 异步加载教室列表（findClassroom）

[用户交互]
  切换学科/班级 → 重新 findClassroom → 自动选中上次/默认教室
  选择教室 → 仅更新对话框内部状态 C

[确认]
  bindApClassroom（非 no_classroom）
        │ 成功
        ▼
  commit SET_SUB_GRAD_CLASS_ACT
        ├─ 更新 Vuex：selectedSubject / selectGrade / selectClass / selectClassroom
        ├─ 删除 payload.actRoom 后写入 localStorage[<userId>]
        └─ 触发下游组件（如最近作业）重新请求接口
```

---

## 5. 存储机制全面调研

### 5.1 Vuex Store（核心状态源）

**访问方式：**

```js
const app = document.querySelector('#app').__vue_app__;
const store = app.config.globalProperties.$store;
// 或通过 provide 注入的 'store'
```

**state 字段（与班级 / 教室直接相关）：**

| 字段 | 类型 | 含义 / 结构 |
|---|---|---|
| `selectedSubject` | Object | 当前学科对象：`{ id, name, code, classList, gradeVos }`，`gradeVos` 内含年级与班级树 |
| `subjectList` | Array | 可选学科列表（每项结构同 `selectedSubject`） |
| `selectGrade` | Object | 当前年级：`{ gradeName, gradeId }` |
| `gradeList` | Array | 当前学科下的年级列表：`{ gradeId, gradeName, classVos }` |
| `selectClass` | Object | 当前班级：`{ gradeId, gradeName, classId, className, clazzGroupId, groupType }` |
| `selectClassroom` | Object | 当前教室：`{ id, name, isDefault }`；可能为 `{}` 或伪选项 `{ id: "no_classroom", isDefault: false, name: "不用笔，直接上课" }` |
| `subjectId` / `gradeId` / `classId` | Number | 当前学科 / 年级 / 班级 ID（`gradeId`、`classId` 初始为 0，由 mutation 维护） |
| `classroomData` | Object | 开始上课接口返回的课堂数据（由 `CREATE_CLASSROOM` 写入） |
| `userInfo` | Object | 用户信息，其中 `userId` 被用作 localStorage 键名 |
| `recentFilterJiaoCai` | Object | 最近筛选教材信息，含 `classSubjectId`、`gradeId`、`classId`，用于初始化兜底 |
| `isCloudMode` | Boolean | 是否云课堂模式；为 true 时切换按钮变为 `.change-cloud-btn` |
| `curCloudInfo` | Object / null | 当前云课堂信息 |
| `cloudListInfo` | Array | 云课堂列表 |
| `classRoomBg` | Object | 教室背景信息（含 `schoolId` 等） |
| `regionConfig` | Object | 区域配置 |
| `ClassRoomBgUrl` | String / null | 教室背景图地址 |
| `cacheInitFinish` | Boolean | 缓存初始化完成标记 |
| `homeSearchText` | String | 首页搜索文本 |
| `selectTerm` | Object | 学期信息 |
| `inClient` | Boolean | 是否 `inClient=true` 客户端环境 |

**getters：**

| getter | 计算逻辑 |
|---|---|
| `gradeId` | `Number(selectClass.gradeId)` |
| `classId` | `Number(selectClass.classId)` |
| `subjectId` | `Number(selectedSubject.id)` |
| `clazzGroupId` | `Number(selectClass.clazzGroupId)` |
| `schoolId` | `Number(classRoomBg?.schoolId)` |
| `recentFilterJiaoCai` | `state.recentFilterJiaoCai` |
| `cacheInitFinish` | `state.cacheInitFinish` |
| `cloudeModeSelectedSubject` / `cloudeModeSelectedGrade` / `cloudeModeSelectedClass` | 云课堂模式下从 `curCloudInfo` 与学科树中反查对应对象 |

**mutations：**

| mutation | 行为 |
|---|---|
| `SET_SUB_GRAD_CLASS_ACT` | 核心写入：`selectedSubject = actSub`、`selectGrade = actGrade`、`selectClass = actClass`、`selectClassroom = actRoom || {}`；取 `userInfo.userId`，`delete payload.actRoom` 后 `localStorage.setItem(userId, JSON.stringify(payload))` |
| `SETBASEINFO` | 写入 `subjectList`，重建 `selectedSubject` / `gradeList` / `selectGrade` / `selectClass` / `subjectId`，并将 `selectClassroom` 重置为 `{}` |
| `CREATE_CLASSROOM` | 写入 `classroomData`、`subjectId`、`classId` |
| `SET_USER_INFO` | 写入 `userInfo` 与 `regionConfig` |
| `SET_RECENT_FILTER_JIAO_CAI` | 写入 `recentFilterJiaoCai` |
| `SET_CLASSROOM_BG` | 写入 `ClassRoomBgUrl` 与 `classRoomBg` |
| `SET_CLOUDMODE_INFO` | 写入 `cloudListInfo`，并重置 `curCloudInfo = null`、`isCloudMode = false` |
| `SET_CURCLOUD_INFO` | 写入 `curCloudInfo`，`isCloudMode = !!payload` |
| `SETROUTEBASE` | 将路由参数写入 `selectedSubject` / `selectClass` / `initParams` |
| `updateCacheInitStatus` | 更新 `cacheInitFinish` |
| `setHomeSearchText` | 更新首页搜索文本 |

**actions：**

| action | 行为 |
|---|---|
| `getBaseInfo` | 并行请求用户信息、基础信息、最近筛选教材、背景；合并 `localStorage[userId].actClass` 后初始化 store |
| `startInteraction` | 依据当前/云课堂状态组装课堂启动参数，调用 `startClassroom` 接口并 `commit("CREATE_CLASSROOM")`，随后打开授课页面 |

**同步规则：**

- 组件只通过 `commit` / `dispatch` 修改 store，没有直接写 `store.state` 的业务代码（本次链路内）。
- `selectClassroom` 只在 `SET_SUB_GRAD_CLASS_ACT` 中按 `actRoom` 更新；`SETBASEINFO` 会将其重置为空对象。
- 云课堂相关状态通过 `SET_CLOUDMODE_INFO` / `SET_CURCLOUD_INFO` 独立管理，不写入班级 localStorage 键。

### 5.2 localStorage

**当前页面 localStorage 键清单（脱敏）：**

| 键 | 大小级别 | 是否与班级/教室相关 | 说明 |
|---|---|---|---|
| `<userId>`（原始用户 ID 字符串作为键） | 约 0.5KB | **是（核心）** | 存储当前学科、年级班级、班级对象；由 `SET_SUB_GRAD_CLASS_ACT` 写入 |
| `lang` | 小 | 否 | 语言标识（值为 `zh-CN`） |
| `gm:showExitDialog` | 小 | 否 | 用户脚本设置项 |
| `DURATION_TAG_*`（含 `_uid`） | 小 | 否 | 埋点 / 统计相关 |
| `DEVICE_UUID` | 小 | 否 | 设备标识 |
| `<userId>cloudquit`（代码中读取的键模式） | - | 间接相关 | 云课堂退出确认相关标记；当前环境未实际存在该键 |

**核心键 `<userId>` 数据结构：**

```json
{
  "actSub": {
    "id": "<number>",
    "name": "<string>",
    "code": "<string>",
    "classList": [],
    "gradeVos": [
      {
        "gradeId": "<string>",
        "gradeName": "<string>",
        "classVos": [
          {
            "gradeId": "<string>",
            "gradeName": "<string>",
            "classId": "<number>",
            "className": "<string>",
            "clazzGroupId": "<number>",
            "groupType": "<string>"
          }
        ]
      }
    ]
  },
  "actGrade": {
    "gradeName": "<string>",
    "gradeId": "<string>"
  },
  "actClass": {
    "gradeId": "<string>",
    "gradeName": "<string>",
    "classId": "<number>",
    "className": "<string>",
    "clazzGroupId": "<number>",
    "groupType": "<string>"
  }
}
```

**关键规则：**

1. **键名即 `userInfo.userId`**（未加前缀），属于敏感用户标识，文档与日志中不得明文输出。
2. 顶层仅包含 `actSub`、`actGrade`、`actClass` 三个字段。
3. **不包含 `actRoom`**：mutation 中先 `delete o.actRoom` 再序列化，因此教室信息不会写入 localStorage；刷新后教室通过 `findClassroom` 与自动绑定流程恢复。
4. **写入时机**：
   - 页面初始化 `getBaseInfo` action 调用 `commit("SET_SUB_GRAD_CLASS_ACT", m)`；
   - `TEACHER_GROUP` 班级自动绑定成功后；
   - 用户在对话框中点击确定且 `bindApClassroom` 成功（或选择 `no_classroom` 直接提交）后。
5. **读取时机**：
   - 应用启动时 `getBaseInfo` action 读取 `localStorage[userId]`，解析 `actClass` 作为初始班级；
   - `SETBASEINFO` 等 mutation 不会读取该键。
6. 页面打开对话框、切换选项、取消关闭均不会写入 localStorage（实测确认前无写入）。

### 5.3 其他存储载体排查

| 载体 | 调研结果 |
|---|---|
| `sessionStorage` | 当前页面为空，未存储班级 / 教室相关数据 |
| IndexedDB | `indexedDB.databases()` 返回空数组，无业务数据库 |
| Cache Storage | `caches.keys()` 返回空数组 |
| Cookie | 仅存在登录态 / 会话相关 Cookie，未发现班级 / 教室业务字段（Cookie 值不在文档中记录） |
| `window` 全局变量 | 未发现挂载业务 store 的全局变量；`window` 上仅浏览器原生 `cookieStore` 命中关键字 |
| `history.state` | 仅 Vue Router 的 `back/current/forward/position/replaced/scroll` 等路由状态，无班级/教室数据 |
| URL 查询串 | 课堂主页路由为 hash `#/main`，本次未从 URL 中读取班级/教室数据；`inClient=true` 仅影响 `state.inClient` |
| 组件内部状态 | 见 5.4 |
| 接口响应缓存 | 未见独立的响应缓存层；`findClassroom` / `findClassroomBindList` 等结果保存在组件局部 ref 或临时变量中，页面刷新即失效；store 保存最近一次学科/班级/教室选择结果 |

### 5.4 组件内部状态

**`LeftPanel`：**

| 变量 | 作用 |
|---|---|
| `A` | 控制 `SubjectGradeDialog` 是否挂载（点击 `change-sub-grade-btn` 置 true） |
| `L` | 点击按钮后置 true，用于相关提示/弹层状态控制 |
| `b` / `_` / `$` | 退出登录弹层、确认弹层等状态 |
| 从 store 映射 | `selectedSubject`、`selectGrade`、`subjectList`、`gradeList`、`selectClass`、`selectClassroom`、`cloudListInfo`、`curCloudInfo`、`isCloudMode` 等 |

**`SubjectGradeDialog`：**

| 变量 | 作用 |
|---|---|
| `B` | 选中学科 |
| `_` | 选中班级 |
| `C` | 选中教室 |
| `k` | 对话框内云课堂/互动课堂切换状态 |
| `D` | 选中云课堂课程 |
| `z` | 当前学科下扁平化班级列表 |
| `ae` | 教室初始化返回的 `enable` 标记 |

**`useClassroom` 组合式函数（每次调用创建独立局部状态）：**

- `inited`、`classroomList`、`lastSelectedClassroomId`、`defaultClassroomId`
- 计算属性：`isXZClass`、`isJXClass`、`isCurrentNoClassroom`、`hasRoom`、`currentClassroomName`

> 注意：`useClassroom` 的局部状态不是全局共享的；`LeftPanel` 与 `SubjectGradeDialog` 各自持有一份，二者通过 props 与 Vuex store 同步。

---

## 6. 后续开发技术依据与接入建议

### 6.1 读取当前班级 / 教室状态

推荐优先读取 Vuex store（完整且实时，包含教室对象）：

```js
const app = document.querySelector('#app').__vue_app__;
const store = app?.config.globalProperties?.$store;

const subject = store?.state.selectedSubject;   // 当前学科
const grade = store?.state.selectGrade;         // 当前年级
const clazz = store?.state.selectClass;         // 当前班级
const classroom = store?.state.selectClassroom; // 当前教室
const isCloudMode = store?.state.isCloudMode;
```

如需仅读取持久化兜底信息，可读取 `localStorage[String(store.state.userInfo.userId)]`，但需注意其中**不含 `actRoom`**，不能用于还原当前教室。

### 6.2 以编程方式触发切换

**方式一：模拟用户点击（推荐用于完整走通 UI 流程）**

```js
const btn = document.querySelector('.change-sub-grade-btn');
if (btn) btn.click();
// 等待 .el-dialog.bg-panel-dialog 出现
// 等待 .classroom-box .item 渲染完成（接口返回后）
```

**方式二：直接切换状态（跳过弹窗，需自行保证业务一致性）**

```js
// 1) 先调用绑定接口
await fetch('/portal/bindApClassroom.vpage', {
  method: 'POST',
  credentials: 'include',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ classroomId: '<classroomId>', classId: '<classId>' })
});

// 2) 再提交 Vuex mutation（注意：mutation 会 delete payload.actRoom）
store.commit('SET_SUB_GRAD_CLASS_ACT', {
  actSub: store.state.selectedSubject,
  actGrade: store.state.selectGrade,
  actClass: store.state.selectClass,
  actRoom: { id: '<classroomId>', name: '<classroomName>', isDefault: false }
});
```

> 直接 commit 时建议传入对象副本，因为 `SET_SUB_GRAD_CLASS_ACT` 会删除 `payload.actRoom` 并修改传入对象；若使用 `no_classroom` 则无需调用绑定接口。

### 6.3 监听对话框生命周期

```js
const observer = new MutationObserver(() => {
  const dialog = document.querySelector('.el-dialog.bg-panel-dialog');
  if (dialog) {
    // 对话框已挂载；此时教室列表可能仍在加载
  }
});
observer.observe(document.documentElement, { childList: true, subtree: true });
```

- 等待教室列表加载完成：监听 `.classroom-box .item` 数量变化，或等待 `.classroom-box .empty` 消失。
- 判断确认按钮可用：`!document.querySelector('.confirm-btn.disabled')`。
- 点击确认：`document.querySelector('.confirm-btn')?.click()`。
- 关闭弹窗：`document.querySelector('.el-dialog__headerbtn')?.click()`。

### 6.4 开发注意事项

1. **敏感标识**：`localStorage` 键名为原始 `userId`；接口请求与日志中涉及 `classId`、`classroomId`、`clazzGroupId`、`userId` 等字段，输出或上报时需脱敏。
2. **按钮条件渲染**：`change-sub-grade-btn` 仅在 `isCloudMode === false` 时存在；云课堂模式下应查找 `.change-cloud-btn`。
3. **异步加载时序**：对话框先挂载后加载教室数据，不能假定弹窗出现时 `.classroom-box .item` 已存在；需等待接口返回后的 DOM 更新。
4. **确认按钮禁用态**：通过 `.confirm-btn.disabled` 判断；禁用状态下点击不会触发确认事件。
5. **mutation 副作用**：`SET_SUB_GRAD_CLASS_ACT` 会删除 payload 的 `actRoom` 并写 localStorage；调用方若需保留 `actRoom`，应传入副本。
6. **接口失败处理**：`bindApClassroom` 失败时弹窗保持打开且状态不更新；若开发自定义流程，应在接口成功后再提交状态。
7. **自动绑定逻辑**：页面加载时 `TEACHER_GROUP` 班级会自动执行 `findClassroomBindList` + `bindApClassroom` + 状态提交；新增功能若也修改教室绑定，需考虑与该流程的先后顺序，避免重复绑定或状态覆盖。
8. **下拉/弹层层级**：对话框渲染在 `.left-panel` 内部而非 `body` 末尾；自定义样式或事件监听需注意作用域与冒泡路径。

---

## 7. 脱敏与合规说明

- 本文档未记录任何真实班级名称、教室名称、教室编号、学校名称、用户姓名、用户 ID、学科名称或业务主键明文。
- 接口响应与 localStorage 示例仅保留字段名与数据类型，字段值均以占位符表示。
- 实测过程中的页面数据仅用于本次结构分析，未导出到文档或项目仓库。
