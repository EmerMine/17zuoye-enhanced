// ==UserScript==
// @name         闵智作业增强
// @icon         https://cdn-cnc.17zuoye.cn/ucenter/public/skin/common/images/minhang.ico
// @version      1.2.0
// @author       EmerMine
// @description  修复语言标识符及授课页面退出弹窗卡顿，并隐藏一些烦人的提示 / 按钮，支持自定义退出登录按钮显示及行为。
// @license      GPL-3.0 License
// @match        *://*.17zuoye.com/*
// @match        *://*.imm.aliyuncs.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @run-at       document-start
// @homepageURL  https://github.com/EmerMine/minzhizuoye-enhanced
// @supportURL   https://github.com/EmerMine/minzhizuoye-enhanced/issues
// @downloadURL  https://raw.githubusercontent.com/EmerMine/minzhizuoye-enhanced/main/main.user.js
// @updateURL    https://raw.githubusercontent.com/EmerMine/minzhizuoye-enhanced/main/main.meta.js
// ==/UserScript==

(function () {
  'use strict';

  // ===== 域名与访问权限校验（必须最先执行，未通过则终止一切逻辑）=====
  // 仅允许在 17zuoye.com 及其子域名下运行；
  // imm.aliyuncs.com（WPS 放映器）页面只有在可证明被 17zuoye.com 页面内嵌时才放行，
  // 任何第三方站点引用 imm.aliyuncs.com 资源时脚本完全不执行、不产生任何副作用。
  const ZUOYE_HOST_RE = /(?:^|\.)17zuoye\.com$/i;
  // WPS 播放器 iframe 域：17zuoye.com 通过内嵌 iframe（imm.aliyuncs.com）放映 PPT
  const WPS_PLAYER_HOST_RE = /(?:^|\.)imm\.aliyuncs\.com$/i;

  function isZuoyeHostUrl(value) {
    if (!value) return false;
    try {
      return ZUOYE_HOST_RE.test(new URL(value, location.href).hostname);
    } catch (error) {
      return false;
    }
  }

  // 祖先链 origin：Chrome / Safari 支持，跨域时也只暴露 origin，不含路径
  function readAncestorOrigins() {
    try {
      const list = location.ancestorOrigins;
      if (!list || typeof list.length !== 'number') return [];
      const origins = [];
      for (let i = 0; i < list.length; i += 1) origins.push(String(list[i]));
      return origins;
    } catch (error) {
      return [];
    }
  }

  // 判断当前 imm.aliyuncs.com 文档是否被 17zuoye.com 页面内嵌
  function isEmbeddedByZuoyePage() {
    const origins = readAncestorOrigins();
    if (origins.length) return origins.some(isZuoyeHostUrl);
    // 不支持 ancestorOrigins 时回退：必须确实处于 iframe 中，且 referrer 为 17zuoye.com
    let framed = false;
    try {
      framed = window.top !== window.self;
    } catch (error) {
      framed = true;
    }
    return framed && isZuoyeHostUrl(document.referrer);
  }

  const hostAllowed =
    ZUOYE_HOST_RE.test(location.hostname) ||
    (WPS_PLAYER_HOST_RE.test(location.hostname) && isEmbeddedByZuoyePage());

  if (!hostAllowed) {
    // 非 17zuoye.com 环境下的 imm.aliyuncs.com：不启用任何功能、不产生任何副作用，
    // 仅在脚本管理器菜单中留一个无响应的占位命令，便于用户确认当前状态
    if (WPS_PLAYER_HOST_RE.test(location.hostname)) {
      try {
        if (typeof GM_registerMenuCommand === 'function') {
          GM_registerMenuCommand('（脚本未加载）', () => {});
        }
      } catch (error) {
        /* 忽略：菜单注册失败不影响脚本其余行为 */
      }
    }
    return;
  }

  // 设置项：工具栏退出退出弹窗（默认启用，仅教学资源预览页生效；设置项在所有页面都展示）
  const EXIT_SETTING_KEY = 'showExitDialog';
  const EXIT_SETTING_LABEL = '工具栏退出弹窗';
  const DEFAULT_SHOW_DIALOG = true;

  // 设置项：隐藏 Zingo 悬浮按钮（默认启用，全站生效）
  const AI_SETTING_KEY = 'hideAiChatButton';
  const AI_SETTING_LABEL = 'Zingo 按钮';
  const DEFAULT_HIDE_AI_BUTTON = true;

  const AI_CHAT_SELECTOR = '.aiChatButtonWrapper.draggable-source';
  const AI_STYLE_ID = 'ai-chat-button-hide';

  // 隐藏「更换浏览器提示」（始终启用，仅授课页 classroom 主页面生效）
  const TOAST_SELECTOR = '[class*="toast-container"]';

  // 设置项：奖励相关功能（默认启用；启用后隐藏工具栏奖励按钮与点名窗口奖励按钮，并在点名窗口原奖励按钮位置显示「关闭」按钮）
  const REWARD_SETTING_KEY = 'showRewardButton';
  const REWARD_SETTING_LABEL = '奖励相关功能';
  const DEFAULT_SHOW_REWARD = true;

  const REWARD_BUTTON_SELECTOR = 'footer.preview-footer button.btn.jiangli';
  const REWARD_ROLLCALL_REWARD_SELECTOR = 'div.RollCall.sideStyle .footer-box-btn.reward';
  const REWARD_CLOSE_BUTTON_ATTR = 'data-mzy-reward-close';
  const REWARD_CLOSE_BUTTON_TEXT = '关闭';
  const REWARD_STYLE_ID = 'reward-button-hide';

  // 设置项：作业讲评提示（默认隐藏；隐藏后授课页工具栏作业讲评提示角标不显示）
  const HOMEWORK_BADGE_SETTING_KEY = 'hideHomeworkBadge';
  const HOMEWORK_BADGE_SETTING_LABEL = '作业讲评提示';
  const DEFAULT_HIDE_HOMEWORK_BADGE = true;

  const HOMEWORK_BADGE_SELECTOR = 'button.btn.btn-badge.homework::after';
  const HOMEWORK_BADGE_STYLE_ID = 'homework-badge-hide';

  // 设置项：WPS 帮助按钮（默认隐藏；按钮在授课页面内嵌的 WPS 播放器里，故实际隐藏在 iframe 内生效）
  const WPS_HELPER_SETTING_KEY = 'showWpsHelperButton';
  const WPS_HELPER_SETTING_LABEL = 'WPS 帮助按钮';
  const DEFAULT_SHOW_WPS_HELPER = false;

  const WPS_HELPER_BUTTON_SELECTOR = '.icons.icons-other.icons-other-helper';
  const WPS_HELPER_STYLE_ID = 'wps-helper-button-hide';
  // 主页面切换设置后通过 postMessage 通知内嵌的 WPS 播放器（跨域 iframe 无法直接操作）
  const WPS_HELPER_MESSAGE_TYPE = 'mzy:wps-helper';

  // PPT 放映模式（URL 中 type=ppt / type=pptx）自动隐藏工具栏「缩放」按钮，无需配置项
  const SCALE_BUTTON_SELECTOR = 'footer.preview-footer button.btn.scale';
  const SCALE_HIDE_STYLE_ID = 'scale-button-ppt-hide';

  const PPT_RESOURCE_TYPES = ['ppt', 'pptx'];

  // PPT 放映模式右键菜单（WPS Presentation 放映态组件，右键时按需动态创建）
  const WPS_CONTEXT_MENU_SELECTOR = '.wo-component-menu.wpp-kdesign-menu.wpp_playing_menu.wpp-internal-popup';
  const WPS_MENU_HIDE_STYLE_ID = 'wps-context-menu-hide';
  // 右键菜单相关 DOM 操作统一防抖延迟
  const WPS_MENU_SYNC_DELAY = 300;

  // WPS 放映页面的提示浮层（div.tip-content）自动隐藏
  const WPS_TIP_SELECTOR = 'div.tip-content';
  const WPS_TIP_HIDE_STYLE_ID = 'wps-tip-content-hide';

  // WPS 放映器加载异常（停留在 loading-main 且伴随资源 404）自动刷新
  const WPS_STUCK_LOADING_SELECTOR = '[class*="loading-main"]';
  // 检测间隔与连续命中次数：5s × 3 = 约 15s 仍卡在加载态才判定为异常，避开正常加载过程
  const WPS_AUTO_RELOAD_CHECK_INTERVAL = 5000;
  const WPS_STUCK_REQUIRED_CHECKS = 3;
  // 刷新冷却与次数上限：避免异常持续存在时反复刷新形成死循环
  const WPS_AUTO_RELOAD_COOLDOWN = 60000;
  const WPS_AUTO_RELOAD_MAX = 3;
  const WPS_AUTO_RELOAD_WINDOW = 10 * 60 * 1000;
  const WPS_AUTO_RELOAD_STORE_KEY = 'wpsAutoReloadLog';

  // 设置项：切换到画笔时隐藏画笔面板（默认禁用，仅授课资源预览页生效）
  const BRUSH_SETTING_KEY = 'hideBrushPanelOnSwitch';
  const BRUSH_SETTING_LABEL = '切换到画笔时隐藏画笔面板';
  const DEFAULT_HIDE_BRUSH_PANEL = false;

  const BRUSH_BUTTON_SELECTOR = 'footer.preview-footer .btn.pencil';
  const BRUSH_PANEL_SELECTOR = '.brush-panel';
  const BRUSH_PANEL_HIDE_STYLE_ID = 'brush-panel-switch-hide';

  // 设置项：白板（默认内置白板；配置第三方地址后单击白板按钮改为在页面内嵌加载第三方白板，仅授课资源预览页生效）
  const WHITEBOARD_SETTING_KEY = 'whiteboardThirdPartyUrl';
  const WHITEBOARD_SETTING_LABEL = '白板';
  const DEFAULT_WHITEBOARD_URL = '';

  const WHITEBOARD_BUTTON_SELECTOR = 'footer.preview-footer .btn.tool-board';
  const WHITEBOARD_BOARD_SELECTOR = '.jx-draw-board.can-size';
  const WHITEBOARD_BOARD_HIDE_STYLE_ID = 'whiteboard-board-hide';
  // 第三方白板以内嵌层方式加载，不新开窗口 / 标签页
  const WHITEBOARD_LAYER_ID = 'whiteboard-third-party-layer';
  const WHITEBOARD_LOAD_TIMEOUT = 15000;

  // 设置项：第三方白板加载方式（内嵌渲染 / 后台加载）
  const WHITEBOARD_MODE_SETTING_KEY = 'whiteboardLoadMode';
  const WHITEBOARD_MODE_LABEL = '第三方白板加载方式';
  const WHITEBOARD_MODE_INLINE = 'inline';
  const WHITEBOARD_MODE_BACKGROUND = 'background';
  const DEFAULT_WHITEBOARD_MODE = WHITEBOARD_MODE_INLINE;

  // 触摸手势：授课资源预览页禁用捏合缩放，仅保留横向 / 纵向拖动（仅授课资源预览页生效）
  const TOUCH_ACTION_STYLE_ID = 'preview-touch-action-lock';
  const TOUCH_ACTION_VALUE = 'pan-x pan-y';

  // 设置项：进入时自动全屏（默认禁用；启用后在授课资源预览页自动点击工具栏「全屏」按钮）
  const AUTO_FULLSCREEN_SETTING_KEY = 'autoFullscreenOnEnter';
  const AUTO_FULLSCREEN_SETTING_LABEL = '进入时自动全屏';
  const DEFAULT_AUTO_FULLSCREEN = false;

  const FULLSCREEN_BUTTON_SELECTOR = 'footer.preview-footer button.btn.screen';

  // 设置项：扩展资源显示范围（默认禁用；启用后在授课页面将教学资源显示区域高度扩展至整个视口）
  const RESOURCE_EXPAND_SETTING_KEY = 'expandResourceDisplayArea';
  const RESOURCE_EXPAND_SETTING_LABEL = '扩展资源显示范围';
  const DEFAULT_RESOURCE_EXPAND = false;

  // 设置项：在新标签页中打开授课页面（默认启用；禁用后课堂主页改为当前标签页跳转，授课页退出改为回到课堂主页）
  const OPEN_TEACH_NEW_TAB_SETTING_KEY = 'openTeachPageInNewTab';
  const OPEN_TEACH_NEW_TAB_SETTING_LABEL = '在新标签页中打开授课页面';
  const DEFAULT_OPEN_TEACH_IN_NEW_TAB = true;

  const TEACH_RESOURCE_URL_RE = /\/view\/teach-resource\//i;

  // 设置项：关闭页面时是否弹出浏览器原生「离开此网站？系统可能不会保存您所做的更改。」（默认启用，仅授课资源预览页生效）
  const UNLOAD_SETTING_KEY = 'showUnloadConfirm';
  const UNLOAD_SETTING_LABEL = '关闭 / 刷新页面前询问';
  const DEFAULT_SHOW_UNLOAD = true;

  // 设置项：显示退出账户按钮（默认启用；禁用后按页面类型隐藏对应入口）
  const ACCOUNT_EXIT_SETTING_KEY = 'showAccountExitButton';
  const ACCOUNT_EXIT_SETTING_LABEL = '退出账户按钮';
  const DEFAULT_SHOW_ACCOUNT_EXIT = true;

  const CLASSROOM_ACCOUNT_EXIT_SELECTOR = '.btn-exit';
  const HEADER_ACCOUNT_EXIT_SELECTOR = '.blibsComp-header-expander-ul-li';
  const ACCOUNT_EXIT_STYLE_ID = 'account-exit-button-hide';
  const ACCOUNT_EXIT_MENU_FLAG = 'data-account-exit-menu-item';

  // 设置项：退出登录行为（自定义跳转地址，默认未配置，保持标准退出登录流程）
  const EXIT_REDIRECT_SETTING_KEY = 'logoutRedirectUrl';
  const EXIT_REDIRECT_SETTING_LABEL = '退出登录按钮行为';
  const DEFAULT_EXIT_REDIRECT_URL = '';

  const CLASSROOM_QUIT_SELECTOR = '.btn-quit';

  // 学科班级对话框内「记忆当前设置」的持久化配置键（由对话框复选框保存）
  const CLASSROOM_MEMORY_DATA_KEY = 'rememberClassroomConfig';
  // 旧版本记忆相关键，清除设置时一并清理
  const CLASSROOM_MEMORY_LEGACY_KEYS = ['rememberClassroomStateSnapshot', 'rememberClassroomState'];
  // 临时修改状态标记（用于开始上课时跳过记忆参数重定向）
  const CLASSROOM_TEMP_OVERRIDE_KEY = 'classroomTempOverride';
  // 开始上课临时参数跳过重定向标记
  const CLASSROOM_START_BYPASS_KEY = 'classroomStartBypass';
  // 临时标记有效期（毫秒）
  const CLASSROOM_TEMP_MARK_TTL = 5 * 60 * 1000;
  // 课堂主页等待页面状态初始化完成的轮询间隔、最大次数与稳定等待时间
  const CLASSROOM_MEMORY_WAIT_INTERVAL = 500;
  const CLASSROOM_MEMORY_WAIT_MAX_TRIES = 120;
  const CLASSROOM_MEMORY_SETTLE_DELAY = 800;
  // TEACHER_GROUP 班级会自动绑定教室，额外等待其完成，避免与页面自身初始化相互覆盖
  const CLASSROOM_MEMORY_ROOM_WAIT_INTERVAL = 300;
  const CLASSROOM_MEMORY_ROOM_WAIT_MAX_TRIES = 40;
  // 静默绑定教室与班级的接口
  const CLASSROOM_MEMORY_BIND_URL = '/portal/bindApClassroom.vpage';
  // 授课资源预览页需要比对的四个 URL 参数
  const CLASSROOM_MEMORY_PREVIEW_PARAMS = ['groupId', 'classId', 'subjectId', 'roomId'];
  // 伪教室 ID：不需要调用绑定接口
  const CLASSROOM_MEMORY_NO_ROOM_ID = 'no_classroom';
  // 对话框内记忆控件相关文案、选择器与标记
  const CLASSROOM_MEMORY_CHECKBOX_LABEL = '【闵智作业增强】记忆当前设置';
  const CLASSROOM_MEMORY_CLEAR_LABEL = '清除设置';
  const CLASSROOM_MEMORY_BADGE_LABEL = '记忆';
  const CLASSROOM_MEMORY_DIALOG_SELECTOR = '.el-dialog.bg-panel-dialog';
  const CLASSROOM_MEMORY_ROW_ATTR = 'data-mzy-memory-row';
  const CLASSROOM_MEMORY_CHECKBOX_ATTR = 'data-mzy-memory-checkbox';
  const CLASSROOM_MEMORY_CLEAR_ATTR = 'data-mzy-memory-clear';
  const CLASSROOM_MEMORY_BADGE_ATTR = 'data-mzy-memory-badge';
  const CLASSROOM_MEMORY_STATE_ATTR = 'data-mzy-memory-state';
  const CLASSROOM_MEMORY_UI_DEBOUNCE = 60;
  // 首次勾选记忆选项后的确认警告已确认标记（清除设置不会重置）
  const CLASSROOM_MEMORY_CONFIRM_KEY = 'classroomMemoryWarningConfirmed';
  // 首次勾选记忆选项后的确认警告文案
  const CLASSROOM_MEMORY_WARNING_TEXT =
    '【闵智作业增强】\n警告：若后续学科、班级、教室设置在外部被更改，脚本会自动代替用户改回当前设置！\n单击确定以记忆设置，本窗口不会再次弹出。';

  function readValue(key, fallback) {
    return typeof GM_getValue === 'function' ? GM_getValue(key, fallback) : fallback;
  }

  function writeValue(key, value) {
    if (typeof GM_setValue === 'function') GM_setValue(key, value);
  }

  // document-start 注入时 DOM 尚未就绪，依赖 body/head 的逻辑延后到 DOMContentLoaded
  function onReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }

  /* ---------------- 语言标识替换（en -> zh-CN，仅 17zuoye.com） ---------------- */

  const LANG_FROM = 'en';
  const LANG_TO = 'zh-CN';
  const TARGET_HOST_RE = /(?:^|\.)17zuoye\.com$/i;
  // 字段名：lang / language / locale / langCode / languageCode / i18n 等（分隔符形式）
  const LANG_KEY_RE = /(?:^|[._-])(?:current|default|user|system|ui|client)?(?:lang|language|locale|i18n)(?:code|type|id|s)?(?:$|[._-])/i;
  // 字段名：驼峰形式，如 currentLang、systemLanguage、languageCode
  const LANG_CAMEL_RE = /^(?:[a-z0-9]+)?(?:Lang|Language|Locale|I18n)(?:Code|Type|Id|s)?$/;

  const rawReplaceState = history.replaceState;
  const rawPushState = history.pushState;

  function isLangKey(key) {
    if (typeof key !== 'string') return false;
    const name = key.trim();
    return !!name && (LANG_KEY_RE.test(name) || LANG_CAMEL_RE.test(name));
  }

  // 只把值恰好为 en 的字段改写为 zh-CN，其它值原样保留
  function toLang(value) {
    return typeof value === 'string' && value.trim().toLowerCase() === LANG_FROM ? LANG_TO : value;
  }

  function isTargetHost(hostname) {
    return typeof hostname === 'string' && TARGET_HOST_RE.test(hostname);
  }

  // 查询串逐项替换：URL 参数、hash 内嵌参数都走这里
  function rewriteQuery(query) {
    if (!query) return query;
    let params;
    try {
      params = new URLSearchParams(query);
    } catch (error) {
      return query;
    }

    let changed = false;
    for (const key of Array.from(params.keys())) {
      const value = params.get(key);
      const next = toLang(value);
      if (next !== value) {
        params.set(key, next);
        changed = true;
      }
    }
    return changed ? params.toString() : query;
  }

  // 改写一个 URL 字符串（相对/绝对均可），同时处理 search 与 hash 内嵌的查询串
  function rewriteUrl(raw) {
    if (typeof raw !== 'string' || !raw) return raw;

    let url;
    try {
      url = new URL(raw, location.href);
    } catch (error) {
      return raw;
    }
    if (!isTargetHost(url.hostname)) return raw;

    let next = raw;
    const search = url.search;
    if (search.length > 1) {
      const query = search.slice(1);
      const newQuery = rewriteQuery(query);
      if (newQuery !== query) next = next.replace(search, '?' + newQuery);
    }

    const hash = url.hash;
    const mark = hash.indexOf('?');
    if (mark !== -1) {
      const hashQuery = hash.slice(mark + 1);
      const newHashQuery = rewriteQuery(hashQuery);
      if (newHashQuery !== hashQuery) next = next.replace(hash, hash.slice(0, mark + 1) + newHashQuery);
    }

    return next;
  }

  // 请求发送前改写：fetch / XHR / sendBeacon
  function patchRequests() {
    if (typeof window.fetch === 'function') {
      const rawFetch = window.fetch;
      window.fetch = function (input, init) {
        try {
          if (typeof input === 'string') input = rewriteUrl(input);
          else if (typeof URL !== 'undefined' && input instanceof URL) input = rewriteUrl(input.href);
          else if (typeof Request !== 'undefined' && input instanceof Request) {
            const next = rewriteUrl(input.url);
            if (next !== input.url) input = new Request(next, input);
          }
        } catch (error) {
          /* 改写失败时按原样发送 */
        }
        return rawFetch.call(this, input, init);
      };
    }

    if (typeof XMLHttpRequest === 'function') {
      const rawOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url) {
        try {
          arguments[1] = rewriteUrl(String(url));
        } catch (error) {
          /* 保持原参数 */
        }
        return rawOpen.apply(this, arguments);
      };
    }

    if (navigator.sendBeacon) {
      const rawBeacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (url, data) {
        return rawBeacon(rewriteUrl(url), data);
      };
    }
  }

  // 存储中的语言字段：初始化时扫描已有值，后续写入同样拦截
  function scanStorage(store) {
    if (!store) return;
    try {
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (!isLangKey(key)) continue;
        const value = store.getItem(key);
        const next = toLang(value);
        if (next !== value) store.setItem(key, next);
      }
    } catch (error) {
      /* 存储不可用时忽略 */
    }
  }

  function patchStorage() {
    try {
      const proto = Storage.prototype;
      const rawSetItem = proto.setItem;
      proto.setItem = function (key, value) {
        let next = value;
        try {
          if (isLangKey(String(key))) next = toLang(String(value));
        } catch (error) {
          /* 保持原值 */
        }
        return rawSetItem.call(this, key, next);
      };
    } catch (error) {
      /* 存储原型不可写时跳过 */
    }

    try {
      scanStorage(window.localStorage);
      scanStorage(window.sessionStorage);
    } catch (error) {
      /* 存储不可访问（隐私模式等）时跳过 */
    }
  }

  // Cookie 中的语言字段：包装 setter，写入时改写
  function rewriteCookie(text) {
    return text.replace(/(^|;\s*)([^=;\s]+)=([^;]*)/g, (whole, prefix, name, value) => {
      if (!isLangKey(name)) return whole;
      const current = value.trim();
      const next = toLang(current);
      return next === current ? whole : prefix + name + '=' + next;
    });
  }

  function patchCookie() {
    try {
      const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
      if (!desc || typeof desc.get !== 'function' || typeof desc.set !== 'function') return;
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get() {
          return desc.get.call(document);
        },
        set(value) {
          desc.set.call(document, rewriteCookie(String(value)));
        }
      });
    } catch (error) {
      /* 无法改写时保持原生行为 */
    }
  }

  // 地址栏同步：初始 URL 与路由跳转（pushState/replaceState）都做一次改写
  function rewriteCurrentLocation() {
    const next = rewriteUrl(location.href);
    if (next === location.href) return;
    try {
      rawReplaceState.call(history, history.state, '', next);
    } catch (error) {
      /* 无法改写地址时忽略 */
    }
  }

  function patchHistory() {
    if (typeof rawPushState !== 'function' || typeof rawReplaceState !== 'function') return;

    history.pushState = function (state, title, url) {
      const next = typeof url === 'string' ? rewriteUrl(url) : url;
      return rawPushState.call(history, state, title, next);
    };

    history.replaceState = function (state, title, url) {
      const next = typeof url === 'string' ? rewriteUrl(url) : url;
      return rawReplaceState.call(history, state, title, next);
    };
  }

  // 页面根节点的语言属性同步为简体中文
  function applyDocumentLang() {
    try {
      document.documentElement.lang = LANG_TO;
    } catch (error) {
      /* 忽略 */
    }
  }

  function installLanguageHooks() {
    // 逐个安装，单个环节失败（如存储被禁用）不影响其余环节
    const steps = [patchRequests, patchStorage, patchCookie, patchHistory, rewriteCurrentLocation, applyDocumentLang];
    for (const step of steps) {
      try {
        step();
      } catch (error) {
        /* 忽略 */
      }
    }
  }

  // 授课资源预览页：ppc / ketang 的 /view/teach-resource/*，退出弹窗与浏览器关闭提示均仅在此类页面生效
  function isTeachResourcePage() {
    return (
      (location.hostname === 'ppc.17zuoye.com' || location.hostname === 'ketang.17zuoye.com') &&
      location.pathname.indexOf('/view/teach-resource') === 0
    );
  }

  /* ---------------- 页面关闭确认（浏览器原生「离开此网站？」） ---------------- */

  let unloadLocked = false;
  // 工具栏“退出”流程标记：此时不额外插入提示，完全交给页面原有退出逻辑
  let exitFlow = false;
  // 白板唤起第三方白板标记：此时抑制「离开此网站？」确认，避免阻断白板唤起
  let whiteboardLaunching = false;

  function readUnloadSetting() {
    return readValue(UNLOAD_SETTING_KEY, DEFAULT_SHOW_UNLOAD);
  }

  // 沙箱模式下要操作页面真实的 window（Violentmonkey 提供 unsafeWindow）
  function pageWindow() {
    return typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  }

  // 禁用时把 onbeforeunload 置空并锁定（页面后续重新赋值也不生效）；重新启用时还原原生属性
  function syncUnloadHandler() {
    const win = pageWindow();

    if (!readUnloadSetting()) {
      if (unloadLocked) return;
      try {
        win.onbeforeunload = null;
        Object.defineProperty(win, 'onbeforeunload', {
          configurable: true,
          get: () => null,
          set: () => {}
        });
        unloadLocked = true;
      } catch (error) {
        /* 属性无法锁定时仅依靠监听器拦截 */
      }
      return;
    }

    if (!unloadLocked) return;
    unloadLocked = false;
    try {
      delete win.onbeforeunload;
    } catch (error) {
      /* 忽略 */
    }
    try {
      win.onbeforeunload = null;
    } catch (error) {
      /* 忽略 */
    }
  }

  // 捕获阶段先于页面自身的 beforeunload 处理执行；启用且处于授课资源预览页时触发原生确认，
  // 其余情况（禁用，或启用但不在授课资源预览页）一律掐断页面自身的 beforeunload 处理，确保不弹窗
  function handleBeforeUnload(event) {
    // 已通过 exit-dialog 确认退出：无论设置是否启用，都完全绕过浏览器原生 beforeunload 机制
    // （掐断页面与浏览器后续所有处理，且不写 returnValue / preventDefault，保证无阻塞直接退出）
    if (exitFlow) {
      event.stopImmediatePropagation();
      return;
    }

    // 白板按钮正在唤起第三方白板：该确认会阻断唤起，抑制一切 beforeunload 提示（不设 returnValue、不 preventDefault）
    if (whiteboardLaunching) {
      event.stopImmediatePropagation();
      return;
    }

    if (readUnloadSetting() && isTeachResourcePage()) {
      // 启用：触发浏览器原生的“离开此网站？系统可能不会保存您所做的更改。”确认
      event.preventDefault();
      event.returnValue = '';
      return '';
    }

    // 禁用，或启用但不在授课资源预览页：掐断页面自身的 beforeunload 处理，关闭页面不再出现任何提示
    // 注意不能再写 returnValue，赋任意非空值都会重新触发浏览器的确认弹窗
    event.stopImmediatePropagation();
  }

  function installUnloadGuard() {
    try {
      syncUnloadHandler();
      pageWindow().addEventListener('beforeunload', handleBeforeUnload, true);
    } catch (error) {
      /* 忽略 */
    }
  }

  // Zingo 悬浮按钮隐藏：注入样式规则，后续动态插入的元素同样生效
  function syncAiChatButton() {
    const enabled = readValue(AI_SETTING_KEY, DEFAULT_HIDE_AI_BUTTON);
    const style = document.getElementById(AI_STYLE_ID);

    if (!enabled) {
      if (style) style.remove();
      return;
    }
    if (style) return;

    const rule = document.createElement('style');
    rule.id = AI_STYLE_ID;
    rule.textContent = AI_CHAT_SELECTOR + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(rule);
  }

  /* ---------------- 答题工具互动页隐藏互动机器人（跟随「Zingo 按钮」设置） ---------------- */

  // 仅作用于答题工具互动页（ppc / ketang 的 /view/answering-tools/#/interaction），
  // 当「Zingo 按钮」设置为隐藏时，用 display:none 隐藏 div.interaction-bot；
  // 设置为显示时移除规则，保持元素原有显示状态
  const INTERACTION_BOT_SELECTOR = 'div.interaction-bot';
  const INTERACTION_BOT_STYLE_ID = 'mzy-interaction-bot-hide';
  const INTERACTION_BOT_SYNC_DELAY = 300;

  let interactionBotSyncTimer = null;
  let interactionBotObserver = null;
  let interactionBotLastHref = '';
  let interactionBotRouteTimer = null;

  function isAnsweringToolsInteractionPage() {
    return (
      (location.hostname === 'ppc.17zuoye.com' || location.hostname === 'ketang.17zuoye.com') &&
      location.pathname.indexOf('/view/answering-tools') === 0 &&
      location.hash.indexOf('#/interaction') === 0
    );
  }

  function syncInteractionBotHide() {
    try {
      const shouldHide =
        readValue(AI_SETTING_KEY, DEFAULT_HIDE_AI_BUTTON) && isAnsweringToolsInteractionPage();
      const style = document.getElementById(INTERACTION_BOT_STYLE_ID);

      if (!shouldHide) {
        if (style) style.remove();
        if (interactionBotObserver) {
          interactionBotObserver.disconnect();
          interactionBotObserver = null;
        }
        return;
      }

      if (!style) {
        const rule = document.createElement('style');
        rule.id = INTERACTION_BOT_STYLE_ID;
        rule.textContent = INTERACTION_BOT_SELECTOR + '{display:none !important;}';
        (document.head || document.documentElement).appendChild(rule);
      }

      // 仅在目标页面且需要隐藏时才挂载 DOM 观察器，避免其他页面产生额外开销；
      // div.interaction-bot 渲染或重建时重新同步隐藏规则，确保立即隐藏
      if (!interactionBotObserver) {
        interactionBotObserver = new MutationObserver(scheduleInteractionBotSync);
        interactionBotObserver.observe(document.documentElement, { childList: true, subtree: true });
      }
    } catch (error) {
      /* 忽略：样式注入或观察器异常不影响脚本其余功能 */
    }
  }

  function scheduleInteractionBotSync() {
    if (interactionBotSyncTimer !== null) return;
    interactionBotSyncTimer = setTimeout(() => {
      interactionBotSyncTimer = null;
      syncInteractionBotHide();
    }, INTERACTION_BOT_SYNC_DELAY);
  }

  function initInteractionBotHide() {
    try {
      interactionBotLastHref = location.href;
      syncInteractionBotHide();
      if (interactionBotRouteTimer !== null) return;

      // 页面加载完成后补一次同步（覆盖脚本晚于元素渲染的场景）
      window.addEventListener('load', scheduleInteractionBotSync);
      // 路由变化：hash 变化、前进后退，以及 pushState 场景的轮询兜底
      window.addEventListener('hashchange', scheduleInteractionBotSync);
      window.addEventListener('popstate', scheduleInteractionBotSync);
      interactionBotRouteTimer = setInterval(() => {
        if (location.href === interactionBotLastHref) return;
        interactionBotLastHref = location.href;
        scheduleInteractionBotSync();
      }, 500);
    } catch (error) {
      /* 忽略 */
    }
  }

  // 隐藏「更换浏览器提示」：仅授课页 classroom 主页面生效，默认启用
  function isClassroomMainPage() {
    return (
      (location.hostname === 'ketang.17zuoye.com' || location.hostname === 'ppc.17zuoye.com') &&
      location.pathname === '/view/classroom.html' &&
      location.hash.indexOf('#/main') === 0
    );
  }

  const hiddenToastNodes = new Set();
  const toastOriginalDisplay = new WeakMap();
  let toastObserver = null;

  // 目标元素不存在时静默跳过，不抛错；已隐藏过的元素不重复处理
  function hideToastContainers() {
    const nodes = document.querySelectorAll(TOAST_SELECTOR);
    if (!nodes.length) return;

    nodes.forEach(node => {
      if (hiddenToastNodes.has(node)) return;
      toastOriginalDisplay.set(node, node.style.display);
      node.style.display = 'none';
      hiddenToastNodes.add(node);
    });
  }

  function restoreToastContainers() {
    hiddenToastNodes.forEach(node => {
      node.style.display = toastOriginalDisplay.get(node) || '';
      toastOriginalDisplay.delete(node);
    });
    hiddenToastNodes.clear();
  }

  function syncHideToast() {
    const enabled = isClassroomMainPage();

    if (!enabled) {
      if (toastObserver) {
        toastObserver.disconnect();
        toastObserver = null;
      }
      restoreToastContainers();
      return;
    }

    // 先隐藏已存在的元素，再监听后续动态插入的元素；页面尚无目标元素时静默跳过
    hideToastContainers();
    if (!toastObserver && document.body) {
      toastObserver = new MutationObserver(hideToastContainers);
      toastObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  /* ---------------- 奖励相关功能 ---------------- */

  let rewardButtonObserver = null;
  let rewardCloseButton = null;

  function readRewardSetting() {
    return readValue(REWARD_SETTING_KEY, DEFAULT_SHOW_REWARD);
  }

  function findRewardRollCallRewardButton() {
    return document.querySelector(REWARD_ROLLCALL_REWARD_SELECTOR + ':not([' + REWARD_CLOSE_BUTTON_ATTR + '])');
  }

  function removeRewardCloseButton() {
    document.querySelectorAll('[' + REWARD_CLOSE_BUTTON_ATTR + ']').forEach(node => node.remove());
    rewardCloseButton = null;
  }

  // 复用点名窗口原奖励按钮的 DOM 结构、样式类、尺寸与间距，仅替换文本为「关闭」
  function createRewardCloseButton(original) {
    const button = original.cloneNode(true);
    button.setAttribute(REWARD_CLOSE_BUTTON_ATTR, '1');
    button.textContent = REWARD_CLOSE_BUTTON_TEXT;

    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      // 直接复用页面现有 div.close-box 的关闭逻辑
      const rollCall = button.closest('div.RollCall.sideStyle') || document.querySelector('div.RollCall.sideStyle');
      const closeBox = rollCall ? rollCall.querySelector('.close-box') : null;
      if (closeBox) closeBox.click();
    });
    return button;
  }

  function ensureRewardCloseButton() {
    const original = findRewardRollCallRewardButton();
    if (!original) {
      if (rewardCloseButton && !rewardCloseButton.isConnected) rewardCloseButton = null;
      return;
    }
    if (
      rewardCloseButton &&
      rewardCloseButton.isConnected &&
      original.parentElement &&
      rewardCloseButton.parentElement === original.parentElement &&
      original.nextElementSibling === rewardCloseButton
    ) {
      return;
    }
    removeRewardCloseButton();
    const button = createRewardCloseButton(original);
    original.parentElement.insertBefore(button, original.nextSibling);
    rewardCloseButton = button;
  }

  function disconnectRewardObserver() {
    if (rewardButtonObserver) {
      rewardButtonObserver.disconnect();
      rewardButtonObserver = null;
    }
  }

  function ensureRewardObserver() {
    if (rewardButtonObserver || !document.body) return;
    rewardButtonObserver = new MutationObserver(() => {
      ensureRewardCloseButton();
    });
    rewardButtonObserver.observe(document.body, { childList: true, subtree: true });
  }

  // 启用：先隐藏工具栏原奖励按钮与点名窗口奖励按钮，再在点名窗口原奖励按钮位置插入「关闭」按钮；禁用时全部恢复
  function syncRewardButton() {
    const style = document.getElementById(REWARD_STYLE_ID);

    if (readRewardSetting()) {
      if (style) style.remove();
      disconnectRewardObserver();
      removeRewardCloseButton();
      return;
    }

    if (!style) {
      const node = document.createElement('style');
      node.id = REWARD_STYLE_ID;
      node.textContent = [
        REWARD_BUTTON_SELECTOR + ' { display: none !important; }',
        REWARD_ROLLCALL_REWARD_SELECTOR + ':not([' + REWARD_CLOSE_BUTTON_ATTR + ']) { display: none !important; }'
      ].join('\n');
      (document.head || document.documentElement).appendChild(node);
    }

    if (!isTeachResourcePage()) {
      disconnectRewardObserver();
      removeRewardCloseButton();
      return;
    }

    ensureRewardCloseButton();
    ensureRewardObserver();
  }

  /* ---------------- 作业讲评提示 ---------------- */

  function readHideHomeworkBadge() {
    return readValue(HOMEWORK_BADGE_SETTING_KEY, DEFAULT_HIDE_HOMEWORK_BADGE);
  }

  // 仅在授课页面生效：隐藏时注入 ::after 的 display:none 规则，显示时移除规则恢复默认状态
  function syncHomeworkBadge() {
    try {
      const style = document.getElementById(HOMEWORK_BADGE_STYLE_ID);
      const shouldHide = readHideHomeworkBadge() && isTeachResourcePage();

      if (!shouldHide) {
        if (style) style.remove();
        return;
      }
      if (style) return;

      const node = document.createElement('style');
      node.id = HOMEWORK_BADGE_STYLE_ID;
      node.textContent = HOMEWORK_BADGE_SELECTOR + '{display:none !important;}';
      (document.head || document.documentElement).appendChild(node);
    } catch (error) {
      /* 忽略：样式注入失败不影响脚本其余功能 */
    }
  }

  /* ---------------- 无教室授课页隐藏「答题」按钮（无配置项，始终启用） ---------------- */

  // 仅作用于授课页面：URL 查询参数中 roomId 严格等于 no_classroom 时，
  // 用 display:none 隐藏「答题」按钮 button.btn.question，并同步收缩工具栏宽度；不满足条件或离开授课页时恢复默认
  const ANSWER_HIDE_STYLE_ID = 'answer-button-no-classroom-hide';
  const ANSWER_BUTTON_SELECTOR = 'button.btn.question';
  const ANSWER_WRAP_SELECTOR = 'div.interaction-bar .question-wrap';
  const ANSWER_BAR_SELECTOR = 'div.interaction-bar';
  const ANSWER_ROOM_ID_PARAM = 'roomId';
  const ANSWER_ROOM_ID_VALUE = 'no_classroom';
  const ANSWER_HIDE_ROUTE_POLL = 500;

  let answerHideLastHref = '';
  let answerHideRouteTimer = null;
  let answerBarWidthApplied = false;
  let answerBarElement = null;
  let answerBarPrevInlineWidth = '';
  let answerBarObserver = null;
  let answerBarObservedRoot = null;
  let answerBarWaitObserver = null;
  let answerBarApplying = false;

  // 同时解析 location.search 与 hash 内的查询串（授课页参数放在 #/preview?... 中）
  function hasNoClassroomRoomId() {
    const hash = location.hash || '';
    const queryIndex = hash.indexOf('?');
    const queries = [location.search || ''];
    if (queryIndex >= 0) queries.push(hash.slice(queryIndex));

    for (let i = 0; i < queries.length; i += 1) {
      if (!queries[i]) continue;
      try {
        const value = new URLSearchParams(queries[i]).get(ANSWER_ROOM_ID_PARAM);
        if (value === ANSWER_ROOM_ID_VALUE) return true;
      } catch (error) {
        /* 忽略解析异常 */
      }
    }
    return false;
  }

  function disconnectAnswerBarWaitObserver() {
    if (!answerBarWaitObserver) return;
    answerBarWaitObserver.disconnect();
    answerBarWaitObserver = null;
  }

  // 恢复工具栏默认宽度与观察器（不满足条件或离开授课页时调用）
  function restoreAnswerBarLayout() {
    try {
      disconnectAnswerBarWaitObserver();
      if (answerBarObserver) {
        answerBarObserver.disconnect();
        answerBarObserver = null;
        answerBarObservedRoot = null;
      }
      if (answerBarWidthApplied && answerBarElement && answerBarElement.isConnected) {
        if (answerBarPrevInlineWidth) answerBarElement.style.width = answerBarPrevInlineWidth;
        else answerBarElement.style.removeProperty('width');
      }
    } catch (error) {
      /* 忽略 */
    }
    answerBarWidthApplied = false;
    answerBarElement = null;
    answerBarPrevInlineWidth = '';
  }

  // 按工具栏内当前可见控件实际占用宽度（含内外边距）动态计算 interaction-bar 宽度并立即写入，
  // 使用相对缩放比换算，兼容页面整体 transform 缩放与不同视口尺寸
  function applyAnswerBarLayout() {
    try {
      const bar = document.querySelector(ANSWER_BAR_SELECTOR);
      if (!bar) {
        // 工具栏异步渲染：等待其出现后立即修正宽度
        if (!answerBarWaitObserver && document.documentElement) {
          answerBarWaitObserver = new MutationObserver(() => {
            if (document.querySelector(ANSWER_BAR_SELECTOR)) {
              disconnectAnswerBarWaitObserver();
              applyAnswerBarLayout();
            }
          });
          answerBarWaitObserver.observe(document.documentElement, { childList: true, subtree: true });
        }
        return;
      }
      disconnectAnswerBarWaitObserver();

      const observeTarget = bar.parentElement || bar;
      if (answerBarObservedRoot !== observeTarget || !answerBarObserver) {
        if (answerBarObserver) answerBarObserver.disconnect();
        answerBarObservedRoot = observeTarget;
        answerBarObserver = new MutationObserver(records => {
          if (answerBarApplying) return;
          // 忽略自身对 interaction-bar 宽度的内联样式修改，避免观察器自触发循环
          let relevant = false;
          for (let i = 0; i < records.length; i += 1) {
            const record = records[i];
            if (
              record.type === 'attributes' &&
              record.attributeName === 'style' &&
              record.target === answerBarElement
            ) {
              continue;
            }
            relevant = true;
            break;
          }
          if (relevant) applyAnswerBarLayout();
        });
        answerBarObserver.observe(observeTarget, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'style']
        });
      }

      if (answerBarElement !== bar) {
        // 工具栏节点被重建：先还原旧节点，再记录新节点的原始内联宽度
        if (answerBarWidthApplied && answerBarElement && answerBarElement.isConnected) {
          if (answerBarPrevInlineWidth) answerBarElement.style.width = answerBarPrevInlineWidth;
          else answerBarElement.style.removeProperty('width');
        }
        answerBarElement = bar;
        answerBarPrevInlineWidth = bar.style.width;
        answerBarWidthApplied = false;
      }

      answerBarApplying = true;
      let nextWidth = '';
      try {
        // 临时以 max-content 测量各保留控件的自然宽度，避免当前固定宽度触发 flex 收缩导致测量偏小
        bar.style.width = 'max-content';
        const rect = bar.getBoundingClientRect();
        const layoutWidth = bar.offsetWidth;
        if (rect.width && layoutWidth) {
          const scale = rect.width / layoutWidth;
          const barStyle = getComputedStyle(bar);
          let total =
            (parseFloat(barStyle.paddingLeft) || 0) +
            (parseFloat(barStyle.paddingRight) || 0) +
            (parseFloat(barStyle.borderLeftWidth) || 0) +
            (parseFloat(barStyle.borderRightWidth) || 0);
          const children = bar.children;
          for (let i = 0; i < children.length; i += 1) {
            const child = children[i];
            const childStyle = getComputedStyle(child);
            if (childStyle.display === 'none') continue;
            if (childStyle.position === 'absolute' || childStyle.position === 'fixed') continue;
            const childWidth = child.getBoundingClientRect().width / scale;
            total +=
              childWidth +
              (parseFloat(childStyle.marginLeft) || 0) +
              (parseFloat(childStyle.marginRight) || 0);
          }
          // 向上取整到两位小数，确保容器宽度不小于内容总宽，避免内容被 flex 挤压
          if (total > 0) nextWidth = Math.ceil(total * 100) / 100 + 'px';
        }
      } finally {
        if (nextWidth) {
          if (bar.style.width !== nextWidth) bar.style.width = nextWidth;
          answerBarWidthApplied = true;
        } else if (answerBarPrevInlineWidth) {
          bar.style.width = answerBarPrevInlineWidth;
        } else {
          bar.style.removeProperty('width');
        }
        answerBarApplying = false;
      }
    } catch (error) {
      /* 忽略：布局修正失败不影响答题按钮隐藏 */
    }
  }

  function handleAnswerBarViewportChange() {
    if (!document.getElementById(ANSWER_HIDE_STYLE_ID)) return;
    applyAnswerBarLayout();
  }

  function syncAnswerButtonHide() {
    try {
      const style = document.getElementById(ANSWER_HIDE_STYLE_ID);
      const shouldHide = isTeachResourcePage() && hasNoClassroomRoomId();

      if (!shouldHide) {
        if (style) style.remove();
        // 恢复默认显示时同步还原工具栏宽度，避免状态残留
        restoreAnswerBarLayout();
        return;
      }

      if (!style) {
        const rule = document.createElement('style');
        rule.id = ANSWER_HIDE_STYLE_ID;
        // 同时隐藏仅承载答题按钮的 question-wrap，避免空占位残留
        rule.textContent =
          ANSWER_BUTTON_SELECTOR + '{display:none !important;}\n' +
          ANSWER_WRAP_SELECTOR + '{display:none !important;}';
        (document.head || document.documentElement).appendChild(rule);
      }
      // 与隐藏操作同一执行流程：立即按剩余可见控件重算并设置 interaction-bar 宽度
      applyAnswerBarLayout();
    } catch (error) {
      /* 忽略：样式注入失败不影响脚本其余功能 */
    }
  }

  function initAnswerButtonHide() {
    try {
      answerHideLastHref = location.href;
      syncAnswerButtonHide();
      if (answerHideRouteTimer !== null) return;

      // 页面加载完成与路由变化事件
      window.addEventListener('load', syncAnswerButtonHide);
      window.addEventListener('hashchange', syncAnswerButtonHide);
      window.addEventListener('popstate', syncAnswerButtonHide);
      // 视口尺寸变化时重新计算工具栏宽度
      window.addEventListener('resize', handleAnswerBarViewportChange);
      window.addEventListener('orientationchange', handleAnswerBarViewportChange);
      // 兜底：覆盖 pushState / replaceState 等不触发上述事件的路由切换
      answerHideRouteTimer = setInterval(() => {
        if (location.href === answerHideLastHref) return;
        answerHideLastHref = location.href;
        syncAnswerButtonHide();
      }, ANSWER_HIDE_ROUTE_POLL);
    } catch (error) {
      /* 忽略 */
    }
  }

  /* ---------------- WPS 帮助按钮显示控制 ---------------- */

  function readWpsHelperSetting() {
    return readValue(WPS_HELPER_SETTING_KEY, DEFAULT_SHOW_WPS_HELPER);
  }

  // 通过样式规则控制隐藏，动态渲染后依然生效；恢复显示时直接移除规则
  function applyWpsHelperVisible(show) {
    try {
      const style = document.getElementById(WPS_HELPER_STYLE_ID);
      if (show) {
        if (style) style.remove();
        return;
      }
      if (style) return;
      const node = document.createElement('style');
      node.id = WPS_HELPER_STYLE_ID;
      node.textContent = WPS_HELPER_BUTTON_SELECTOR + '{display:none !important;}';
      (document.head || document.documentElement).appendChild(node);
    } catch (error) {
      /* 忽略：样式注入失败不影响脚本其余功能 */
    }
  }

  // WPS 播放器内（授课页面内嵌的 imm.aliyuncs.com iframe）：
  // 按持久化设置应用，并接受父页面 postMessage 的实时切换
  function initWpsHelperButton() {
    applyWpsHelperVisible(readWpsHelperSetting() === true);
    try {
      window.addEventListener('message', event => {
        try {
          const data = event && event.data;
          if (!data || typeof data !== 'object' || data.type !== WPS_HELPER_MESSAGE_TYPE) return;
          if (!isZuoyeHostUrl(event.origin)) return;
          applyWpsHelperVisible(data.show === true);
        } catch (error) {
          /* 忽略单条消息异常 */
        }
      });
    } catch (error) {
      /* 忽略：监听失败时仍保留持久化设置的效果 */
    }
  }

  // 主页面：把最新状态广播给内嵌的 WPS 播放器，实现切换即时生效
  function broadcastWpsHelperState(show) {
    try {
      const frames = document.getElementsByTagName('iframe');
      for (let i = 0; i < frames.length; i += 1) {
        const frameWindow = frames[i].contentWindow;
        if (frameWindow) frameWindow.postMessage({ type: WPS_HELPER_MESSAGE_TYPE, show }, '*');
      }
    } catch (error) {
      /* 忽略：广播失败时下次进入授课页面仍会按设置生效 */
    }
  }

  /* ---------------- PPT 放映模式隐藏「缩放」按钮 ---------------- */

  let pptScaleWatching = false;
  let pptScaleLastHref = '';

  // type 参数在 hash 内的查询串里（#/preview?id=…&type=pptx…），同时兼容普通查询串
  function readResourceType() {
    const queries = [location.search];
    const mark = location.hash.indexOf('?');
    if (mark !== -1) queries.push(location.hash.slice(mark + 1));

    for (const query of queries) {
      if (!query) continue;
      try {
        const type = new URLSearchParams(query.replace(/^[?#]/, '')).get('type');
        if (type) return type.trim().toLowerCase();
      } catch (error) {
        /* 解析失败时继续尝试下一个来源 */
      }
    }
    return '';
  }

  function isPptPreviewMode() {
    if (!isBrushPreviewPage()) return false;
    return PPT_RESOURCE_TYPES.indexOf(readResourceType()) !== -1;
  }

  // 非侵入式：仅注入 / 移除一条样式规则，不改动页面结构与事件
  function syncScaleButton() {
    const style = document.getElementById(SCALE_HIDE_STYLE_ID);

    if (!isPptPreviewMode()) {
      if (style) style.remove();
      return;
    }

    if (style) return;
    const node = document.createElement('style');
    node.id = SCALE_HIDE_STYLE_ID;
    // 只隐藏按钮自身内容（图标 / 文本），保留按钮自身的 ::before 分隔符；
    // 直接 display:none 会连同该分隔符一起消失，导致相邻按钮之间少一条分隔线。
    // 盒子宽度固定为分隔符宽度（2px），既不残留空白，也不依赖溢出绘制
    node.textContent =
      SCALE_BUTTON_SELECTOR +
      ' > *{display:none !important;}\n' +
      SCALE_BUTTON_SELECTOR +
      '{flex:0 0 2px !important;width:2px !important;min-width:2px !important;' +
      'padding:0 !important;background:transparent !important;' +
      'pointer-events:none !important;cursor:default !important;}';
    (document.head || document.documentElement).appendChild(node);
  }

  function initPptScaleHide() {
    pptScaleLastHref = location.href;
    syncScaleButton();
    if (pptScaleWatching) return;
    pptScaleWatching = true;

    // 路由切换：hash 变化、前进后退，以及 pushState 场景的轮询兜底
    window.addEventListener('hashchange', syncScaleButton);
    window.addEventListener('popstate', syncScaleButton);
    setInterval(() => {
      if (location.href === pptScaleLastHref) return;
      pptScaleLastHref = location.href;
      syncScaleButton();
    }, 500);
  }

  /* ---------------- 扩展资源显示范围 ---------------- */

  // 授课资源预览页支持两类渲染场景：
  // 1. iframe 方式（ppt / pptx / xls / xlsx 等 Office 资源）：复用 web-office-iframe 高度扩展逻辑；
  // 2. 文档放映方式（doc / docx / pdf 等，不使用 iframe，由页面 JS 动态加载文档内容）：独立实现同等的显示范围扩展；
  // 设置禁用或离开授课资源页时恢复元素原有内联样式；文档放映模式下不缩小 div.page-wrap 内按钮间距
  const RESOURCE_EXPAND_IFRAME_SELECTOR = '.web-office-iframe';
  const RESOURCE_EXPAND_DOCUMENT_SELECTOR = '.img-content';
  const RESOURCE_EXPAND_STOP_SELECTOR = 'main.preview-page';
  const RESOURCE_EXPAND_ROUTE_POLL = 500;
  const RESOURCE_EXPAND_FOOTER_STYLE_ID = 'resource-expand-footer-bg-style';
  const RESOURCE_EXPAND_IFRAME_TYPES = [
    'ppt',
    'pptx',
    'pptm',
    'pps',
    'ppsx',
    'pot',
    'potx',
    'xls',
    'xlsx',
    'xlsm',
    'xlsb',
    'xlt',
    'xltx',
    'xltm',
    'csv'
  ];
  const RESOURCE_EXPAND_DOCUMENT_TYPES = ['doc', 'docx', 'docm', 'dot', 'dotx', 'rtf', 'pdf'];
  // xlsx / xls 资源不执行 iframe 显示范围扩展
  const RESOURCE_EXPAND_DISABLED_IFRAME_TYPES = ['xlsx', 'xls'];
  const RESOURCE_EXPAND_MODE_IFRAME = 'iframe';
  const RESOURCE_EXPAND_MODE_DOCUMENT = 'document';

  const resourceExpandAppliedMap = new Map();
  let resourceExpandObserver = null;
  let resourceExpandObservedRoot = null;
  let resourceExpandWaitObserver = null;
  const resourceExpandDocumentAppliedMap = new Map();
  let resourceExpandDocumentObserver = null;
  let resourceExpandDocumentObservedRoot = null;
  let resourceExpandDocumentWaitObserver = null;
  let resourceExpandRouteTimer = null;
  let resourceExpandLastHref = '';
  let resourceExpandXlsxWaitObserver = null;
  const resourceExpandLoadedFrames = new WeakMap();
  const resourceExpandBoundFrames = new WeakSet();
  const RESOURCE_EXPAND_IFRAME_LOAD_MESSAGE_TYPE = 'mzy:resource-iframe-loaded';
  const RESOURCE_EXPAND_IFRAME_LOAD_PING_TYPE = 'mzy:resource-iframe-load-ping';

  function readResourceExpandSetting() {
    return Boolean(readValue(RESOURCE_EXPAND_SETTING_KEY, DEFAULT_RESOURCE_EXPAND));
  }

  // 当前浏览器视口高度换算到 iframe 所在布局坐标系（页面可能通过 body transform 整体缩放）
  function getResourceExpandTargetHeight() {
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    if (!(viewportHeight > 0)) return 0;
    let scale = 1;
    try {
      const transform = getComputedStyle(document.body).transform;
      if (transform && transform !== 'none') {
        const matrix2d = transform.match(/^matrix\(([^)]+)\)$/);
        const matrix3d = transform.match(/^matrix3d\(([^)]+)\)$/);
        if (matrix2d) {
          const parts = matrix2d[1].split(',').map(v => parseFloat(v));
          if (parts.length >= 4 && parts[3] > 0) scale = parts[3];
        } else if (matrix3d) {
          const parts = matrix3d[1].split(',').map(v => parseFloat(v));
          if (parts.length >= 6 && parts[5] > 0) scale = parts[5];
        }
      }
    } catch (error) {
      scale = 1;
    }
    if (!(scale > 0)) scale = 1;
    return Math.round((viewportHeight / scale) * 100) / 100;
  }

  // 优先取当前可见的 web-office-iframe，避免页面重建时命中被移入隐藏容器的旧节点
  function findResourceExpandIframe() {
    const frames = document.querySelectorAll(RESOURCE_EXPAND_IFRAME_SELECTOR);
    if (!frames.length) return null;
    let fallback = null;
    for (let i = 0; i < frames.length; i += 1) {
      const el = frames[i];
      if (!el.isConnected) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return el;
      if (!fallback) fallback = el;
    }
    return fallback;
  }

  // 优先取当前可见的文档内容根节点（文档放映模式下由页面 JS 动态加载的文档页面容器）
  function findResourceExpandDocumentRoot() {
    const roots = document.querySelectorAll(RESOURCE_EXPAND_DOCUMENT_SELECTOR);
    if (!roots.length) return null;
    let fallback = null;
    for (let i = 0; i < roots.length; i += 1) {
      const el = roots[i];
      if (!el.isConnected) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return el;
      if (!fallback) fallback = el;
    }
    return fallback;
  }

  function isResourceExpandElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  // 判定当前资源渲染场景：结合 URL 资源类型与实际 DOM（iframe / 文档内容容器），
  // 兼容路由切换时旧场景节点尚未移除、仅被隐藏的情况
  function getResourceExpandMode() {
    if (!isBrushPreviewPage()) return '';
    const type = readResourceType();
    const typeMode =
      RESOURCE_EXPAND_IFRAME_TYPES.indexOf(type) !== -1
        ? RESOURCE_EXPAND_MODE_IFRAME
        : RESOURCE_EXPAND_DOCUMENT_TYPES.indexOf(type) !== -1
          ? RESOURCE_EXPAND_MODE_DOCUMENT
          : '';
    const iframe = findResourceExpandIframe();
    const docRoot = findResourceExpandDocumentRoot();
    const iframeVisible = isResourceExpandElementVisible(iframe);
    const docVisible = isResourceExpandElementVisible(docRoot);
    if (typeMode === RESOURCE_EXPAND_MODE_IFRAME) {
      if (iframeVisible || iframe || !docVisible) return RESOURCE_EXPAND_MODE_IFRAME;
      return RESOURCE_EXPAND_MODE_DOCUMENT;
    }
    if (typeMode === RESOURCE_EXPAND_MODE_DOCUMENT) {
      if (docVisible || docRoot || !iframeVisible) return RESOURCE_EXPAND_MODE_DOCUMENT;
      return RESOURCE_EXPAND_MODE_IFRAME;
    }
    if (iframeVisible) return RESOURCE_EXPAND_MODE_IFRAME;
    if (docVisible) return RESOURCE_EXPAND_MODE_DOCUMENT;
    if (iframe) return RESOURCE_EXPAND_MODE_IFRAME;
    if (docRoot) return RESOURCE_EXPAND_MODE_DOCUMENT;
    return '';
  }

  // xlsx / xls 授课预览：禁止执行 iframe 显示范围扩展，仅保留底部工具栏样式与透明度处理
  function isResourceExpandIframeDisabledType() {
    return isBrushPreviewPage() && RESOURCE_EXPAND_DISABLED_IFRAME_TYPES.indexOf(readResourceType()) !== -1;
  }

  // 收集 web-office-iframe 及其到 main.preview-page 之前的裁剪容器链路
  function collectResourceExpandChain() {
    const iframe = findResourceExpandIframe();
    if (!iframe) return [];
    const chain = [];
    let cur = iframe;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      chain.push(cur);
      const parent = cur.parentElement;
      if (!parent) break;
      if (parent.matches && parent.matches(RESOURCE_EXPAND_STOP_SELECTOR)) break;
      cur = parent;
    }
    return chain;
  }

  // 收集文档内容根节点及其到 main.preview-page 之前的布局容器链路
  function collectResourceExpandDocumentChain() {
    const root = findResourceExpandDocumentRoot();
    if (!root) return [];
    const chain = [];
    let cur = root;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      chain.push(cur);
      const parent = cur.parentElement;
      if (!parent) break;
      if (parent.matches && parent.matches(RESOURCE_EXPAND_STOP_SELECTOR)) break;
      cur = parent;
    }
    return chain;
  }

  // 生成扩展显示范围时的工具栏样式：仅 iframe 场景注入控制栏收窄规则，文档放映模式保持原始按钮间距
  function buildResourceExpandFooterStyle(mode) {
    const rules = ['footer.preview-footer { background-color: #f0f0f0 !important; }'];
    if (mode === RESOURCE_EXPAND_MODE_IFRAME) {
      rules.push(
        // 缩小翻页控制条内按钮间距与整体宽度，避免控制条过长遮挡资源演示区域
        'div.page-wrap { width: auto !important; padding: 0 48px 0 4px !important; transition: width 0.2s ease, padding 0.2s ease !important; }',
        'div.page-wrap > button.btn:not(.catalog), div.page-wrap > .page-text { margin-left: 2px !important; margin-right: 2px !important; transition: margin 0.2s ease !important; }',
        // 控制栏收窄后隐藏两端分隔符，避免伪元素与相邻按钮重叠
        'div.page-wrap > button.btn.btn-clipboard::after, div.page-wrap > button.btn.catalog::before { content: none !important; display: none !important; }'
      );
    }
    rules.push(
      // 底部工具栏容器背景半透明：外层 section.toolbar 让出背景，仅对容器 background-color 设置透明度，不使用 opacity 影响文字与图标
      'footer.preview-footer > section.toolbar { background-color: transparent !important; transition: background-color 0.2s ease !important; }',
      'footer.preview-footer > div.exit, footer.preview-footer div.group, footer.preview-footer > div.interaction-bar { background-color: rgba(63, 63, 64, 0.6) !important; transition: background-color 0.2s ease !important; }',
      // 容器内存在 checked 选中按钮时，背景不透明度提高（更不透明）；
      // div.exit 与 div.interaction-bar 同时跟随 div.group 的选中状态，保证三个工具栏容器透明度一致
      'footer.preview-footer div.group:has(.checked), footer.preview-footer > div.exit:has(.checked), footer.preview-footer > div.interaction-bar:has(.checked), footer.preview-footer:has(div.group .checked) > div.exit, footer.preview-footer:has(div.group .checked) > div.interaction-bar { background-color: rgba(63, 63, 64, 0.85) !important; }',
      // 修复 button.btn.exit 命中 .preview-footer .exit 规则而被赋不透明背景的问题，所有状态下仅保留半透明背景
      'footer.preview-footer button.btn.exit { background-color: transparent !important; transition: background-color 0.2s ease !important; }',
      'footer.preview-footer button.btn.exit:active:not(.disable), footer.preview-footer button.btn.exit.checked { background-color: rgba(23, 23, 23, 0.85) !important; }'
    );
    return rules.join('\n');
  }

  // 隐藏底部工具栏整条背景，避免工具栏背景遮挡已扩展至全视口的资源内容
  function syncResourceExpandFooterBackground(shouldHide, mode) {
    try {
      const existing = document.getElementById(RESOURCE_EXPAND_FOOTER_STYLE_ID);
      if (!shouldHide) {
        if (existing) existing.remove();
        return;
      }
      const appliedMode = mode === RESOURCE_EXPAND_MODE_DOCUMENT ? RESOURCE_EXPAND_MODE_DOCUMENT : RESOURCE_EXPAND_MODE_IFRAME;
      if (existing && existing.getAttribute('data-mode') === appliedMode) return;
      if (existing) existing.remove();
      const style = document.createElement('style');
      style.id = RESOURCE_EXPAND_FOOTER_STYLE_ID;
      style.setAttribute('data-mode', appliedMode);
      style.textContent = buildResourceExpandFooterStyle(appliedMode);
      (document.head || document.documentElement).appendChild(style);
    } catch (error) {
      /* 忽略 */
    }
  }

  function restoreResourceExpandElement(el, entry) {
    try {
      if (!el || !entry || !el.isConnected) return;
      if (entry.height) el.style.setProperty('height', entry.height, entry.heightPriority || '');
      else el.style.removeProperty('height');
      if (entry.overflow) el.style.setProperty('overflow', entry.overflow, entry.overflowPriority || '');
      else el.style.removeProperty('overflow');
    } catch (error) {
      /* 忽略 */
    }
  }

  // 还原 iframe 场景的布局扩展
  function restoreResourceExpandIframeLayout() {
    try {
      if (resourceExpandWaitObserver) {
        resourceExpandWaitObserver.disconnect();
        resourceExpandWaitObserver = null;
      }
      if (resourceExpandObserver) {
        resourceExpandObserver.disconnect();
        resourceExpandObserver = null;
        resourceExpandObservedRoot = null;
      }
      resourceExpandAppliedMap.forEach((entry, el) => restoreResourceExpandElement(el, entry));
      resourceExpandAppliedMap.clear();
    } catch (error) {
      /* 忽略 */
    }
  }

  // 还原文档放映场景的布局扩展
  function restoreResourceExpandDocumentLayout() {
    try {
      if (resourceExpandDocumentWaitObserver) {
        resourceExpandDocumentWaitObserver.disconnect();
        resourceExpandDocumentWaitObserver = null;
      }
      if (resourceExpandDocumentObserver) {
        resourceExpandDocumentObserver.disconnect();
        resourceExpandDocumentObserver = null;
        resourceExpandDocumentObservedRoot = null;
      }
      resourceExpandDocumentAppliedMap.forEach((entry, el) => restoreResourceExpandElement(el, entry));
      resourceExpandDocumentAppliedMap.clear();
    } catch (error) {
      /* 忽略 */
    }
  }

  function disconnectResourceExpandXlsxWaitObserver() {
    if (resourceExpandXlsxWaitObserver) {
      resourceExpandXlsxWaitObserver.disconnect();
      resourceExpandXlsxWaitObserver = null;
    }
  }

  function markResourceExpandIframeLoaded(frame) {
    if (!frame || !frame.isConnected) return;
    resourceExpandLoadedFrames.set(frame, frame.src);
    if (frame !== findResourceExpandIframe()) return;
    if (!readResourceExpandSetting() || !isResourceExpandIframeDisabledType()) return;
    syncResourceExpandFooterBackground(true, RESOURCE_EXPAND_MODE_DOCUMENT);
    disconnectResourceExpandXlsxWaitObserver();
  }

  function bindResourceExpandIframeLoad(frame) {
    if (!frame || resourceExpandBoundFrames.has(frame)) return;
    resourceExpandBoundFrames.add(frame);
    frame.addEventListener('load', () => markResourceExpandIframeLoaded(frame));
  }

  function handleResourceExpandIframeLoadEvent(event) {
    const target = event && event.target;
    if (!target || target.tagName !== 'IFRAME') return;
    if (!target.matches || !target.matches(RESOURCE_EXPAND_IFRAME_SELECTOR)) return;
    markResourceExpandIframeLoaded(target);
  }

  function handleResourceExpandIframeLoadedMessage(event) {
    try {
      const data = event && event.data;
      if (!data || typeof data !== 'object' || data.type !== RESOURCE_EXPAND_IFRAME_LOAD_MESSAGE_TYPE) return;
      if (!isZuoyeHostUrl(event.origin)) return;
      const frame = findResourceExpandIframe();
      if (!frame || event.source !== frame.contentWindow) return;
      markResourceExpandIframeLoaded(frame);
    } catch (error) {
      /* 忽略 */
    }
  }

  function pingResourceExpandIframe(frame) {
    try {
      if (frame && frame.contentWindow) {
        frame.contentWindow.postMessage({ type: RESOURCE_EXPAND_IFRAME_LOAD_PING_TYPE }, '*');
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function ensureResourceExpandXlsxWaitObserver() {
    if (resourceExpandXlsxWaitObserver || !document.documentElement) return;
    resourceExpandXlsxWaitObserver = new MutationObserver(() => {
      if (!readResourceExpandSetting() || !isResourceExpandIframeDisabledType()) {
        disconnectResourceExpandXlsxWaitObserver();
        return;
      }
      const frame = findResourceExpandIframe();
      if (!frame) return;
      bindResourceExpandIframeLoad(frame);
      if (resourceExpandLoadedFrames.get(frame) === frame.src) {
        markResourceExpandIframeLoaded(frame);
      } else {
        pingResourceExpandIframe(frame);
      }
    });
    resourceExpandXlsxWaitObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function restoreResourceExpandLayout() {
    disconnectResourceExpandXlsxWaitObserver();
    restoreResourceExpandIframeLayout();
    restoreResourceExpandDocumentLayout();
    syncResourceExpandFooterBackground(false);
  }

  function applyResourceExpandLayout() {
    if (isResourceExpandIframeDisabledType()) return;
    try {
      const iframe = findResourceExpandIframe();
      if (!iframe) {
        // 路由切换后可能已进入文档放映模式，交由统一入口重新判定场景
        if (findResourceExpandDocumentRoot()) {
          syncResourceExpand();
          return;
        }
        // iframe 异步渲染：等待 iframe 或文档内容容器出现后重新判定并应用
        if (!resourceExpandWaitObserver && document.documentElement) {
          resourceExpandWaitObserver = new MutationObserver(() => {
            if (findResourceExpandIframe() || findResourceExpandDocumentRoot()) {
              if (resourceExpandWaitObserver) {
                resourceExpandWaitObserver.disconnect();
                resourceExpandWaitObserver = null;
              }
              syncResourceExpand();
            }
          });
          resourceExpandWaitObserver.observe(document.documentElement, { childList: true, subtree: true });
        }
        return;
      }
      if (resourceExpandWaitObserver) {
        resourceExpandWaitObserver.disconnect();
        resourceExpandWaitObserver = null;
      }

      const targetHeight = getResourceExpandTargetHeight();
      if (!(targetHeight > 0)) return;
      const chain = collectResourceExpandChain();
      if (!chain.length) return;

      // 页面结构重建时还原已脱离链路的旧节点
      const currentSet = new Set(chain);
      Array.from(resourceExpandAppliedMap.keys()).forEach(el => {
        if (!currentSet.has(el)) {
          restoreResourceExpandElement(el, resourceExpandAppliedMap.get(el));
          resourceExpandAppliedMap.delete(el);
        }
      });

      const heightValue = targetHeight + 'px';
      const topElement = chain[chain.length - 1];

      chain.forEach(el => {
        if (!resourceExpandAppliedMap.has(el)) {
          resourceExpandAppliedMap.set(el, {
            height: el.style.getPropertyValue('height'),
            heightPriority: el.style.getPropertyPriority('height'),
            overflow: el.style.getPropertyValue('overflow'),
            overflowPriority: el.style.getPropertyPriority('overflow')
          });
        }
        if (
          el.style.getPropertyValue('height') !== heightValue ||
          el.style.getPropertyPriority('height') !== 'important'
        ) {
          el.style.setProperty('height', heightValue, 'important');
        }
      });

      if (topElement) {
        if (
          topElement.style.getPropertyValue('overflow') !== 'hidden' ||
          topElement.style.getPropertyPriority('overflow') !== 'important'
        ) {
          topElement.style.setProperty('overflow', 'hidden', 'important');
        }
      }

      // 监听页面自身对 iframe / 容器样式的改写并重新应用；忽略自身写入导致的重复触发
      const observeRoot = document.querySelector(RESOURCE_EXPAND_STOP_SELECTOR) || document.body;
      if (observeRoot && (resourceExpandObservedRoot !== observeRoot || !resourceExpandObserver)) {
        if (resourceExpandObserver) resourceExpandObserver.disconnect();
        resourceExpandObservedRoot = observeRoot;
        resourceExpandObserver = new MutationObserver(records => {
          let relevant = false;
          for (let i = 0; i < records.length && !relevant; i += 1) {
            const record = records[i];
            if (record.type === 'attributes') {
              if (resourceExpandAppliedMap.has(record.target)) relevant = true;
              continue;
            }
            const lists = [];
            if (record.addedNodes && record.addedNodes.length) lists.push(record.addedNodes);
            if (record.removedNodes && record.removedNodes.length) lists.push(record.removedNodes);
            for (let j = 0; j < lists.length && !relevant; j += 1) {
              const nodes = lists[j];
              for (let k = 0; k < nodes.length; k += 1) {
                const node = nodes[k];
                if (!node || node.nodeType !== 1) continue;
                if (node.matches && node.matches(RESOURCE_EXPAND_IFRAME_SELECTOR)) {
                  relevant = true;
                  break;
                }
                if (node.querySelector && node.querySelector(RESOURCE_EXPAND_IFRAME_SELECTOR)) {
                  relevant = true;
                  break;
                }
              }
            }
          }
          if (relevant) syncResourceExpand();
        });
        resourceExpandObserver.observe(observeRoot, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class']
        });
      }
    } catch (error) {
      /* 忽略：布局扩展失败不影响页面正常使用 */
    }
  }

  // 文档放映模式：不使用 iframe，页面通过 JS 动态加载文档内容（如逐页图片），
  // 将文档内容根节点及其布局容器高度扩展为整个视口高度，保留外层滚动容器的 overflow 以维持翻页滚动
  function applyResourceExpandDocumentLayout() {
    try {
      const root = findResourceExpandDocumentRoot();
      if (!root) {
        // 路由切换后可能已进入 iframe 场景，交由统一入口重新判定场景
        if (findResourceExpandIframe()) {
          syncResourceExpand();
          return;
        }
        // 文档内容异步加载：等待文档内容根节点或 iframe 出现后重新判定并应用
        if (!resourceExpandDocumentWaitObserver && document.documentElement) {
          resourceExpandDocumentWaitObserver = new MutationObserver(() => {
            if (findResourceExpandDocumentRoot() || findResourceExpandIframe()) {
              if (resourceExpandDocumentWaitObserver) {
                resourceExpandDocumentWaitObserver.disconnect();
                resourceExpandDocumentWaitObserver = null;
              }
              syncResourceExpand();
            }
          });
          resourceExpandDocumentWaitObserver.observe(document.documentElement, { childList: true, subtree: true });
        }
        return;
      }
      if (resourceExpandDocumentWaitObserver) {
        resourceExpandDocumentWaitObserver.disconnect();
        resourceExpandDocumentWaitObserver = null;
      }

      const targetHeight = getResourceExpandTargetHeight();
      if (!(targetHeight > 0)) return;
      const chain = collectResourceExpandDocumentChain();
      if (!chain.length) return;

      // 页面结构重建时还原已脱离链路的旧节点
      const currentSet = new Set(chain);
      Array.from(resourceExpandDocumentAppliedMap.keys()).forEach(el => {
        if (!currentSet.has(el)) {
          restoreResourceExpandElement(el, resourceExpandDocumentAppliedMap.get(el));
          resourceExpandDocumentAppliedMap.delete(el);
        }
      });

      const heightValue = targetHeight + 'px';
      chain.forEach(el => {
        if (!resourceExpandDocumentAppliedMap.has(el)) {
          resourceExpandDocumentAppliedMap.set(el, {
            height: el.style.getPropertyValue('height'),
            heightPriority: el.style.getPropertyPriority('height'),
            overflow: el.style.getPropertyValue('overflow'),
            overflowPriority: el.style.getPropertyPriority('overflow')
          });
        }
        if (
          el.style.getPropertyValue('height') !== heightValue ||
          el.style.getPropertyPriority('height') !== 'important'
        ) {
          el.style.setProperty('height', heightValue, 'important');
        }
      });

      // 监听页面自身对文档容器样式的改写并重新应用；忽略自身写入导致的重复触发
      const observeRoot = document.querySelector(RESOURCE_EXPAND_STOP_SELECTOR) || document.body;
      if (observeRoot && (resourceExpandDocumentObservedRoot !== observeRoot || !resourceExpandDocumentObserver)) {
        if (resourceExpandDocumentObserver) resourceExpandDocumentObserver.disconnect();
        resourceExpandDocumentObservedRoot = observeRoot;
        resourceExpandDocumentObserver = new MutationObserver(records => {
          let relevant = false;
          for (let i = 0; i < records.length && !relevant; i += 1) {
            const record = records[i];
            if (record.type === 'attributes') {
              if (resourceExpandDocumentAppliedMap.has(record.target)) relevant = true;
              continue;
            }
            const lists = [];
            if (record.addedNodes && record.addedNodes.length) lists.push(record.addedNodes);
            if (record.removedNodes && record.removedNodes.length) lists.push(record.removedNodes);
            for (let j = 0; j < lists.length && !relevant; j += 1) {
              const nodes = lists[j];
              for (let k = 0; k < nodes.length; k += 1) {
                const node = nodes[k];
                if (!node || node.nodeType !== 1) continue;
                if (node.matches && node.matches(RESOURCE_EXPAND_DOCUMENT_SELECTOR)) {
                  relevant = true;
                  break;
                }
                if (node.querySelector && node.querySelector(RESOURCE_EXPAND_DOCUMENT_SELECTOR)) {
                  relevant = true;
                  break;
                }
              }
            }
          }
          if (relevant) syncResourceExpand();
        });
        resourceExpandDocumentObserver.observe(observeRoot, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class']
        });
      }
    } catch (error) {
      /* 忽略：布局扩展失败不影响页面正常使用 */
    }
  }

  function syncResourceExpand() {
    try {
      const settingOn = readResourceExpandSetting();
      if (!settingOn) {
        restoreResourceExpandLayout();
        return;
      }
      disconnectResourceExpandXlsxWaitObserver();
      if (isResourceExpandIframeDisabledType()) {
        // xlsx / xls：禁止执行 iframe 显示范围扩展；等待 iframe 完全加载完成后再应用 #f0f0f0 背景与透明度样式，
        // 加载期间保持工具栏默认背景色，禁止提前修改
        restoreResourceExpandIframeLayout();
        restoreResourceExpandDocumentLayout();
        const frame = findResourceExpandIframe();
        if (frame) {
          bindResourceExpandIframeLoad(frame);
          if (resourceExpandLoadedFrames.get(frame) === frame.src) {
            syncResourceExpandFooterBackground(true, RESOURCE_EXPAND_MODE_DOCUMENT);
          } else {
            syncResourceExpandFooterBackground(false);
            ensureResourceExpandXlsxWaitObserver();
            pingResourceExpandIframe(frame);
          }
        } else {
          syncResourceExpandFooterBackground(false);
          ensureResourceExpandXlsxWaitObserver();
        }
        return;
      }
      const mode = getResourceExpandMode();
      if (!mode) {
        restoreResourceExpandLayout();
        return;
      }
      if (mode === RESOURCE_EXPAND_MODE_IFRAME) {
        restoreResourceExpandDocumentLayout();
        // 与高度扩展同步隐藏底部工具栏背景，避免工具栏背景盖过资源内容
        syncResourceExpandFooterBackground(true, RESOURCE_EXPAND_MODE_IFRAME);
        applyResourceExpandLayout();
        return;
      }
      restoreResourceExpandIframeLayout();
      // 文档放映模式只调整工具栏样式，不注入控制栏收窄规则，保持按钮间距原始布局
      syncResourceExpandFooterBackground(true, RESOURCE_EXPAND_MODE_DOCUMENT);
      applyResourceExpandDocumentLayout();
    } catch (error) {
      /* 忽略 */
    }
  }

  function handleResourceExpandViewportChange() {
    if (!readResourceExpandSetting() || isResourceExpandIframeDisabledType()) return;
    const mode = getResourceExpandMode();
    if (mode === RESOURCE_EXPAND_MODE_IFRAME) applyResourceExpandLayout();
    else if (mode === RESOURCE_EXPAND_MODE_DOCUMENT) applyResourceExpandDocumentLayout();
  }

  function initResourceExpandRoute() {
    try {
      resourceExpandLastHref = location.href;
      syncResourceExpand();
      if (resourceExpandRouteTimer !== null) return;
      window.addEventListener('hashchange', syncResourceExpand);
      window.addEventListener('popstate', syncResourceExpand);
      window.addEventListener('resize', handleResourceExpandViewportChange);
      window.addEventListener('orientationchange', handleResourceExpandViewportChange);
      // 捕获 iframe onload（load 不冒泡，需使用捕获阶段），仅在加载完成后应用 xlsx / xls 底部栏背景
      window.addEventListener('load', handleResourceExpandIframeLoadEvent, true);
      window.addEventListener('message', handleResourceExpandIframeLoadedMessage);
      // 兜底：覆盖 pushState / replaceState 等不触发上述事件的路由切换
      resourceExpandRouteTimer = setInterval(() => {
        if (location.href === resourceExpandLastHref) return;
        resourceExpandLastHref = location.href;
        syncResourceExpand();
      }, RESOURCE_EXPAND_ROUTE_POLL);
    } catch (error) {
      /* 忽略 */
    }
  }

  // WPS 播放器 iframe：在自身 onload 完成（或收到父页面探测且文档已 complete）时通知父页面
  function initResourceExpandIframeLoadBridge() {
    try {
      const notify = () => {
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: RESOURCE_EXPAND_IFRAME_LOAD_MESSAGE_TYPE }, '*');
          }
        } catch (error) {
          /* 忽略 */
        }
      };
      if (document.readyState === 'complete') notify();
      else window.addEventListener('load', notify);
      window.addEventListener('message', event => {
        try {
          const data = event && event.data;
          if (!data || typeof data !== 'object' || data.type !== RESOURCE_EXPAND_IFRAME_LOAD_PING_TYPE) return;
          if (!isZuoyeHostUrl(event.origin)) return;
          if (document.readyState === 'complete') notify();
        } catch (error) {
          /* 忽略 */
        }
      });
    } catch (error) {
      /* 忽略 */
    }
  }

  /* ---------------- 授课页面 xlsx / xls 禁止 Windows 触摸键盘弹出（无配置项，始终启用） ---------------- */

  // 仅在授课资源预览页且资源类型为 xlsx / xls 时生效：
  // 1. CSS 禁止文本选择与触摸长按菜单，阻断系统因选择行为唤起触摸键盘的路径；
  // 2. selectstart 兜底拦截非交互元素的文本选择；
  // 3. 选中文本或可编辑元素聚焦后，尝试调用 VirtualKeyboard.hide() 收起已弹出的触摸键盘；
  // 4. 通过 postMessage 将启用状态同步给内嵌 WPS 播放器 iframe，离开匹配页面或切换资源类型时自动撤销
  const SPREADSHEET_TOUCH_KEYBOARD_TYPES = ['xlsx', 'xls'];
  const SPREADSHEET_TOUCH_KEYBOARD_STYLE_ID = 'spreadsheet-touch-keyboard-disable';
  const SPREADSHEET_TOUCH_KEYBOARD_MESSAGE_TYPE = 'mzy:disable-touch-keyboard';
  const SPREADSHEET_TOUCH_KEYBOARD_ROUTE_POLL = 500;

  let spreadsheetTouchKeyboardActive = false;
  let spreadsheetTouchKeyboardLastHref = '';
  let spreadsheetTouchKeyboardRouteTimer = null;
  let spreadsheetTouchKeyboardIframeObserver = null;
  const spreadsheetTouchKeyboardBoundFrames = new WeakSet();

  function isSpreadsheetPreviewPage() {
    return isBrushPreviewPage() && SPREADSHEET_TOUCH_KEYBOARD_TYPES.indexOf(readResourceType()) !== -1;
  }

  function hideSpreadsheetVirtualKeyboard() {
    try {
      if (navigator.virtualKeyboard && typeof navigator.virtualKeyboard.hide === 'function') {
        navigator.virtualKeyboard.hide();
      }
    } catch (error) {
      /* 忽略：不支持 VirtualKeyboard API 时静默降级 */
    }
  }

  function isSpreadsheetInteractiveTarget(target) {
    return (
      target instanceof Element &&
      !!target.closest('input, textarea, [contenteditable="true"], button, a, select')
    );
  }

  function handleSpreadsheetSelectionChange() {
    if (!spreadsheetTouchKeyboardActive) return;
    try {
      const selection = window.getSelection();
      if (selection && selection.toString().length > 0) hideSpreadsheetVirtualKeyboard();
    } catch (error) {
      /* 忽略 */
    }
  }

  function handleSpreadsheetFocusIn(event) {
    if (!spreadsheetTouchKeyboardActive) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('input, textarea, [contenteditable="true"]')) return;
    setTimeout(hideSpreadsheetVirtualKeyboard, 50);
  }

  function handleSpreadsheetSelectStart(event) {
    if (!spreadsheetTouchKeyboardActive) return;
    if (isSpreadsheetInteractiveTarget(event.target)) return;
    event.preventDefault();
  }

  function ensureSpreadsheetTouchKeyboardStyle() {
    try {
      if (document.getElementById(SPREADSHEET_TOUCH_KEYBOARD_STYLE_ID)) return;
      const style = document.createElement('style');
      style.id = SPREADSHEET_TOUCH_KEYBOARD_STYLE_ID;
      style.textContent = [
        'html, body, * { -webkit-user-select: none !important; -moz-user-select: none !important; -ms-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; -webkit-tap-highlight-color: transparent !important; }',
        'input, textarea, [contenteditable="true"] { -webkit-user-select: text !important; -moz-user-select: text !important; -ms-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }'
      ].join('\n');
      (document.head || document.documentElement).appendChild(style);
    } catch (error) {
      /* 忽略：样式注入失败不影响页面其他功能 */
    }
  }

  // 应用 / 撤销当前文档的触摸键盘抑制逻辑；仅操作样式与事件监听，不修改页面 DOM 结构
  function applySpreadsheetTouchKeyboardSuppression(active) {
    try {
      const nextActive = active === true;
      if (nextActive) {
        ensureSpreadsheetTouchKeyboardStyle();
        if (!spreadsheetTouchKeyboardActive) {
          spreadsheetTouchKeyboardActive = true;
          document.addEventListener('selectionchange', handleSpreadsheetSelectionChange);
          document.addEventListener('focusin', handleSpreadsheetFocusIn, true);
          document.addEventListener('selectstart', handleSpreadsheetSelectStart, true);
        }
        return;
      }

      const existing = document.getElementById(SPREADSHEET_TOUCH_KEYBOARD_STYLE_ID);
      if (!spreadsheetTouchKeyboardActive && !existing) return;
      spreadsheetTouchKeyboardActive = false;
      if (existing) existing.remove();
      document.removeEventListener('selectionchange', handleSpreadsheetSelectionChange);
      document.removeEventListener('focusin', handleSpreadsheetFocusIn, true);
      document.removeEventListener('selectstart', handleSpreadsheetSelectStart, true);
    } catch (error) {
      /* 忽略：抑制逻辑异常不影响页面其他功能 */
    }
  }

  // 主页面：向所有内嵌 iframe（含 WPS 播放器）广播当前资源是否为 xlsx / xls 预览
  function broadcastSpreadsheetTouchKeyboard(active) {
    try {
      const frames = document.querySelectorAll('iframe');
      for (let i = 0; i < frames.length; i += 1) {
        const frameWindow = frames[i].contentWindow;
        if (frameWindow) {
          frameWindow.postMessage({ type: SPREADSHEET_TOUCH_KEYBOARD_MESSAGE_TYPE, active: active === true }, '*');
        }
      }
    } catch (error) {
      /* 忽略：广播失败不影响页面功能 */
    }
  }

  function bindSpreadsheetIframe(frame) {
    if (!frame || spreadsheetTouchKeyboardBoundFrames.has(frame)) return;
    spreadsheetTouchKeyboardBoundFrames.add(frame);
    frame.addEventListener('load', () => {
      broadcastSpreadsheetTouchKeyboard(isSpreadsheetPreviewPage());
    });
  }

  function watchSpreadsheetIframes() {
    try {
      document.querySelectorAll('iframe').forEach(bindSpreadsheetIframe);
      if (spreadsheetTouchKeyboardIframeObserver || !document.body) return;
      spreadsheetTouchKeyboardIframeObserver = new MutationObserver(records => {
        let addedFrame = false;
        for (let i = 0; i < records.length; i += 1) {
          const added = records[i].addedNodes;
          for (let j = 0; j < added.length; j += 1) {
            const node = added[j];
            if (!node || node.nodeType !== 1) continue;
            if (node.tagName === 'IFRAME') {
              bindSpreadsheetIframe(node);
              addedFrame = true;
            } else if (node.querySelectorAll) {
              const frames = node.querySelectorAll('iframe');
              if (frames.length) {
                frames.forEach(bindSpreadsheetIframe);
                addedFrame = true;
              }
            }
          }
        }
        if (addedFrame && isSpreadsheetPreviewPage()) broadcastSpreadsheetTouchKeyboard(true);
      });
      spreadsheetTouchKeyboardIframeObserver.observe(document.body, { childList: true, subtree: true });
    } catch (error) {
      /* 忽略 */
    }
  }

  function syncSpreadsheetTouchKeyboard() {
    try {
      const active = isSpreadsheetPreviewPage();
      applySpreadsheetTouchKeyboardSuppression(active);
      broadcastSpreadsheetTouchKeyboard(active);
    } catch (error) {
      /* 忽略 */
    }
  }

  // 主页面初始化：仅在授课资源预览页调用
  function initSpreadsheetTouchKeyboard() {
    try {
      spreadsheetTouchKeyboardLastHref = location.href;
      syncSpreadsheetTouchKeyboard();
      watchSpreadsheetIframes();
      if (spreadsheetTouchKeyboardRouteTimer !== null) return;
      window.addEventListener('hashchange', syncSpreadsheetTouchKeyboard);
      window.addEventListener('popstate', syncSpreadsheetTouchKeyboard);
      window.addEventListener('load', syncSpreadsheetTouchKeyboard);
      spreadsheetTouchKeyboardRouteTimer = setInterval(() => {
        if (location.href === spreadsheetTouchKeyboardLastHref) return;
        spreadsheetTouchKeyboardLastHref = location.href;
        syncSpreadsheetTouchKeyboard();
      }, SPREADSHEET_TOUCH_KEYBOARD_ROUTE_POLL);
    } catch (error) {
      /* 忽略 */
    }
  }

  // WPS 播放器 iframe：按父页面 postMessage 的启用状态应用 / 撤销抑制逻辑
  function initSpreadsheetTouchKeyboardIframe() {
    try {
      window.addEventListener('message', event => {
        try {
          const data = event && event.data;
          if (!data || typeof data !== 'object' || data.type !== SPREADSHEET_TOUCH_KEYBOARD_MESSAGE_TYPE) return;
          if (!isZuoyeHostUrl(event.origin)) return;
          applySpreadsheetTouchKeyboardSuppression(data.active === true);
        } catch (error) {
          /* 忽略单条消息异常 */
        }
      });
    } catch (error) {
      /* 忽略 */
    }
  }

  /* ---------------- PPT 放映模式隐藏 WPS 右键菜单 ---------------- */

  let wpsMenuSyncTimer = null;
  let wpsMenuWatching = false;
  let wpsMenuLastHref = '';

  // 是否运行在 WPS 播放器域（imm.aliyuncs.com，通常作为 17zuoye.com 的内嵌 iframe）
  function isWpsPlayerHost() {
    return WPS_PLAYER_HOST_RE.test(location.hostname);
  }

  // 是否处于授课 PPT 放映上下文：
  // - 主页面（17zuoye.com）：复用现有 isPptPreviewMode()（URL type=ppt/pptx 检测）
  // - WPS 播放器 iframe：iframe 本身就是授课 PPT 的放映载体
  function isWpsPlayingContext() {
    if (isWpsPlayerHost()) return true;
    return isPptPreviewMode();
  }

  // 完整的菜单筛选与隐藏逻辑：
  // 隐藏规则以样式方式常驻（非侵入，不改页面结构与事件），选择器即筛选条件，只命中放映态右键菜单；
  // 右键菜单是按需动态创建的，规则先行注入才能保证首次右键也即时隐藏、无闪烁
  function syncWpsContextMenu() {
    const style = document.getElementById(WPS_MENU_HIDE_STYLE_ID);

    if (!isWpsPlayingContext()) {
      if (style) style.remove();
      return;
    }

    if (style) return;
    const node = document.createElement('style');
    node.id = WPS_MENU_HIDE_STYLE_ID;
    node.textContent = WPS_CONTEXT_MENU_SELECTOR + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(node);
  }

  // 防抖 300ms：连续的状态变更 / DOM 变化收敛为一次 DOM 查询与操作
  function scheduleWpsMenuSync() {
    if (wpsMenuSyncTimer !== null) return;
    wpsMenuSyncTimer = setTimeout(() => {
      wpsMenuSyncTimer = null;
      syncWpsContextMenu();
    }, WPS_MENU_SYNC_DELAY);
  }

  function initWpsContextMenuHide() {
    scheduleWpsMenuSync();
    if (wpsMenuWatching) return;
    wpsMenuWatching = true;
    wpsMenuLastHref = location.href;

    // 放映状态切换：主页面路由进入 / 离开 PPT 预览（type=ppt / pptx）
    window.addEventListener('hashchange', scheduleWpsMenuSync);
    window.addEventListener('popstate', scheduleWpsMenuSync);

    // 右键菜单元素的 DOM 节点变化（新增 / 删除 / 属性修改）→ 重新执行完整的筛选与隐藏逻辑；
    // 菜单按需创建、无法提前观察菜单本身，改为观察整棵 DOM 树
    const observer = new MutationObserver(scheduleWpsMenuSync);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });

    // pushState 场景的轮询兜底（与 initPptScaleHide 保持一致）
    setInterval(() => {
      if (location.href === wpsMenuLastHref) return;
      wpsMenuLastHref = location.href;
      scheduleWpsMenuSync();
    }, 500);
  }

  /* ---------------- WPS 放映页面提示浮层自动隐藏 ---------------- */

  let wpsTipObserver = null;

  // 隐藏样式规则：动态生成的元素在首次渲染前即命中规则，不会出现短暂闪烁
  function ensureWpsTipStyle() {
    try {
      if (document.getElementById(WPS_TIP_HIDE_STYLE_ID)) return;
      const node = document.createElement('style');
      node.id = WPS_TIP_HIDE_STYLE_ID;
      node.textContent = WPS_TIP_SELECTOR + '{display:none !important;}';
      (document.head || document.documentElement).appendChild(node);
    } catch (error) {
      /* 忽略：样式注入失败不影响脚本其余功能 */
    }
  }

  // 对已存在的目标元素直接置为 display:none（不占用布局空间）
  function hideWpsTipNodes(root) {
    try {
      if (!root || root.nodeType !== 1) return;
      if (root.matches(WPS_TIP_SELECTOR)) root.style.display = 'none';
      const nodes = root.querySelectorAll(WPS_TIP_SELECTOR);
      for (let i = 0; i < nodes.length; i += 1) nodes[i].style.display = 'none';
    } catch (error) {
      /* 忽略单个节点的异常 */
    }
  }

  // 只处理新增节点，避免整棵 DOM 反复查询带来的性能开销
  function handleWpsTipMutations(mutations) {
    try {
      // 页面若移除或重写 head，规则可能丢失，这里兜底补回
      ensureWpsTipStyle();
      for (let i = 0; i < mutations.length; i += 1) {
        const added = mutations[i].addedNodes;
        for (let j = 0; j < added.length; j += 1) hideWpsTipNodes(added[j]);
      }
    } catch (error) {
      /* 忽略：监听回调异常不向外抛出，避免影响脚本其余功能 */
    }
  }

  function initWpsTipHide() {
    try {
      ensureWpsTipStyle();
      hideWpsTipNodes(document.body || document.documentElement);
      if (wpsTipObserver || !document.documentElement) return;
      const observer = new MutationObserver(handleWpsTipMutations);
      observer.observe(document.documentElement, { childList: true, subtree: true });
      wpsTipObserver = observer;
    } catch (error) {
      /* 忽略：初始化失败时保留脚本其余功能 */
    }
  }

  /* ---------------- WPS 放映器加载异常自动刷新 ---------------- */

  let wpsAutoReloadTimer = null;
  let wpsStuckChecks = 0;
  let wpsResourceErrorCount = 0;

  function readWpsReloadLog() {
    try {
      const raw = sessionStorage.getItem(WPS_AUTO_RELOAD_STORE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(item => typeof item === 'number') : [];
    } catch (error) {
      return [];
    }
  }

  function writeWpsReloadLog(list) {
    try {
      sessionStorage.setItem(WPS_AUTO_RELOAD_STORE_KEY, JSON.stringify(list));
    } catch (error) {
      /* 忽略：存储不可用时退化为不记录，仅按当前页面判断 */
    }
  }

  // 冷却期 + 时间窗口内次数上限：满足条件才允许刷新，防止死循环
  function canWpsAutoReload(now) {
    const recent = readWpsReloadLog().filter(ts => now - ts < WPS_AUTO_RELOAD_WINDOW);
    const last = recent.length ? recent[recent.length - 1] : 0;
    const allowed = recent.length < WPS_AUTO_RELOAD_MAX && now - last >= WPS_AUTO_RELOAD_COOLDOWN;
    writeWpsReloadLog(recent);
    return allowed;
  }

  // loading-main 处于可见状态才算卡在加载态
  function isWpsStuckLoading() {
    try {
      const nodes = document.querySelectorAll(WPS_STUCK_LOADING_SELECTOR);
      for (let i = 0; i < nodes.length; i += 1) {
        if (nodes[i].getClientRects().length) return true;
      }
      return false;
    } catch (error) {
      return false;
    }
  }

  // 统计资源 404：优先用 Resource Timing 的 responseStatus，不支持时回退到资源加载失败计数
  function countWpsResource404() {
    let count = 0;
    let supported = false;
    try {
      const entries = performance.getEntriesByType('resource') || [];
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        if (!('responseStatus' in entry)) continue;
        supported = true;
        if (entry.responseStatus === 404) count += 1;
      }
    } catch (error) {
      /* 忽略 */
    }
    return supported ? count : wpsResourceErrorCount;
  }

  function checkWpsLoadingHealth() {
    try {
      // 两个条件需同时成立：持续卡在 loading-main，且存在资源 404
      if (!isWpsStuckLoading() || countWpsResource404() <= 0) {
        wpsStuckChecks = 0;
        return;
      }

      wpsStuckChecks += 1;
      if (wpsStuckChecks < WPS_STUCK_REQUIRED_CHECKS) return;

      wpsStuckChecks = 0;
      const now = Date.now();
      if (!canWpsAutoReload(now)) return;

      writeWpsReloadLog(readWpsReloadLog().concat(now));
      location.reload();
    } catch (error) {
      /* 忽略：检测异常不影响脚本其余功能 */
    }
  }

  function initWpsAutoReload() {
    try {
      if (wpsAutoReloadTimer !== null) return;

      // responseStatus 不可用时的兜底：捕获阶段统计资源加载失败
      window.addEventListener(
        'error',
        event => {
          const target = event.target;
          if (target && target !== window && target.nodeType === 1) wpsResourceErrorCount += 1;
        },
        true
      );

      wpsAutoReloadTimer = setInterval(checkWpsLoadingHealth, WPS_AUTO_RELOAD_CHECK_INTERVAL);
    } catch (error) {
      /* 忽略：初始化失败时保留脚本其余功能 */
    }
  }

  /* ---------------- 隐藏「右键单击可查看原图」提示 ---------------- */

  // 该提示由页面 / 内嵌预览器自行渲染（脚本内没有生成逻辑），仅隐藏 div.tip-content 元素；始终启用，无配置项
  const ORIGINAL_IMAGE_HINT_STYLE_ID = 'original-image-hint-hide';

  function initOriginalImageHintHide() {
    try {
      if (document.getElementById(ORIGINAL_IMAGE_HINT_STYLE_ID)) return;
      const style = document.createElement('style');
      style.id = ORIGINAL_IMAGE_HINT_STYLE_ID;
      style.textContent = 'div.tip-content{display:none !important;}';
      (document.head || document.documentElement).appendChild(style);
    } catch (error) {
      /* 忽略：样式注入失败不影响脚本其余功能 */
    }
  }

  /* ---------------- 显示退出账户按钮 ---------------- */

  let accountExitMenuObserver = null;

  function readAccountExitSetting() {
    return readValue(ACCOUNT_EXIT_SETTING_KEY, DEFAULT_SHOW_ACCOUNT_EXIT);
  }

  function clearAccountExitMenuFlags() {
    document.querySelectorAll('[' + ACCOUNT_EXIT_MENU_FLAG + ']').forEach(item => {
      item.removeAttribute(ACCOUNT_EXIT_MENU_FLAG);
    });
  }

  function syncAccountExitMenuFlags() {
    const shouldMark = !readAccountExitSetting() && !isClassroomMainPage() && isTargetHost(location.hostname);
    document.querySelectorAll(HEADER_ACCOUNT_EXIT_SELECTOR).forEach(item => {
      if (shouldMark && item.textContent.trim() === '退出') item.setAttribute(ACCOUNT_EXIT_MENU_FLAG, '');
      else if (item.hasAttribute(ACCOUNT_EXIT_MENU_FLAG)) item.removeAttribute(ACCOUNT_EXIT_MENU_FLAG);
    });
  }

  function stopAccountExitMenuObserver() {
    if (!accountExitMenuObserver) return;
    accountExitMenuObserver.disconnect();
    accountExitMenuObserver = null;
  }

  function syncAccountExitButton() {
    const style = document.getElementById(ACCOUNT_EXIT_STYLE_ID);
    const enabled = readAccountExitSetting();
    const classroom = isClassroomMainPage();

    // 启用时保持页面原样；仅在之前禁用过时清理本功能注入的规则和标记
    if (enabled || !isTargetHost(location.hostname)) {
      if (style) style.remove();
      clearAccountExitMenuFlags();
      stopAccountExitMenuObserver();
      return;
    }

    const selector = classroom
      ? CLASSROOM_ACCOUNT_EXIT_SELECTOR
      : HEADER_ACCOUNT_EXIT_SELECTOR + '[' + ACCOUNT_EXIT_MENU_FLAG + ']';
    const ruleText = selector + '{display:none !important;}';
    if (style) {
      if (style.textContent !== ruleText) style.textContent = ruleText;
    } else {
      const rule = document.createElement('style');
      rule.id = ACCOUNT_EXIT_STYLE_ID;
      rule.textContent = ruleText;
      (document.head || document.documentElement).appendChild(rule);
    }

    if (classroom) {
      clearAccountExitMenuFlags();
      stopAccountExitMenuObserver();
      return;
    }

    // 共享类名的菜单项只能按完整文本精确标记“退出”，其余菜单不做任何修改
    syncAccountExitMenuFlags();
    if (!accountExitMenuObserver && document.body) {
      accountExitMenuObserver = new MutationObserver(syncAccountExitMenuFlags);
      accountExitMenuObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  /* ---------------- 退出登录行为自定义 ---------------- */

  // 允许任意合法协议、相对地址及裸域名；禁止可执行脚本的协议，空字符串表示未配置，非法格式返回 null
  function parseExitRedirectUrl(raw) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) return '';
    if (/^(?:javascript|data|vbscript):/i.test(value)) return null;

    let candidate = value;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) && !/^[./?#]/.test(candidate)) {
      // 裸域名（如 www.example.com 或 example.com/path）按当前页面协议补全
      if (/^[^\s/]+\.[^\s/]+/.test(candidate) || /^localhost(?::\d+)?(?:[/?#]|$)/i.test(candidate)) candidate = '//' + candidate;
      else return null;
    }

    try {
      return new URL(candidate, location.href).href;
    } catch (error) {
      return null;
    }
  }

  function readExitRedirectUrl() {
    return parseExitRedirectUrl(readValue(EXIT_REDIRECT_SETTING_KEY, DEFAULT_EXIT_REDIRECT_URL)) || '';
  }

  function configureExitRedirectUrl() {
    const win = pageWindow();
    const current = readValue(EXIT_REDIRECT_SETTING_KEY, DEFAULT_EXIT_REDIRECT_URL);
    const input = win.prompt('【闵智作业增强】\n说明：设定指定 Url 后，单击退出登录按钮将不退出账户，直接跳转到指定的 Url，留空以恢复默认按钮行为（退出账户）。\n请输入退出登录按钮要触发的 Url：', current || '');
    if (input === null) return;

    const trimmed = input.trim();
    if (!trimmed) {
      writeValue(EXIT_REDIRECT_SETTING_KEY, '');
      refreshMenu();
      return;
    }

    const parsed = parseExitRedirectUrl(trimmed);
    if (!parsed) {
      win.alert('请输入正确的 Url。');
      return;
    }

    writeValue(EXIT_REDIRECT_SETTING_KEY, parsed);
    refreshMenu();
  }

  function isExitRedirectTarget(target) {
    if (isClassroomMainPage() && target.closest(CLASSROOM_QUIT_SELECTOR)) return true;
    if (!isTargetHost(location.hostname)) return false;
    const menuItem = target.closest(HEADER_ACCOUNT_EXIT_SELECTOR);
    return !!menuItem && menuItem.textContent.trim() === '退出';
  }

  function initExitRedirectGuard() {
    document.addEventListener(
      'click',
      event => {
        const redirectUrl = readExitRedirectUrl();
        if (!redirectUrl) return;

        const target = event.target;
        if (!(target instanceof Element)) return;
        if (!isExitRedirectTarget(target)) return;

        // 已配置自定义地址时拦截原生退出登录流程，仅执行跳转
        event.preventDefault();
        event.stopImmediatePropagation();
        event.stopPropagation();
        location.href = redirectUrl;
      },
      true
    );
  }

  /* ---------------- 以下为教学资源预览页的退出弹窗逻辑 ---------------- */

  // 页面内置 ExitDialog 组件的结构：.exit-dialog > .dialog-name + .btn-cancel + .btn-confirm
  // data-v-* 为该组件的 scoped 样式标识，带上它才能复用站点原有样式
  const SCOPE_ATTR = 'data-v-ce1abc4a';
  const SCOPE_FLAG = 'data-exit-preload';
  const BAR_SELECTOR = 'footer.preview-footer .exit';
  const BUTTON_SELECTOR = '.btn.exit';
  const DIALOG_SELECTOR = '.exit-dialog[data-exit-preload]';
  const BUILTIN_SELECTOR = '.exit-dialog:not([data-exit-preload])';
  const STYLE_ID = 'exit-dialog-hide-builtin';

  const isPreviewPage = isTeachResourcePage();

  let dialog = null;
  let watching = false;
  let autoConfirm = false;
  let passThrough = false;
  let exitButton = null;

  function readExitSetting() {
    return readValue(EXIT_SETTING_KEY, DEFAULT_SHOW_DIALOG);
  }

  // 阻止页面自带的退出弹窗显示：只压制它的显示，DOM 与原有退出逻辑保留
  function hideBuiltinDialog() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = BUILTIN_SELECTOR + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(style);
  }

  // 交给页面自身的退出处理：PDF/Word 资源时它会同步处理画布（约 0.9s 长任务），只在确认退出时才执行
  function runPageExit() {
    // 关闭「在新标签页中打开授课页面」时：确认退出不再关闭标签页，改为回到当前域名的课堂主页面
    if (!readOpenTeachInNewTab() && isTeachResourcePage()) {
      leaveTeachPageToClassroom();
      return;
    }

    autoConfirm = true;
    passThrough = true;
    // 用户已确认退出：后续不再叠加本脚本的原生离开提示，保持页面原有退出逻辑
    exitFlow = true;
    try {
      const button = exitButton && exitButton.isConnected ? exitButton : document.querySelector(BAR_SELECTOR + ' ' + BUTTON_SELECTOR);
      if (button) button.click();
    } finally {
      passThrough = false;
    }
  }

  // 页面上的其他窗口（brush-panel、detail、ScaleControl 等）按页面原生 clickOutside 方式收起，保证与退出弹窗互斥
  function closeOtherWindows() {
    const masks = document.querySelectorAll('.mask');
    if (masks.length) {
      masks.forEach(mask => mask.click());
      return;
    }
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }

  // 预加载弹窗的取消直接收起；确认则走页面原有退出逻辑
  function bindDialogButtons(box) {
    box.addEventListener('click', event => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const button = target.closest('.dialog-btn');
      if (!button) return;

      box.style.display = 'none';
      if (button.classList.contains('btn-confirm')) runPageExit();
    });
  }

  function createDialog() {
    const box = document.createElement('div');
    box.className = 'exit-dialog';
    box.setAttribute(SCOPE_ATTR, '');
    box.setAttribute(SCOPE_FLAG, '');

    const name = document.createElement('div');
    name.className = 'dialog-name';
    name.setAttribute(SCOPE_ATTR, '');
    const label = document.createElement('span');
    label.textContent = '确定退出吗';
    name.appendChild(label);

    const createButton = (cls, text) => {
      const button = document.createElement('button');
      button.className = 'dialog-btn ' + cls;
      button.setAttribute(SCOPE_ATTR, '');
      button.textContent = text;
      return button;
    };

    box.append(name, createButton('btn-cancel', '取消'), createButton('btn-confirm', '确认'));
    box.style.display = 'none';
    bindDialogButtons(box);
    return box;
  }

  // 直接复用页面自带的确认退出逻辑（上报、清理、关闭页面），避免自行 window.close() 触发浏览器离开确认
  function confirmBuiltinDialog() {
    const builtin = document.querySelector(BUILTIN_SELECTOR);
    const confirmButton = builtin && builtin.querySelector('.btn-confirm');
    if (!confirmButton) return false;

    autoConfirm = false;
    exitFlow = true;
    confirmButton.click();
    return true;
  }

  // 页面自带的弹窗是 v-if 懒渲染（点击“退出”并等接口返回后才创建），这里提前挂载一份，保证初始化后即可访问
  function mount() {
    const bar = document.querySelector(BAR_SELECTOR);
    if (!bar) return false;

    dialog = bar.querySelector(DIALOG_SELECTOR);
    if (!dialog) dialog = bar.appendChild(createDialog());

    // 页面弹窗被关闭（取消/确认）时同步隐藏，避免预加载的弹窗残留；确认退出时自动点确认，走页面原有退出逻辑
    if (!watching) {
      watching = true;
      new MutationObserver(records => {
        for (const record of records) {
          if (autoConfirm) {
            for (const node of record.addedNodes) {
              if (node.nodeType === 1 && !node.hasAttribute(SCOPE_FLAG) && node.classList.contains('exit-dialog')) {
                if (confirmBuiltinDialog()) return;
              }
            }
          }
          for (const node of record.removedNodes) {
            if (node.nodeType === 1 && node !== dialog && node.classList.contains('exit-dialog')) {
              dialog.style.display = 'none';
              return;
            }
          }
        }
      }).observe(bar, { childList: true });
    }
    return true;
  }

  function initExitDialog() {
    // 用事件委托绑定一次，页面重渲染后无需重复绑定，也不会重复触发
    document.addEventListener(
      'click',
      event => {
        const target = event.target;
        if (!(target instanceof Element)) return;

        const button = target.closest(BUTTON_SELECTOR);
        if (!button || !button.closest(BAR_SELECTOR)) return;

        // runPageExit 主动触发的点击直接放行给页面
        if (passThrough) return;

        // 拦下页面自身的退出处理：PDF/Word 资源会同步处理画布，先让弹窗即时响应，重活留到确认时再做
        event.stopImmediatePropagation();
        exitButton = button;

        // 关闭“退出弹窗显示”时：不展示任何弹窗，直接走页面原有退出逻辑
        if (!readExitSetting()) {
          runPageExit();
          return;
        }

        autoConfirm = false;

        // 弹窗已显示时再次点击“退出”按钮则收起
        if (dialog && dialog.style.display === 'block') {
          dialog.style.display = 'none';
          return;
        }

        // 先收起页面上的其他窗口，再展示退出弹窗，避免多个浮层叠在一起
        closeOtherWindows();
        if (!dialog || !dialog.isConnected) mount();
        if (dialog) dialog.style.display = 'block';
      },
      true
    );

    // 点击弹窗以外的区域（或打开其他窗口）时收起退出弹窗，与页面原生 clickOutside 行为一致
    document.addEventListener(
      'click',
      event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (!dialog || dialog.style.display !== 'block') return;
        if (dialog.contains(target)) return;
        if (target.closest(BUTTON_SELECTOR) && target.closest(BAR_SELECTOR)) return;

        dialog.style.display = 'none';
      },
      true
    );

    // 页面弹出遮罩层（其他窗口/弹窗打开）时同样收起
    new MutationObserver(records => {
      if (!dialog || dialog.style.display !== 'block') return;
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.classList.contains('mask')) {
            dialog.style.display = 'none';
            return;
          }
        }
      }
    }).observe(document.body, { childList: true });

    hideBuiltinDialog();

    // 初始化阶段完成弹窗的加载与解析；工具栏尚未渲染时等待其出现
    if (!mount()) {
      const observer = new MutationObserver(() => {
        if (mount()) observer.disconnect();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  /* ---------------- 切换到画笔时隐藏画笔面板 ---------------- */

  function readBrushSetting() {
    return readValue(BRUSH_SETTING_KEY, DEFAULT_HIDE_BRUSH_PANEL);
  }

  function isBrushPreviewPage() {
    return (
      (location.hostname === 'ppc.17zuoye.com' || location.hostname === 'ketang.17zuoye.com') &&
      location.pathname.replace(/\/+$/, '') === '/view/teach-resource' &&
      location.hash.indexOf('#/preview') === 0
    );
  }

  function isBrushPanelVisible() {
    const panel = document.querySelector(BRUSH_PANEL_SELECTOR);
    return !!panel && getComputedStyle(panel).display !== 'none';
  }

  function setBrushPanelSuppressed(suppressed) {
    const style = document.getElementById(BRUSH_PANEL_HIDE_STYLE_ID);
    if (!suppressed) {
      if (style) style.remove();
      return;
    }
    if (style) return;

    const rule = document.createElement('style');
    rule.id = BRUSH_PANEL_HIDE_STYLE_ID;
    rule.textContent = BRUSH_PANEL_SELECTOR + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(rule);
  }

  function syncBrushPanelControl() {
    if (!readBrushSetting()) setBrushPanelSuppressed(false);
  }

  function initBrushPanelControl() {
    document.addEventListener(
      'click',
      event => {
        if (!readBrushSetting()) return;

        const target = event.target;
        if (!(target instanceof Element)) return;
        const pencil = target.closest(BRUSH_BUTTON_SELECTOR);
        if (!pencil) return;

        // 在原生处理前压制面板；即使页面异步渲染，也不会绘制出短暂的显示状态
        if (!pencil.classList.contains('checked')) {
          setBrushPanelSuppressed(true);
          return;
        }

        const suppressed = !!document.getElementById(BRUSH_PANEL_HIDE_STYLE_ID);
        if (!suppressed) return;

        setBrushPanelSuppressed(false);
        // 原生状态为显示时直接呈现并阻止其再次切换；原生状态为隐藏时放行，由页面正常显示
        if (isBrushPanelVisible()) event.stopImmediatePropagation();
      },
      true
    );
  }

  /* ---------------- 白板（内置 / 第三方） ---------------- */

  function readWhiteboardUrl() {
    return parseExitRedirectUrl(readValue(WHITEBOARD_SETTING_KEY, DEFAULT_WHITEBOARD_URL)) || '';
  }

  // 点击设置项唤起原生 prompt：输入第三方白板 Url 即切换为第三方白板，留空恢复内置白板
  function configureWhiteboardUrl() {
    const win = pageWindow();
    const current = readValue(WHITEBOARD_SETTING_KEY, DEFAULT_WHITEBOARD_URL);
    const input = win.prompt('【闵智作业增强】\n说明：设定第三方白板 Url 后，工具栏上的白板按钮将直接跳转到第三方白板，推荐使用支持 URL 协议的软件，如 ICC-CE。\n第一次单击白板按钮会询问确认跳转，记得单击“始终允许网页打开……”。留空以恢复内置白板。\n请输入第三方白板 Url：', current || '');
    if (input === null) return;

    const trimmed = input.trim();
    if (!trimmed) {
      writeValue(WHITEBOARD_SETTING_KEY, '');
      // 恢复内置白板时同时移除已加载的第三方内嵌层
      removeWhiteboardLayer();
      syncWhiteboardBoardHide();
      refreshMenu();
      return;
    }

    const parsed = parseExitRedirectUrl(trimmed);
    if (!parsed) {
      win.alert('请输入正确的 Url。');
      return;
    }

    writeValue(WHITEBOARD_SETTING_KEY, parsed);
    refreshMenu();
  }

  function setWhiteboardBoardHidden(hidden) {
    const style = document.getElementById(WHITEBOARD_BOARD_HIDE_STYLE_ID);
    if (!hidden) {
      if (style) style.remove();
      return;
    }
    if (style) return;

    const rule = document.createElement('style');
    rule.id = WHITEBOARD_BOARD_HIDE_STYLE_ID;
    rule.textContent = WHITEBOARD_BOARD_SELECTOR + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(rule);
  }

  function syncWhiteboardBoardHide() {
    if (!readWhiteboardUrl()) setWhiteboardBoardHidden(false);
  }

  function readWhiteboardMode() {
    return readValue(WHITEBOARD_MODE_SETTING_KEY, DEFAULT_WHITEBOARD_MODE) === WHITEBOARD_MODE_BACKGROUND
      ? WHITEBOARD_MODE_BACKGROUND
      : WHITEBOARD_MODE_INLINE;
  }

  function whiteboardLayer() {
    return document.getElementById(WHITEBOARD_LAYER_ID);
  }

  // 内嵌渲染：覆盖在页面内容区，底部工具栏（z-index 30）保持可操作；后台加载：移出可视区域静默运行
  function placeWhiteboardLayer(layer, mode) {
    if (mode === WHITEBOARD_MODE_BACKGROUND) {
      layer.style.cssText =
        'position:fixed;left:-10000px;top:-10000px;width:1px;height:1px;border:0;opacity:0;pointer-events:none;background:transparent;';
      return;
    }

    const footer = document.querySelector('footer.preview-footer');
    const footerHeight = footer ? Math.round(footer.getBoundingClientRect().height) : 58;
    layer.style.cssText =
      'position:fixed;left:0;top:0;width:100%;height:calc(100% - ' +
      footerHeight +
      'px);border:0;background:#fff;z-index:25;';
  }

  const whiteboardErrorNotified = new Set();
  let whiteboardLoadTimer = null;

  function clearWhiteboardLoadTimer() {
    if (whiteboardLoadTimer === null) return;
    clearTimeout(whiteboardLoadTimer);
    whiteboardLoadTimer = null;
  }

  // 跨域页面无法读取内容，只能依靠 load / error 事件与超时判断加载异常（如地址错误、禁止被嵌入）
  function notifyWhiteboardLayerError(url) {
    if (whiteboardErrorNotified.has(url)) return;
    whiteboardErrorNotified.add(url);
    try {
      pageWindow().alert('第三方白板加载失败，请检查地址是否正确，或该站点是否禁止被嵌入：\n' + url);
    } catch (error) {
      /* 忽略 */
    }
  }

  // 自定义协议（如 icc://whiteboard）交由本地程序处理，浏览器无法判定成败，不做超时告警
  function isCustomProtocolUrl(url) {
    return !/^https?:/i.test(url);
  }

  // 通过隐藏 <a> 在当前点击手势内触发一次自定义协议，每次点击都会重新唤起本地程序
  function launchWhiteboardProtocol(url) {
    const win = pageWindow();
    // 标记白板唤起中：本次导航期间抑制「离开此网站？」确认，避免阻断白板
    whiteboardLaunching = true;
    // 临时置空页面 onbeforeunload 属性处理器，防止其触发确认弹窗（与监听器拦截互为兜底）
    let savedUnloadHandler = null;
    try {
      savedUnloadHandler = win.onbeforeunload;
      if (savedUnloadHandler) win.onbeforeunload = null;
    } catch (error) {
      savedUnloadHandler = null;
    }
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.rel = 'noopener';
      anchor.style.display = 'none';
      (document.body || document.documentElement).appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      notifyWhiteboardLayerError(url);
    } finally {
      // 导航尝试处理完毕后恢复标记与页面 onbeforeunload，不影响后续正常的关闭确认
      setTimeout(() => {
        whiteboardLaunching = false;
        if (savedUnloadHandler) {
          try {
            win.onbeforeunload = savedUnloadHandler;
          } catch (error) {
            /* 忽略 */
          }
        }
      }, 0);
    }
  }

  function createWhiteboardLayer(url) {
    const layer = document.createElement('iframe');
    layer.id = WHITEBOARD_LAYER_ID;
    layer.setAttribute('src', url);
    layer.setAttribute('frameborder', '0');
    layer.setAttribute('title', '第三方白板');
    layer.dataset.whiteboardVisible = '0';
    layer.style.display = 'none';

    let settled = false;
    clearWhiteboardLoadTimer();
    if (!isCustomProtocolUrl(url)) {
      whiteboardLoadTimer = setTimeout(() => {
        whiteboardLoadTimer = null;
        if (settled) return;
        settled = true;
        notifyWhiteboardLayerError(url);
      }, WHITEBOARD_LOAD_TIMEOUT);
    }

    layer.addEventListener('load', () => {
      settled = true;
      clearWhiteboardLoadTimer();
    });
    layer.addEventListener('error', () => {
      clearWhiteboardLoadTimer();
      if (settled) return;
      settled = true;
      notifyWhiteboardLayerError(url);
    });

    (document.body || document.documentElement).appendChild(layer);
    return layer;
  }

  // 复用同一地址的内嵌层，避免重复加载；地址变化、需要重新唤起时（forceReload）重建
  function ensureWhiteboardLayer(url, forceReload) {
    const existing = whiteboardLayer();
    if (existing && !forceReload && existing.getAttribute('src') === url) return existing;
    if (existing) existing.remove();
    return createWhiteboardLayer(url);
  }

  function removeWhiteboardLayer() {
    clearWhiteboardLoadTimer();
    const layer = whiteboardLayer();
    if (layer) layer.remove();
    whiteboardErrorNotified.clear();
  }

  // 切换加载方式后立即按新方式摆放已存在的内嵌层
  function applyWhiteboardMode() {
    const layer = whiteboardLayer();
    if (!layer) return;
    placeWhiteboardLayer(layer, readWhiteboardMode());
    layer.dataset.whiteboardVisible = '1';
    layer.style.display = 'block';
  }

  // 已配置第三方白板时，单击白板按钮不再展开内置白板，改为隐藏内置白板并在页面内加载第三方地址
  function initWhiteboardControl() {
    document.addEventListener(
      'click',
      event => {
        const url = readWhiteboardUrl();
        if (!url) return;

        const target = event.target;
        if (!(target instanceof Element)) return;
        if (!target.closest(WHITEBOARD_BUTTON_SELECTOR)) return;

        // 在页面原生处理前拦截，避免内置白板先展开再隐藏
        event.preventDefault();
        event.stopImmediatePropagation();
        event.stopPropagation();

        setWhiteboardBoardHidden(true);

        // 自定义协议（如 icc://whiteboard）无法在页面内渲染：每次点击都新建隐藏链接触发一次，
        // 保证每次点击都能重新唤起本地程序，不会因复用旧元素而失效
        if (isCustomProtocolUrl(url)) {
          launchWhiteboardProtocol(url);
          return;
        }

        const mode = readWhiteboardMode();
        // 后台加载需要每次点击都重新唤起，避免复用旧层导致后续点击失效
        const relaunch = mode === WHITEBOARD_MODE_BACKGROUND;

        let layer;
        try {
          layer = ensureWhiteboardLayer(url, relaunch);
        } catch (error) {
          notifyWhiteboardLayerError(url);
          return;
        }

        placeWhiteboardLayer(layer, mode);

        if (mode === WHITEBOARD_MODE_BACKGROUND) {
          // 后台加载：仅在后台保持运行，不参与页面展示与交互
          layer.dataset.whiteboardVisible = '1';
          layer.style.display = 'block';
          return;
        }

        // 内嵌渲染：已显示时再次点击收起，始终不新开窗口 / 标签页
        const shown = layer.dataset.whiteboardVisible === '1';
        layer.dataset.whiteboardVisible = shown ? '0' : '1';
        layer.style.display = shown ? 'none' : 'block';
      },
      true
    );
  }

  /* ---------------- 授课资源预览页：禁用捏合缩放 ---------------- */

  // 高优先级内联样式表：覆盖 html / body 及全部后代，动态插入的元素同样生效
  const TOUCH_ACTION_RULE = 'html,body,body *{touch-action:' + TOUCH_ACTION_VALUE + ' !important;}';

  let touchActionObserver = null;

  // 防重复注入：以固定 id 判重，已存在时不再追加样式表
  function injectTouchActionStyle() {
    if (document.getElementById(TOUCH_ACTION_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = TOUCH_ACTION_STYLE_ID;
    style.textContent = TOUCH_ACTION_RULE;
    (document.head || document.documentElement).appendChild(style);
  }

  function initTouchActionLock() {
    if (!isBrushPreviewPage()) return;

    injectTouchActionStyle();
    if (touchActionObserver) return;

    // 动态加载的内容 / 样式表被移除时，重新确保规则在位
    touchActionObserver = new MutationObserver(() => {
      injectTouchActionStyle();
    });
    touchActionObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ---------------- 进入时自动全屏 ---------------- */

  let autoFullscreenTriggered = false;
  let gestureFullscreenHandler = null;
  // 用户在授课页面内主动点击工具栏「全屏」按钮取消全屏后，当前授课会话周期内禁止再次自动全屏
  let autoFullscreenSuppressed = false;
  let autoFullscreenCancelHandler = null;

  function readAutoFullscreen() {
    return readValue(AUTO_FULLSCREEN_SETTING_KEY, DEFAULT_AUTO_FULLSCREEN);
  }

  function findFullscreenButton() {
    return document.querySelector(FULLSCREEN_BUTTON_SELECTOR);
  }

  function releaseGestureFullscreen() {
    if (!gestureFullscreenHandler) return;
    document.removeEventListener('click', gestureFullscreenHandler, true);
    document.removeEventListener('keydown', gestureFullscreenHandler, true);
    gestureFullscreenHandler = null;
  }

  // 全屏请求必须处于用户激活状态：由页面点击打开（新标签页）时可直接触发，其余场景需等用户首次交互
  function canEnterFullscreenNow() {
    try {
      const activation = navigator.userActivation;
      if (!activation || activation.isActive !== true) return false;
    } catch (error) {
      return false;
    }
    // 后台标签页 / 窗口失焦时浏览器同样会拒绝全屏请求
    return document.visibilityState === 'visible' && document.hasFocus();
  }

  // 无用户激活时先不点击（否则只会切换按钮状态、并未真正全屏），等首次交互时再点击
  function armGestureFullscreen() {
    if (gestureFullscreenHandler) return;
    if (autoFullscreenSuppressed) return;

    gestureFullscreenHandler = event => {
      if (autoFullscreenSuppressed || !readAutoFullscreen() || !isBrushPreviewPage() || document.fullscreenElement) {
        releaseGestureFullscreen();
        return;
      }

      const button = findFullscreenButton();
      if (!button) return;

      // 用户点的就是全屏按钮：交给页面原生逻辑，避免与自动触发叠加导致连续切换
      const target = event.target;
      if (target instanceof Element && (target === button || button.contains(target))) {
        releaseGestureFullscreen();
        return;
      }

      releaseGestureFullscreen();
      if (button.classList.contains('checked')) return;
      button.click();
    };

    document.addEventListener('click', gestureFullscreenHandler, true);
    document.addEventListener('keydown', gestureFullscreenHandler, true);
  }

  // 直接复用页面工具栏「全屏」按钮，不自行调用全屏 API
  function tryAutoFullscreen() {
    // 用户已在本次授课会话中手动取消全屏：直接终止自动全屏流程
    if (autoFullscreenSuppressed) return;
    if (!readAutoFullscreen() || !isBrushPreviewPage()) return;

    const button = findFullscreenButton();
    if (!button) return;

    // 已处于全屏，或页面按钮已处于全屏状态时不重复触发
    if (document.fullscreenElement || button.classList.contains('checked')) return;

    // 无用户激活时不点击：否则按钮会先高亮再被还原，出现状态闪烁且实际未全屏
    if (!canEnterFullscreenNow()) {
      armGestureFullscreen();
      return;
    }

    // 兜底：浏览器仍拒绝时还原按钮状态，保证按钮状态与实际全屏状态一致
    // 全屏切换是异步的：以 fullscreenchange 事件为准，避免状态尚未落定时误判为失败而再次点击
    let changed = false;
    const onChange = () => {
      changed = true;
    };
    document.addEventListener('fullscreenchange', onChange, true);

    button.click();

    setTimeout(() => {
      document.removeEventListener('fullscreenchange', onChange, true);
      if (changed || document.fullscreenElement) return;
      if (!button.isConnected || !button.classList.contains('checked')) return;

      button.click();
      armGestureFullscreen();
    }, 1200);
  }

  // 工具栏按钮是异步渲染的：进入预览页后等按钮出现再触发一次
  function initAutoFullscreen() {
    if (autoFullscreenSuppressed) return;
    if (!readAutoFullscreen() || !isBrushPreviewPage()) return;
    if (autoFullscreenTriggered) return;

    if (findFullscreenButton()) {
      autoFullscreenTriggered = true;
      tryAutoFullscreen();
      return;
    }

    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (autoFullscreenSuppressed || !readAutoFullscreen() || !isBrushPreviewPage()) {
        clearInterval(timer);
        return;
      }
      if (findFullscreenButton()) {
        clearInterval(timer);
        autoFullscreenTriggered = true;
        tryAutoFullscreen();
        return;
      }
      if (tries >= 60) clearInterval(timer);
    }, 500);
  }

  // 监听用户在授课页面内主动点击工具栏「全屏」按钮取消全屏的操作：
  // 仅在当前确实处于全屏状态时点击该按钮才视为主动取消，并设置本次会话的禁止自动全屏标记
  function installAutoFullscreenCancelWatcher() {
    if (autoFullscreenCancelHandler) return;
    autoFullscreenCancelHandler = event => {
      try {
        if (!isBrushPreviewPage()) return;
        if (!document.fullscreenElement) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (!target.closest(FULLSCREEN_BUTTON_SELECTOR)) return;
        autoFullscreenSuppressed = true;
        releaseGestureFullscreen();
      } catch (error) {
        /* 忽略：监听异常不影响原有全屏逻辑 */
      }
    };
    document.addEventListener('click', autoFullscreenCancelHandler, true);
  }

  function initAutoFullscreenRoute() {
    installAutoFullscreenCancelWatcher();
    initAutoFullscreen();
    window.addEventListener('hashchange', () => {
      autoFullscreenTriggered = false;
      if (!isBrushPreviewPage()) {
        // 离开授课页面：重置禁止自动全屏标记，重新进入时恢复默认自动全屏逻辑
        autoFullscreenSuppressed = false;
        releaseGestureFullscreen();
        return;
      }
      initAutoFullscreen();
    });
  }

  /* ---------------- 授课页面打开方式（新标签页 / 当前标签页） ---------------- */

  let teachPageOpenPatched = false;

  function readOpenTeachInNewTab() {
    return readValue(OPEN_TEACH_NEW_TAB_SETTING_KEY, DEFAULT_OPEN_TEACH_IN_NEW_TAB);
  }

  function isTeachResourceUrl(url) {
    return typeof url === 'string' && TEACH_RESOURCE_URL_RE.test(url);
  }

  // 课堂主页面地址：域名前缀跟随当前页面（ppc / ketang）
  function classroomMainUrl() {
    return location.protocol + '//' + location.hostname + '/view/classroom.html#/main';
  }

  // 退出授课页时回到课堂主页面，替代原有关闭标签页逻辑
  function leaveTeachPageToClassroom() {
    try {
      // 用户已确认离开，不再叠加浏览器原生离开确认
      exitFlow = true;
      location.href = classroomMainUrl();
    } catch (error) {
      /* 忽略 */
    }
  }

  function navigateInCurrentTab(url) {
    try {
      location.href = new URL(String(url), location.href).href;
    } catch (error) {
      location.href = String(url);
    }
  }

  // 课堂主页面：关闭「在新标签页中打开授课页面」后，把打开授课页的 window.open 改为当前标签页跳转
  function initTeachPageOpenGuard() {
    if (teachPageOpenPatched) return;
    teachPageOpenPatched = true;

    const win = pageWindow();
    const rawOpen = win.open;
    if (typeof rawOpen === 'function') {
      try {
        win.open = function (url) {
          // 每次调用都重新读取设置，切换后无需刷新页面即可生效
          if (!readOpenTeachInNewTab() && isTeachResourceUrl(String(url))) {
            navigateInCurrentTab(url);
            return null;
          }
          return rawOpen.apply(win, arguments);
        };
      } catch (error) {
        /* 属性不可改写时仅依赖下面的链接拦截 */
      }
    }

    // 兜底：形如 <a target="_blank" href="…/view/teach-resource/…"> 的入口
    document.addEventListener(
      'click',
      event => {
        if (readOpenTeachInNewTab()) return;

        const target = event.target;
        if (!(target instanceof Element)) return;

        const anchor = target.closest('a[target="_blank"]');
        if (!anchor) return;

        const href = anchor.getAttribute('href');
        if (!isTeachResourceUrl(href || '')) return;

        event.preventDefault();
        navigateInCurrentTab(href);
      },
      true
    );
  }

  /* ---------------- 学科、班级、教室记忆与参数同步 ---------------- */

  let classroomMemoryInitTimer = null;
  let classroomMemorySettleTimer = null;
  let classroomMemorySyncScheduled = false;
  let classroomMemorySyncInFlight = false;
  let teachResourceRedirecting = false;

  // 是否存在完整的学科、班级、教室记忆配置
  function hasClassroomMemoryConfig() {
    return !!readClassroomMemorySnapshot();
  }

  function normalizeClassroomMemoryValue(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  // 获取 Vue 应用挂载的 Vuex store（课堂主页学科、班级、教室实时状态的来源）
  // 同时尝试页面真实 window 与沙箱 document，兼容不同脚本管理器上下文
  function getClassroomAppStore() {
    try {
      const docs = [];
      try {
        const win = pageWindow();
        if (win && win.document) docs.push(win.document);
      } catch (error) {
        /* 忽略：无法访问页面 window 时回退到沙箱 document */
      }
      docs.push(document);
      for (const doc of docs) {
        const app = doc.querySelector('#app');
        const vueApp = app && app.__vue_app__;
        const store =
          vueApp && vueApp.config && vueApp.config.globalProperties && vueApp.config.globalProperties.$store;
        if (store) return store;
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  // 深拷贝为普通对象，避免 Vue 响应式代理与 mutation 删除字段影响记忆快照
  function cloneClassroomMemoryValue(value) {
    if (value === null || value === undefined) return null;
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      return null;
    }
  }

  // 实时读取当前页面的学科、班级与教室状态（优先使用页面 Vuex 上下文）
  function readCurrentClassroomState() {
    try {
      const store = getClassroomAppStore();
      const state = store && store.state;
      if (!state) return null;

      const subject = state.selectedSubject || {};
      const grade = state.selectGrade || {};
      const clazz = state.selectClass || {};
      const room = state.selectClassroom || {};

      const subjectId = normalizeClassroomMemoryValue(subject.id);
      const classId = normalizeClassroomMemoryValue(clazz.classId);
      const groupId = normalizeClassroomMemoryValue(clazz.clazzGroupId);
      const roomId = normalizeClassroomMemoryValue(room.id);
      if (!subjectId || !classId || !groupId || !roomId) return null;

      return {
        subjectId,
        subjectName: normalizeClassroomMemoryValue(subject.name),
        subjectCode: normalizeClassroomMemoryValue(subject.code),
        gradeId: normalizeClassroomMemoryValue(grade.gradeId !== undefined ? grade.gradeId : clazz.gradeId),
        gradeName: normalizeClassroomMemoryValue(grade.gradeName || clazz.gradeName),
        classId,
        className: normalizeClassroomMemoryValue(clazz.className),
        groupId,
        groupType: normalizeClassroomMemoryValue(clazz.groupType),
        roomId,
        roomName: normalizeClassroomMemoryValue(room.name),
        roomIsDefault: !!room.isDefault,
        actSub: cloneClassroomMemoryValue(subject),
        actGrade: cloneClassroomMemoryValue(grade),
        actClass: cloneClassroomMemoryValue(clazz),
        actRoom: cloneClassroomMemoryValue(room)
      };
    } catch (error) {
      return null;
    }
  }

  // 将当前状态持久化为脚本本地存储中的记忆快照
  function writeClassroomMemorySnapshot(current) {
    try {
      const snapshot = {
        subjectId: current.subjectId,
        subjectName: current.subjectName,
        subjectCode: current.subjectCode,
        gradeId: current.gradeId,
        gradeName: current.gradeName,
        classId: current.classId,
        className: current.className,
        groupId: current.groupId,
        groupType: current.groupType,
        roomId: current.roomId,
        roomName: current.roomName,
        roomIsDefault: current.roomIsDefault,
        actSub: current.actSub,
        actGrade: current.actGrade,
        actClass: current.actClass,
        actRoom: current.actRoom,
        savedAt: Date.now()
      };
      writeValue(CLASSROOM_MEMORY_DATA_KEY, JSON.stringify(snapshot));
      return true;
    } catch (error) {
      return false;
    }
  }

  // 读取并规范化记忆快照；缺失或格式异常时返回 null
  function readClassroomMemorySnapshot() {
    try {
      const raw = readValue(CLASSROOM_MEMORY_DATA_KEY, '');
      if (!raw) return null;
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!data || typeof data !== 'object') return null;

      const actSub = data.actSub || null;
      const actClass = data.actClass || null;
      const actRoom = data.actRoom || null;
      const subjectId = normalizeClassroomMemoryValue(data.subjectId !== undefined ? data.subjectId : actSub && actSub.id);
      const classId = normalizeClassroomMemoryValue(data.classId !== undefined ? data.classId : actClass && actClass.classId);
      const groupId = normalizeClassroomMemoryValue(data.groupId !== undefined ? data.groupId : actClass && actClass.clazzGroupId);
      const roomId = normalizeClassroomMemoryValue(data.roomId !== undefined ? data.roomId : actRoom && actRoom.id);
      if (!subjectId || !classId || !groupId || !roomId) return null;

      return {
        subjectId,
        subjectName: normalizeClassroomMemoryValue(data.subjectName),
        subjectCode: normalizeClassroomMemoryValue(data.subjectCode),
        gradeId: normalizeClassroomMemoryValue(data.gradeId),
        gradeName: normalizeClassroomMemoryValue(data.gradeName),
        classId,
        className: normalizeClassroomMemoryValue(data.className),
        groupId,
        groupType: normalizeClassroomMemoryValue(data.groupType),
        roomId,
        roomName: normalizeClassroomMemoryValue(data.roomName),
        roomIsDefault: !!data.roomIsDefault,
        actSub,
        actGrade: data.actGrade || null,
        actClass,
        actRoom
      };
    } catch (error) {
      return null;
    }
  }

  function isClassroomStateMatched(current, memory) {
    return (
      normalizeClassroomMemoryValue(current.subjectId) === memory.subjectId &&
      normalizeClassroomMemoryValue(current.classId) === memory.classId &&
      normalizeClassroomMemoryValue(current.groupId) === memory.groupId &&
      normalizeClassroomMemoryValue(current.roomId) === memory.roomId
    );
  }

  // 静默发送绑定教室与班级的 POST 请求
  function postClassroomMemoryBind(classroomId, classId) {
    return new Promise(resolve => {
      try {
        const win = pageWindow();
        const fetchFn =
          win && typeof win.fetch === 'function' ? win.fetch.bind(win) : typeof fetch === 'function' ? fetch : null;
        if (!fetchFn) {
          resolve(false);
          return;
        }
        const numericClassId = Number(classId);
        const body = JSON.stringify({
          classroomId: String(classroomId),
          classId: Number.isFinite(numericClassId) ? numericClassId : classId
        });
        fetchFn(CLASSROOM_MEMORY_BIND_URL, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body
        })
          .then(response => {
            if (!response || !response.ok) {
              resolve(false);
              return;
            }
            return response.text().then(text => {
              try {
                const data = text ? JSON.parse(text) : null;
                resolve(!(data && typeof data === 'object' && data.success === false));
              } catch (error) {
                resolve(true);
              }
            });
          })
          .catch(() => resolve(false));
      } catch (error) {
        resolve(false);
      }
    });
  }

  // 将页面实际状态静默同步为记忆中的固定状态
  function syncClassroomMemoryToPage() {
    if (classroomMemorySyncInFlight) return Promise.resolve();
    if (!hasClassroomMemoryConfig() || !isClassroomMainPage()) return Promise.resolve();

    const memory = readClassroomMemorySnapshot();
    if (!memory || !memory.actSub || !memory.actGrade || !memory.actClass || !memory.actRoom) return Promise.resolve();

    const current = readCurrentClassroomState();
    if (!current || isClassroomStateMatched(current, memory)) return Promise.resolve();

    classroomMemorySyncInFlight = true;
    return (async () => {
      try {
        // 教室与班级绑定关系需先通过接口同步；no_classroom 为伪选项，无需绑定
        if (memory.roomId !== CLASSROOM_MEMORY_NO_ROOM_ID) {
          const bound = await postClassroomMemoryBind(memory.roomId, memory.classId);
          if (!bound) return;
        }
        if (!hasClassroomMemoryConfig() || !isClassroomMainPage()) return;

        const store = getClassroomAppStore();
        if (!store || typeof store.commit !== 'function') return;
        // 使用副本提交，避免 mutation 内部删除 actRoom 影响记忆快照
        store.commit('SET_SUB_GRAD_CLASS_ACT', {
          actSub: cloneClassroomMemoryValue(memory.actSub),
          actGrade: cloneClassroomMemoryValue(memory.actGrade),
          actClass: cloneClassroomMemoryValue(memory.actClass),
          actRoom: cloneClassroomMemoryValue(memory.actRoom)
        });
      } catch (error) {
        console.warn('【闵智作业增强】同步记忆的学科、班级与教室状态失败', error);
      } finally {
        classroomMemorySyncInFlight = false;
      }
    })();
  }

  function cancelClassroomMemorySync() {
    if (classroomMemoryInitTimer !== null) {
      clearTimeout(classroomMemoryInitTimer);
      classroomMemoryInitTimer = null;
    }
    if (classroomMemorySettleTimer !== null) {
      clearTimeout(classroomMemorySettleTimer);
      classroomMemorySettleTimer = null;
    }
    classroomMemorySyncScheduled = false;
  }

  // 课堂主页：等待页面状态初始化完成后执行一次静默同步
  function scheduleClassroomMemorySync() {
    if (!hasClassroomMemoryConfig() || !isClassroomMainPage()) return;
    if (classroomMemorySyncScheduled) return;
    classroomMemorySyncScheduled = true;

    let tries = 0;
    const startSettle = delay => {
      classroomMemorySettleTimer = setTimeout(() => {
        classroomMemorySettleTimer = null;
        if (!hasClassroomMemoryConfig() || !isClassroomMainPage()) {
          classroomMemorySyncScheduled = false;
          return;
        }
        syncClassroomMemoryToPage().finally(() => {
          classroomMemorySyncScheduled = false;
        });
      }, delay);
    };

    const waitPageClassroomReady = () => {
      if (!hasClassroomMemoryConfig() || !isClassroomMainPage()) {
        cancelClassroomMemorySync();
        return;
      }
      const store = getClassroomAppStore();
      const state = store && store.state;
      const hasRoom = !!(state && state.selectClassroom && state.selectClassroom.id);
      const groupType = state && state.selectClass && state.selectClass.groupType;
      // TEACHER_GROUP 班级会在页面初始化时自动绑定教室，等待其完成后再同步，避免相互覆盖
      if (hasRoom || groupType !== 'TEACHER_GROUP') {
        classroomMemoryInitTimer = null;
        startSettle(hasRoom ? 300 : CLASSROOM_MEMORY_SETTLE_DELAY);
        return;
      }
      tries += 1;
      if (tries >= CLASSROOM_MEMORY_ROOM_WAIT_MAX_TRIES) {
        classroomMemoryInitTimer = null;
        startSettle(300);
        return;
      }
      classroomMemoryInitTimer = setTimeout(waitPageClassroomReady, CLASSROOM_MEMORY_ROOM_WAIT_INTERVAL);
    };

    const tryStart = () => {
      if (!hasClassroomMemoryConfig() || !isClassroomMainPage()) {
        cancelClassroomMemorySync();
        return;
      }
      const store = getClassroomAppStore();
      const state = store && store.state;
      const ready = !!(
        state &&
        state.userInfo &&
        state.userInfo.userId &&
        state.selectedSubject &&
        state.selectedSubject.id &&
        state.selectClass &&
        state.selectClass.classId &&
        state.cacheInitFinish
      );
      if (ready) {
        classroomMemoryInitTimer = null;
        tries = 0;
        waitPageClassroomReady();
        return;
      }
      tries += 1;
      if (tries >= CLASSROOM_MEMORY_WAIT_MAX_TRIES) {
        cancelClassroomMemorySync();
        return;
      }
      classroomMemoryInitTimer = setTimeout(tryStart, CLASSROOM_MEMORY_WAIT_INTERVAL);
    };

    tryStart();
  }

  // 解析授课资源预览页地址中的 groupId、classId、subjectId、roomId
  function readTeachResourcePreviewParams() {
    const result = { groupId: '', classId: '', subjectId: '', roomId: '' };
    const parseQuery = query => {
      if (!query) return;
      try {
        const params = new URLSearchParams(query.replace(/^[?#]/, ''));
        for (const key of CLASSROOM_MEMORY_PREVIEW_PARAMS) {
          if (!result[key]) {
            const value = params.get(key);
            if (value !== null && value !== undefined) result[key] = String(value).trim();
          }
        }
      } catch (error) {
        /* 单个查询串解析失败时继续尝试其他来源 */
      }
    };
    const hash = location.hash || '';
    const mark = hash.indexOf('?');
    if (mark !== -1) parseQuery(hash.slice(mark + 1));
    if (location.search) parseQuery(location.search);
    return result;
  }

  // 根据记忆参数生成新的授课资源预览页地址，保留其他查询参数与路由路径
  function buildTeachResourceUrlWithMemory(memory) {
    const url = new URL(location.href);
    const updates = {
      groupId: memory.groupId,
      classId: memory.classId,
      subjectId: memory.subjectId,
      roomId: memory.roomId
    };
    const applyToParams = params => {
      for (const key of CLASSROOM_MEMORY_PREVIEW_PARAMS) params.set(key, updates[key]);
    };

    // 若普通查询串中也存在相关参数，仅替换已存在的键，不额外新增
    if (url.search && url.search.length > 1) {
      try {
        const searchParams = new URLSearchParams(url.search.slice(1));
        let changed = false;
        for (const key of CLASSROOM_MEMORY_PREVIEW_PARAMS) {
          if (searchParams.has(key) && searchParams.get(key) !== updates[key]) {
            searchParams.set(key, updates[key]);
            changed = true;
          }
        }
        if (changed) url.search = '?' + searchParams.toString();
      } catch (error) {
        /* 忽略查询串改写失败 */
      }
    }

    const hash = url.hash || '';
    const mark = hash.indexOf('?');
    if (mark !== -1) {
      const routePart = hash.slice(0, mark);
      const hashParams = new URLSearchParams(hash.slice(mark + 1));
      applyToParams(hashParams);
      url.hash = routePart + '?' + hashParams.toString();
    } else {
      const routePart = hash || '#/preview';
      const hashParams = new URLSearchParams();
      applyToParams(hashParams);
      url.hash = routePart + '?' + hashParams.toString();
    }
    return url.href;
  }

  // 授课资源预览页：参数与记忆不一致时立即重定向到记忆参数对应的地址
  function maybeRedirectTeachResourcePreview() {
    if (teachResourceRedirecting) return;
    if (!hasClassroomMemoryConfig() || !isBrushPreviewPage()) return;
    // 临时修改状态下禁止按记忆参数重定向，直接使用当前临时设置参数上课
    if (readClassroomStartBypass() || readClassroomTempOverride()) return;

    const memory = readClassroomMemorySnapshot();
    if (!memory) return;

    const currentParams = readTeachResourcePreviewParams();
    const mismatch = CLASSROOM_MEMORY_PREVIEW_PARAMS.some(
      key => normalizeClassroomMemoryValue(currentParams[key]) !== memory[key]
    );
    if (!mismatch) return;

    try {
      const nextUrl = buildTeachResourceUrlWithMemory(memory);
      if (nextUrl === location.href) return;
      teachResourceRedirecting = true;
      try {
        location.replace(nextUrl);
      } catch (error) {
        location.href = nextUrl;
      }
    } catch (error) {
      teachResourceRedirecting = false;
    }
  }

  function initTeachResourceMemoryRedirect() {
    maybeRedirectTeachResourcePreview();
    window.addEventListener('hashchange', () => {
      teachResourceRedirecting = false;
      maybeRedirectTeachResourcePreview();
    });
  }

  // 课堂主页：每次进入 #/main 时等待页面状态就绪并静默同步为记忆状态
  function initClassroomMemoryRoute() {
    const isClassroomPage =
      (location.hostname === 'ppc.17zuoye.com' || location.hostname === 'ketang.17zuoye.com') &&
      location.pathname === '/view/classroom.html';
    if (!isClassroomPage) return;
    if (isClassroomMainPage()) {
      // 进入课堂主页时清理上一次临时修改标记，并按记忆配置重新同步
      clearClassroomTempOverride();
      clearClassroomStartBypass();
      scheduleClassroomMemorySync();
    }
    window.addEventListener('hashchange', () => {
      cancelClassroomMemorySync();
      if (isClassroomMainPage()) {
        clearClassroomTempOverride();
        clearClassroomStartBypass();
        scheduleClassroomMemorySync();
      }
    });
  }

  // 清除脚本中保存的学科、班级、教室记忆配置及相关临时标记
  function clearClassroomMemoryConfig() {
    try {
      writeValue(CLASSROOM_MEMORY_DATA_KEY, '');
    } catch (error) {
      /* 忽略存储异常 */
    }
    CLASSROOM_MEMORY_LEGACY_KEYS.forEach(key => {
      try {
        writeValue(key, '');
      } catch (error) {
        /* 忽略旧键清理异常 */
      }
    });
    clearClassroomTempOverride();
    clearClassroomStartBypass();
    firstMemoryRecordedSelection = null;
    cancelClassroomMemorySync();
    scheduleDialogMemoryUiSync();
  }

  /* ---------------- 对话框「记忆当前设置」控件与临时修改状态 ---------------- */

  let classroomTempOverrideState = null;
  let classroomStartBypassState = null;
  let memoryDialogActiveEl = null;
  let memoryDialogChecked = false;
  let firstMemoryRecordedSelection = null;
  let pendingDialogConfirm = null;
  // 已点击「清除设置」但尚未点击对话框确定按钮的待清除 UI 状态
  let pendingClearMemoryUi = false;
  let memoryDialogObserver = null;
  let memoryDialogSyncTimer = null;
  let memoryStoreUnsub = null;
  let memoryStoreWatchTimer = null;
  let memoryDialogInitialized = false;

  // 读取当前有效的临时修改标记（模块内存或脚本持久化存储）
  function readClassroomTempOverride() {
    try {
      const now = Date.now();
      if (classroomTempOverrideState && classroomTempOverrideState.active) {
        if (now - classroomTempOverrideState.ts <= CLASSROOM_TEMP_MARK_TTL) return classroomTempOverrideState;
        classroomTempOverrideState = null;
      }
      const raw = readValue(CLASSROOM_TEMP_OVERRIDE_KEY, '');
      if (!raw) return null;
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!data || !data.active) return null;
      if (now - Number(data.ts || 0) > CLASSROOM_TEMP_MARK_TTL) return null;
      if (!data.subjectId || !data.classId || !data.groupId || !data.roomId) return null;
      classroomTempOverrideState = data;
      return data;
    } catch (error) {
      return null;
    }
  }

  function setClassroomTempOverride(snapshot) {
    try {
      const data = {
        active: true,
        subjectId: snapshot.subjectId,
        classId: snapshot.classId,
        groupId: snapshot.groupId,
        roomId: snapshot.roomId,
        ts: Date.now()
      };
      classroomTempOverrideState = data;
      writeValue(CLASSROOM_TEMP_OVERRIDE_KEY, JSON.stringify(data));
    } catch (error) {
      /* 忽略存储异常 */
    }
  }

  function clearClassroomTempOverride() {
    classroomTempOverrideState = null;
    try {
      writeValue(CLASSROOM_TEMP_OVERRIDE_KEY, '');
    } catch (error) {
      /* 忽略存储异常 */
    }
  }

  // 读取开始上课临时参数跳过重定向标记
  function readClassroomStartBypass() {
    try {
      const now = Date.now();
      if (classroomStartBypassState && classroomStartBypassState.active) {
        if (now - classroomStartBypassState.ts <= CLASSROOM_TEMP_MARK_TTL) return classroomStartBypassState;
        classroomStartBypassState = null;
      }
      const raw = readValue(CLASSROOM_START_BYPASS_KEY, '');
      if (!raw) return null;
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!data || !data.active) return null;
      if (now - Number(data.ts || 0) > CLASSROOM_TEMP_MARK_TTL) return null;
      if (!data.subjectId || !data.classId || !data.groupId || !data.roomId) return null;
      classroomStartBypassState = data;
      return data;
    } catch (error) {
      return null;
    }
  }

  function setClassroomStartBypass(snapshot) {
    try {
      const data = {
        active: true,
        subjectId: snapshot.subjectId,
        classId: snapshot.classId,
        groupId: snapshot.groupId,
        roomId: snapshot.roomId,
        ts: Date.now()
      };
      classroomStartBypassState = data;
      writeValue(CLASSROOM_START_BYPASS_KEY, JSON.stringify(data));
    } catch (error) {
      /* 忽略存储异常 */
    }
  }

  function clearClassroomStartBypass() {
    classroomStartBypassState = null;
    try {
      writeValue(CLASSROOM_START_BYPASS_KEY, '');
    } catch (error) {
      /* 忽略存储异常 */
    }
  }

  // 首次勾选后的确认警告是否已经确认过（清除设置不会重置该标记）
  function readMemoryWarningConfirmed() {
    return readValue(CLASSROOM_MEMORY_CONFIRM_KEY, false) === true;
  }

  function markMemoryWarningConfirmed() {
    try {
      writeValue(CLASSROOM_MEMORY_CONFIRM_KEY, true);
    } catch (error) {
      /* 忽略存储异常 */
    }
  }

  // 记录当前对话框已选择的学科、班级、教室状态（首次勾选记忆选项时自动调用）
  function readDialogSelectionLabels(dialog) {
    try {
      if (!dialog) return null;
      const getActiveLabel = selector => {
        const item = dialog.querySelector(selector + ' .item.active');
        return item ? getDialogItemLabel(item) : '';
      };
      return {
        subjectName: getActiveLabel('.subject-box'),
        className: getActiveLabel('.grade-box'),
        roomName: getActiveLabel('.classroom-box')
      };
    } catch (error) {
      return null;
    }
  }

  // 在对话框 foot-message 下方插入记忆复选框与清除设置超链接
  function createDialogMemoryRow() {
    const row = document.createElement('div');
    row.className = 'mzy-memory-setting-row';
    row.setAttribute(CLASSROOM_MEMORY_ROW_ATTR, '1');
    row.style.cssText =
      'display:flex;align-items:center;justify-content:flex-start;gap:12px;margin-top:4px;' +
      'font-size:18px;line-height:24px;color:#666;width:100%;box-sizing:border-box;';

    const label = document.createElement('label');
    label.style.cssText =
      'display:inline-flex;align-items:center;gap:6px;margin:0;font-size:18px;line-height:24px;color:#666;cursor:pointer;user-select:none;';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.setAttribute(CLASSROOM_MEMORY_CHECKBOX_ATTR, '1');
    checkbox.style.cssText =
      'width:16px;height:16px;margin:0;padding:0;accent-color:#386bff;cursor:pointer;';
    checkbox.addEventListener('change', () => {
      memoryDialogChecked = !!checkbox.checked;
      // 首次勾选记忆选项时，自动记录当前已选择的学科、班级、教室配置状态
      if (memoryDialogChecked && !readMemoryWarningConfirmed()) {
        firstMemoryRecordedSelection = readDialogSelectionLabels(
          document.querySelector(CLASSROOM_MEMORY_DIALOG_SELECTOR)
        );
      }
    });
    const labelText = document.createElement('span');
    labelText.textContent = CLASSROOM_MEMORY_CHECKBOX_LABEL;
    labelText.style.cssText = 'font-size:18px;line-height:24px;';
    label.append(checkbox, labelText);

    const clearLink = document.createElement('a');
    clearLink.setAttribute(CLASSROOM_MEMORY_CLEAR_ATTR, '1');
    clearLink.href = 'javascript:void(0);';
    clearLink.textContent = CLASSROOM_MEMORY_CLEAR_LABEL;
    clearLink.style.cssText =
      'display:none;color:#386bff;font-size:18px;line-height:24px;text-decoration:none;cursor:pointer;white-space:nowrap;text-align:left;margin-left:0;';
    clearLink.addEventListener('mouseenter', () => {
      clearLink.style.color = '#2456d6';
    });
    clearLink.addEventListener('mouseleave', () => {
      clearLink.style.color = '#386bff';
    });

    row.append(label, clearLink);
    return row;
  }

  // 获取对话框选项文本（排除默认教室/上次选择/记忆角标等标签）
  function getDialogItemLabel(item) {
    try {
      const clone = item.cloneNode(true);
      clone.querySelectorAll('.tag, [' + CLASSROOM_MEMORY_BADGE_ATTR + ']').forEach(node => node.remove());
      return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    } catch (error) {
      return '';
    }
  }

  // 创建与「默认教室」样式完全一致的「记忆」角标
  function createMemoryBadge(item, dialog) {
    const template = dialog.querySelector('.classroom-box .tag:not([' + CLASSROOM_MEMORY_BADGE_ATTR + '])');
    let badge;
    let inner;
    if (template) {
      badge = template.cloneNode(true);
      badge.removeAttribute(CLASSROOM_MEMORY_BADGE_ATTR);
      inner = badge.querySelector('span');
      if (!inner) {
        inner = document.createElement('span');
        badge.appendChild(inner);
      }
    } else {
      badge = document.createElement('span');
      badge.className = 'tag';
      inner = document.createElement('span');
      badge.appendChild(inner);
      // 复制 scoped 样式属性，确保页面样式命中
      const scopeAttrs = Array.from(item.attributes).filter(attr => attr.name.indexOf('data-v-') === 0);
      scopeAttrs.forEach(attr => {
        badge.setAttribute(attr.name, attr.value);
        inner.setAttribute(attr.name, attr.value);
      });
    }
    inner.textContent = CLASSROOM_MEMORY_BADGE_LABEL;
    badge.setAttribute(CLASSROOM_MEMORY_BADGE_ATTR, '1');
    // 记忆角标：宽度自适应、内容居中，固定在按钮右上角，消除克隆默认角标固定宽度带来的空白
    badge.style.cssText +=
      ';width:auto;min-width:0;max-width:none;padding:0 5px;height:16px;line-height:16px;' +
      'top:0;right:0;bottom:auto;left:auto;display:flex;align-items:center;justify-content:center;' +
      'border-radius:0 10px 0 6px;background:rgba(0,0,0,0.04);color:#386bff;box-sizing:border-box;';
    inner.style.cssText +=
      ';width:auto;height:auto;margin:0;padding:0;transform:scale(0.8333);transform-origin:center;' +
      'font-size:12px;line-height:16px;color:#999;white-space:nowrap;display:block;';
    return badge;
  }

  // 避免「记忆」角标与默认教室/上次选择等既有角标重叠：将既有角标依次向左排开
  function layoutMemoryBadgeWithExistingTags(item, memoryBadge) {
    try {
      const tags = Array.from(item.querySelectorAll('.tag:not([' + CLASSROOM_MEMORY_BADGE_ATTR + '])'));
      if (!memoryBadge) {
        tags.forEach(tag => {
          tag.style.right = '';
        });
        return;
      }
      const memoryWidth = memoryBadge.offsetWidth || 32;
      let offset = memoryWidth + 2;
      tags.forEach(tag => {
        tag.style.right = offset + 'px';
        offset += (tag.offsetWidth || 48) + 2;
      });
    } catch (error) {
      /* 忽略角标布局异常 */
    }
  }

  // 同步对话框内「记忆」角标
  function syncDialogMemoryBadges(dialog, config) {
    // 班级选项文本为「年级名 + 班级名」，兼容保存值仅含班级名的情况
    const classNames = [];
    if (config && config.className) {
      classNames.push(config.className);
      const gradeName = config.gradeName || (config.actClass && config.actClass.gradeName) || '';
      if (gradeName) classNames.push(gradeName + config.className);
    }
    const groups = [
      { selector: '.subject-box .item', names: config && config.subjectName ? [config.subjectName] : [] },
      { selector: '.grade-box .item', names: classNames },
      { selector: '.classroom-box .item', names: config && config.roomName ? [config.roomName] : [] }
    ];
    groups.forEach(group => {
      dialog.querySelectorAll(group.selector).forEach(item => {
        const existing = item.querySelector('[' + CLASSROOM_MEMORY_BADGE_ATTR + ']');
        const label = getDialogItemLabel(item);
        const shouldShow = group.names.length > 0 && group.names.indexOf(label) !== -1;
        if (shouldShow && !existing) {
          const badge = createMemoryBadge(item, dialog);
          item.appendChild(badge);
          item.setAttribute(CLASSROOM_MEMORY_STATE_ATTR, '1');
          layoutMemoryBadgeWithExistingTags(item, badge);
        } else if (!shouldShow) {
          if (existing) existing.remove();
          item.removeAttribute(CLASSROOM_MEMORY_STATE_ATTR);
          layoutMemoryBadgeWithExistingTags(item, null);
        } else if (existing) {
          item.setAttribute(CLASSROOM_MEMORY_STATE_ATTR, '1');
          layoutMemoryBadgeWithExistingTags(item, existing);
        }
      });
    });
  }

  // 同步对话框内记忆控件、清除链接显示状态与记忆角标
  function syncDialogMemoryUi() {
    try {
      const dialog = document.querySelector(CLASSROOM_MEMORY_DIALOG_SELECTOR);
      if (!dialog) {
        if (memoryDialogActiveEl) {
          memoryDialogActiveEl = null;
          memoryDialogChecked = false;
          pendingDialogConfirm = null;
          pendingClearMemoryUi = false;
        }
        return;
      }
      if (dialog !== memoryDialogActiveEl) {
        memoryDialogActiveEl = dialog;
        memoryDialogChecked = false;
        pendingDialogConfirm = null;
        pendingClearMemoryUi = false;
      }

      const config = readClassroomMemorySnapshot();
      const footMessage = dialog.querySelector('.foot-message');
      if (footMessage) {
        let row = dialog.querySelector('[' + CLASSROOM_MEMORY_ROW_ATTR + ']');
        if (!row) {
          row = createDialogMemoryRow();
          footMessage.insertAdjacentElement('afterend', row);
        } else if (row.previousElementSibling !== footMessage) {
          footMessage.insertAdjacentElement('afterend', row);
        }
        const checkbox = row.querySelector('[' + CLASSROOM_MEMORY_CHECKBOX_ATTR + ']');
        if (checkbox) checkbox.checked = memoryDialogChecked;
        const clearLink = row.querySelector('[' + CLASSROOM_MEMORY_CLEAR_ATTR + ']');
        if (clearLink) {
          clearLink.style.display = config ? 'inline-block' : 'none';
          clearLink.setAttribute('aria-hidden', config ? 'false' : 'true');
        }
      }
      // 已点击清除设置但未确认前，仅清除角标与记忆边框等 UI 状态，不删除持久化配置
      syncDialogMemoryBadges(dialog, pendingClearMemoryUi ? null : config);
    } catch (error) {
      /* 忽略对话框 DOM 同步异常 */
    }
  }

  function scheduleDialogMemoryUiSync() {
    if (memoryDialogSyncTimer !== null) return;
    memoryDialogSyncTimer = setTimeout(() => {
      memoryDialogSyncTimer = null;
      syncDialogMemoryUi();
    }, CLASSROOM_MEMORY_UI_DEBOUNCE);
  }

  // 处理对话框确认后的 Vuex 状态提交，写入记忆配置或标记临时修改状态
  function handleClassroomMemoryStoreMutation(mutation) {
    if (!mutation || mutation.type !== 'SET_SUB_GRAD_CLASS_ACT') return;
    const pending = pendingDialogConfirm;
    if (!pending) return;
    pendingDialogConfirm = null;
    if (pending.suppressSave) return;

    const snapshot = readCurrentClassroomState();
    if (!snapshot) return;

    if (pending.checked) {
      writeClassroomMemorySnapshot(snapshot);
      // 首次勾选后已在 confirm 对话框中确认，记录已确认标记；清除设置不会重置该标记
      if (pending.firstConfirmApproved) markMemoryWarningConfirmed();
      firstMemoryRecordedSelection = null;
      clearClassroomTempOverride();
      clearClassroomStartBypass();
    } else {
      const saved = readClassroomMemorySnapshot();
      if (saved && !isClassroomStateMatched(snapshot, saved)) {
        setClassroomTempOverride(snapshot);
        clearClassroomStartBypass();
      } else {
        clearClassroomTempOverride();
        clearClassroomStartBypass();
      }
    }
    scheduleDialogMemoryUiSync();
  }

  function ensureClassroomMemoryStoreWatcher() {
    if (memoryStoreUnsub) return;
    const store = getClassroomAppStore();
    if (!store || typeof store.subscribe !== 'function') {
      if (memoryStoreWatchTimer === null) {
        memoryStoreWatchTimer = setTimeout(() => {
          memoryStoreWatchTimer = null;
          ensureClassroomMemoryStoreWatcher();
        }, CLASSROOM_MEMORY_WAIT_INTERVAL);
      }
      return;
    }
    memoryStoreUnsub = store.subscribe(mutation => {
      handleClassroomMemoryStoreMutation(mutation);
    });
  }

  // 点击事件捕获：处理确认保存、清除设置、临时状态下开始上课跳过重定向
  function handleClassroomMemoryDocumentClick(event) {
    try {
      const target = event.target;
      if (!target || typeof target.closest !== 'function') return;

      // 点击切换学科/班级按钮时重置复选框状态，保证每次打开对话框默认未勾选
      if (target.closest('.change-sub-grade-btn')) {
        memoryDialogChecked = false;
        pendingDialogConfirm = null;
        pendingClearMemoryUi = false;
        memoryDialogActiveEl = null;
        scheduleDialogMemoryUiSync();
        return;
      }

      const dialog = target.closest(CLASSROOM_MEMORY_DIALOG_SELECTOR);
      if (dialog) {
        const clearLink = target.closest('[' + CLASSROOM_MEMORY_CLEAR_ATTR + ']');
        if (clearLink && dialog.contains(clearLink)) {
          event.preventDefault();
          event.stopPropagation();
          pendingDialogConfirm = null;
          // 单击清除设置仅更新 UI（移除记忆角标、恢复默认边框），待点击确定按钮后再清除存储
          pendingClearMemoryUi = true;
          syncDialogMemoryUi();
          return;
        }
        if (target.closest('.el-dialog__headerbtn') || target.closest('.btn-cancel')) {
          memoryDialogChecked = false;
          pendingDialogConfirm = null;
          pendingClearMemoryUi = false;
          memoryDialogActiveEl = null;
        }
        const confirmBtn = target.closest('.confirm-btn');
        if (confirmBtn && dialog.contains(confirmBtn)) {
          if (confirmBtn.classList.contains('disabled')) return;
          // 已点击清除设置后再点击确定：执行完整清除流程，本次不再保存记忆配置
          if (pendingClearMemoryUi) {
            pendingClearMemoryUi = false;
            pendingDialogConfirm = {
              checked: false,
              suppressSave: true,
              firstConfirmApproved: false,
              ts: Date.now()
            };
            clearClassroomMemoryConfig();
            syncDialogMemoryUi();
            ensureClassroomMemoryStoreWatcher();
            return;
          }
          const checkbox = dialog.querySelector('[' + CLASSROOM_MEMORY_CHECKBOX_ATTR + ']');
          const checked = !!(checkbox && checkbox.checked);
          let pending = {
            checked,
            suppressSave: false,
            firstConfirmApproved: false,
            ts: Date.now()
          };
          // 首次勾选记忆选项后点击确定：弹出原生 confirm 确认警告
          if (checked && !readMemoryWarningConfirmed()) {
            let confirmed = false;
            try {
              const win = pageWindow();
              const confirmFn =
                win && typeof win.confirm === 'function'
                  ? win.confirm.bind(win)
                  : typeof confirm === 'function'
                    ? confirm
                    : null;
              if (confirmFn) confirmed = confirmFn(CLASSROOM_MEMORY_WARNING_TEXT) === true;
            } catch (error) {
              confirmed = false;
            }
            if (!confirmed) {
              // 用户取消确认：不保存记忆配置，但继续执行页面原有确定流程
              pending = {
                checked: false,
                suppressSave: true,
                firstConfirmApproved: false,
                ts: Date.now()
              };
            } else {
              pending.firstConfirmApproved = true;
              pending.recordedSelection = firstMemoryRecordedSelection;
            }
          }
          pendingDialogConfirm = pending;
          ensureClassroomMemoryStoreWatcher();
        }
        return;
      }

      // 临时修改状态下点击「开始上课」：拦截并跳过记忆参数重定向，使用当前临时设置参数上课
      if (!isClassroomMainPage()) return;
      const startBtn = target.closest('.resource-list-box .operation-btns .enter, .practice-items .operation-btns .enter');
      if (!startBtn) return;
      if (!hasClassroomMemoryConfig() || !readClassroomTempOverride()) return;
      const current = readCurrentClassroomState();
      if (!current) return;
      setClassroomStartBypass(current);
    } catch (error) {
      /* 忽略点击处理异常，避免影响页面原有逻辑 */
    }
  }

  function isMemoryUiAddedNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (
      node.matches &&
      (node.matches('[' + CLASSROOM_MEMORY_ROW_ATTR + ']') || node.matches('[' + CLASSROOM_MEMORY_BADGE_ATTR + ']'))
    ) {
      return true;
    }
    return !!(
      node.closest &&
      (node.closest('[' + CLASSROOM_MEMORY_ROW_ATTR + ']') || node.closest('[' + CLASSROOM_MEMORY_BADGE_ATTR + ']'))
    );
  }

  function isMemoryUiOnlyMutation(record) {
    try {
      if (!record || record.type !== 'childList') return false;
      if (record.target && record.target.closest && record.target.closest('[' + CLASSROOM_MEMORY_ROW_ATTR + ']')) {
        return true;
      }
      const added = Array.from(record.addedNodes || []);
      if (!added.length) return false;
      return added.every(isMemoryUiAddedNode);
    } catch (error) {
      return false;
    }
  }

  // 初始化对话框记忆控件：监听 DOM 变化并绑定捕获点击事件
  function initClassroomMemoryDialog() {
    if (memoryDialogInitialized) return;
    const isClassroomPage =
      (location.hostname === 'ppc.17zuoye.com' || location.hostname === 'ketang.17zuoye.com') &&
      location.pathname === '/view/classroom.html';
    if (!isClassroomPage) return;
    memoryDialogInitialized = true;

    // 对话框内 selected-item 字号统一为 18px；仅处于「记忆」状态的 item 使用 1px solid #386bff 边框
    try {
      let style = document.getElementById('mzy-memory-dialog-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'mzy-memory-dialog-style';
        (document.head || document.documentElement).appendChild(style);
      }
      style.textContent =
        '.el-dialog.bg-panel-dialog .foot-message .selected-item { font-size: 18px !important; line-height: 24px !important; }\n' +
        '.el-dialog.bg-panel-dialog .subject-box .item[' + CLASSROOM_MEMORY_STATE_ATTR + '="1"],\n' +
        '.el-dialog.bg-panel-dialog .grade-box .item[' + CLASSROOM_MEMORY_STATE_ATTR + '="1"],\n' +
        '.el-dialog.bg-panel-dialog .classroom-box .item[' + CLASSROOM_MEMORY_STATE_ATTR + '="1"] {\n' +
        '  border: 1px solid #386bff !important;\n' +
        '  box-sizing: border-box !important;\n' +
        '}';
    } catch (error) {
      /* 忽略样式注入异常 */
    }

    document.addEventListener('click', handleClassroomMemoryDocumentClick, true);
    ensureClassroomMemoryStoreWatcher();
    syncDialogMemoryUi();

    try {
      memoryDialogObserver = new MutationObserver(records => {
        let shouldSync = false;
        for (const record of records) {
          if (isMemoryUiOnlyMutation(record)) continue;
          shouldSync = true;
          break;
        }
        if (shouldSync) scheduleDialogMemoryUiSync();
      });
      memoryDialogObserver.observe(document.documentElement, { childList: true, subtree: true });
    } catch (error) {
      /* 忽略观察器异常 */
    }
  }

  /* ---------------- 课堂主页 / 授课页面搜索框样式增强（无配置项，始终启用） ---------------- */

  // 作用于课堂主页面搜索框，以及授课页面 div.teach-list 下 div.search.search-container 搜索框：
  // 搜索输入框 placeholder 改为「搜索授课资源」，
  // 搜索图标替换为 20x20、颜色 #386bff、笔画 2px（viewBox 24 下 stroke-width 2.4）的 SVG（base64 内联），
  // 笔画粗细与相邻的 .btn-record 图标（20x20 画布、2px 笔画）保持一致；只改样式不触碰原有按钮事件
  const SEARCH_BOX_PLACEHOLDER = '搜索授课资源';
  const SEARCH_TEACH_CONTAINER_SELECTOR = 'div.teach-list div.search.search-container';
  const SEARCH_ICON_SRC =
    'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PScwIDAgMjQgMjQnIGRpc3BsYXk9J2lubGluZS1ibG9jaycgdmVydGljYWwtYWxpZ249J21pZGRsZScgd2lkdGg9JzIwJyBoZWlnaHQ9JzIwJyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnPjxwYXRoIGZpbGw9J25vbmUnIHN0cm9rZT0nIzM4NmJmZicgc3Ryb2tlLWxpbmVjYXA9J3JvdW5kJyBzdHJva2UtbGluZWpvaW49J3JvdW5kJyBzdHJva2Utd2lkdGg9JzMnIGQ9J00zIDEwYTcgNyAwIDEgMCAxNCAwYTcgNyAwIDEgMC0xNCAwbTE4IDExbC02LTYnLz48L3N2Zz4=';
  const SEARCH_BOX_SYNC_DELAY = 300;
  const SEARCH_ALIGN_STYLE_ID = 'mzy-classroom-search-align-style';
  // 视觉中心校准：三个按钮的盒模型已由 flex 居中，但图标内部笔画的重心不同
  // （按 20px 画布 alpha 质心测量：btn-search 偏上约 0.44px，btn-record 偏下约 0.34px，btn-clear 居中），
  // 用亚像素位移把三者视觉中心对齐到同一水平线
  const SEARCH_ALIGN_CSS =
    'div.search { display: flex !important; align-items: center !important; }\n' +
    'div.search > img.btn-clear,\n' +
    'div.search > img.btn-record,\n' +
    'div.search > img.btn-search {\n' +
    '  align-self: center !important;\n' +
    '  vertical-align: middle !important;\n' +
    '}\n' +
    'div.search > img.btn-search { transform: translateY(0.35px) !important; }\n' +
    'div.search > img.btn-record { transform: translateY(-0.4px) !important; }';

  let searchBoxSyncTimer = null;
  let searchBoxObserver = null;

  function ensureClassroomSearchAlignStyle() {
    try {
      let style = document.getElementById(SEARCH_ALIGN_STYLE_ID);
      if (!style) {
        style = document.createElement('style');
        style.id = SEARCH_ALIGN_STYLE_ID;
        (document.head || document.documentElement).appendChild(style);
      }
      if (style.textContent !== SEARCH_ALIGN_CSS) style.textContent = SEARCH_ALIGN_CSS;
    } catch (error) {
      /* 忽略样式注入异常 */
    }
  }

  function applySearchBoxEnhance(root) {
    if (!root || !root.querySelectorAll) return;
    const inputs = root.querySelectorAll('input.edit-area, .edit-area input');
    for (let i = 0; i < inputs.length; i += 1) {
      if (inputs[i].getAttribute('placeholder') !== SEARCH_BOX_PLACEHOLDER) {
        inputs[i].setAttribute('placeholder', SEARCH_BOX_PLACEHOLDER);
      }
    }
    const icons = root.querySelectorAll('img.btn-search, .btn-search img');
    for (let i = 0; i < icons.length; i += 1) {
      if (icons[i].getAttribute('src') !== SEARCH_ICON_SRC) {
        icons[i].setAttribute('src', SEARCH_ICON_SRC);
      }
    }
  }

  function syncClassroomSearchBox() {
    try {
      const onClassroomMain = isClassroomMainPage();
      const onTeachPage = isTeachResourcePage();
      if (!onClassroomMain && !onTeachPage) return;
      ensureClassroomSearchAlignStyle();

      if (onClassroomMain) {
        applySearchBoxEnhance(document);
      }
      if (onTeachPage) {
        // 授课页面：仅同步 div.teach-list 下 div.search.search-container 内的搜索框
        const containers = document.querySelectorAll(SEARCH_TEACH_CONTAINER_SELECTOR);
        for (let i = 0; i < containers.length; i += 1) {
          applySearchBoxEnhance(containers[i]);
        }
      }
    } catch (error) {
      /* 忽略 DOM 同步异常 */
    }
  }

  function scheduleClassroomSearchBoxSync() {
    if (searchBoxSyncTimer !== null) return;
    searchBoxSyncTimer = setTimeout(() => {
      searchBoxSyncTimer = null;
      syncClassroomSearchBox();
    }, SEARCH_BOX_SYNC_DELAY);
  }

  function initClassroomSearchBoxStyle() {
    if (searchBoxObserver) return;
    const isClassroomPage =
      (location.hostname === 'ppc.17zuoye.com' || location.hostname === 'ketang.17zuoye.com') &&
      location.pathname === '/view/classroom.html';
    // 授课页面（含授课资源抽屉内的搜索框）同样启用
    if (!isClassroomPage && !isTeachResourcePage()) return;

    syncClassroomSearchBox();
    window.addEventListener('hashchange', scheduleClassroomSearchBoxSync);
    searchBoxObserver = new MutationObserver(records => {
      let touched = false;
      for (const record of records) {
        if (record.type === 'attributes') {
          const target = record.target;
          if (!target || target.nodeType !== 1 || !target.matches) continue;
          if (
            (record.attributeName === 'placeholder' && target.matches('input.edit-area')) ||
            (record.attributeName === 'src' && target.matches('img.btn-search'))
          ) {
            touched = true;
            break;
          }
          continue;
        }
        if (record.addedNodes && record.addedNodes.length) {
          touched = true;
          break;
        }
      }
      if (touched) scheduleClassroomSearchBoxSync();
    });
    searchBoxObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['placeholder', 'src']
    });
  }

  /* ---------------- 设置面板开关 ---------------- */

  let exitMenuId = null;
  let aiMenuId = null;
  let unloadMenuId = null;
  let rewardMenuId = null;
  let homeworkBadgeMenuId = null;
  let wpsHelperMenuId = null;
  let brushMenuId = null;
  let whiteboardMenuId = null;
  let whiteboardModeMenuId = null;
  let openTeachNewTabMenuId = null;
  let autoFullscreenMenuId = null;
  let resourceExpandMenuId = null;
  let accountExitMenuId = null;
  let exitRedirectMenuId = null;
  let globalHeaderMenuId = null;
  let classroomHeaderMenuId = null;
  let teachPageHeaderMenuId = null;

  function unregisterMenu(id) {
    if (id !== null && typeof GM_unregisterMenuCommand === 'function') GM_unregisterMenuCommand(id);
  }

  function registerMenu(name, onClick) {
    return typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand(name, onClick) : null;
  }

  function refreshMenu() {
    if (typeof GM_registerMenuCommand !== 'function') return;

    unregisterMenu(exitMenuId);
    unregisterMenu(aiMenuId);
    unregisterMenu(unloadMenuId);
    unregisterMenu(rewardMenuId);
    unregisterMenu(homeworkBadgeMenuId);
    unregisterMenu(wpsHelperMenuId);
    unregisterMenu(brushMenuId);
    unregisterMenu(whiteboardMenuId);
    unregisterMenu(whiteboardModeMenuId);
    unregisterMenu(openTeachNewTabMenuId);
    unregisterMenu(autoFullscreenMenuId);
    unregisterMenu(resourceExpandMenuId);
    unregisterMenu(accountExitMenuId);
    unregisterMenu(exitRedirectMenuId);
    unregisterMenu(globalHeaderMenuId);
    unregisterMenu(classroomHeaderMenuId);
    unregisterMenu(teachPageHeaderMenuId);

    /* 【全局】 */
    globalHeaderMenuId = registerMenu('【全局】', () => {});

    aiMenuId = registerMenu(AI_SETTING_LABEL + '：' + (readValue(AI_SETTING_KEY, DEFAULT_HIDE_AI_BUTTON) ? '隐藏' : '显示'), () => {
      writeValue(AI_SETTING_KEY, !readValue(AI_SETTING_KEY, DEFAULT_HIDE_AI_BUTTON));
      syncAiChatButton();
      syncInteractionBotHide();
      refreshMenu();
    });

    accountExitMenuId = registerMenu(ACCOUNT_EXIT_SETTING_LABEL + '：' + (readAccountExitSetting() ? '显示' : '隐藏'), () => {
      writeValue(ACCOUNT_EXIT_SETTING_KEY, !readAccountExitSetting());
      syncAccountExitButton();
      refreshMenu();
    });

    exitRedirectMenuId = registerMenu(EXIT_REDIRECT_SETTING_LABEL + '：' + (readExitRedirectUrl() ? '转到自定义 Url' : '退出账户'), configureExitRedirectUrl);

    /* 【互动课堂】 */
    classroomHeaderMenuId = registerMenu('【互动课堂】', () => {});

    // 在新标签页中打开授课页面：禁用后课堂主页改为当前标签页跳转
    openTeachNewTabMenuId = registerMenu(OPEN_TEACH_NEW_TAB_SETTING_LABEL + '：' + (readOpenTeachInNewTab() ? '启用' : '禁用'), () => {
      writeValue(OPEN_TEACH_NEW_TAB_SETTING_KEY, !readOpenTeachInNewTab());
      refreshMenu();
    });

    /* 【授课页面】 */
    teachPageHeaderMenuId = registerMenu('【授课页面】', () => {});

    exitMenuId = registerMenu(EXIT_SETTING_LABEL + '：' + (readExitSetting() ? '显示' : '隐藏'), () => {
      writeValue(EXIT_SETTING_KEY, !readExitSetting());
      refreshMenu();
    });

    // 奖励相关功能：切换后立即隐藏 / 恢复奖励按钮并同步「关闭」按钮，无需刷新页面
    rewardMenuId = registerMenu(REWARD_SETTING_LABEL + '：' + (readRewardSetting() ? '启用' : '禁用'), () => {
      writeValue(REWARD_SETTING_KEY, !readRewardSetting());
      syncRewardButton();
      refreshMenu();
    });

    // 作业讲评提示：默认隐藏，切换后立即生效无需刷新页面
    homeworkBadgeMenuId = registerMenu(HOMEWORK_BADGE_SETTING_LABEL + '：' + (readHideHomeworkBadge() ? '隐藏' : '显示'), () => {
      writeValue(HOMEWORK_BADGE_SETTING_KEY, !readHideHomeworkBadge());
      syncHomeworkBadge();
      refreshMenu();
    });

    // WPS 帮助按钮：切换后立即通知内嵌的 WPS 播放器，无需刷新页面
    wpsHelperMenuId = registerMenu(WPS_HELPER_SETTING_LABEL + '：' + (readWpsHelperSetting() ? '显示' : '隐藏'), () => {
      writeValue(WPS_HELPER_SETTING_KEY, !readWpsHelperSetting());
      broadcastWpsHelperState(readWpsHelperSetting());
      refreshMenu();
    });

    // 切换后立即生效：监听器每次事件都会重新读取设置，这里同步一次 onbeforeunload 的锁定状态
    unloadMenuId = registerMenu(UNLOAD_SETTING_LABEL + '：' + (readUnloadSetting() ? '启用' : '禁用'), () => {
      writeValue(UNLOAD_SETTING_KEY, !readUnloadSetting());
      syncUnloadHandler();
      refreshMenu();
    });

    // 画笔点击监听器每次都会读取设置；禁用时恢复页面原生显示状态
    brushMenuId = registerMenu(BRUSH_SETTING_LABEL + '：' + (readBrushSetting() ? '启用' : '禁用'), () => {
      writeValue(BRUSH_SETTING_KEY, !readBrushSetting());
      syncBrushPanelControl();
      refreshMenu();
    });

    // 白板：点击配置项输入第三方地址即切换为第三方白板，留空恢复内置白板
    whiteboardMenuId = registerMenu(WHITEBOARD_SETTING_LABEL + '：' + (readWhiteboardUrl() ? '第三方白板' : '内置白板'), configureWhiteboardUrl);

    // 第三方白板加载方式：内嵌渲染（可见）/ 后台加载（静默运行），切换后立即按新方式摆放已加载的内嵌层
    whiteboardModeMenuId = registerMenu(WHITEBOARD_MODE_LABEL + '：' + (readWhiteboardMode() === WHITEBOARD_MODE_INLINE ? '内嵌渲染' : '后台加载'), () => {
      writeValue(WHITEBOARD_MODE_SETTING_KEY, readWhiteboardMode() === WHITEBOARD_MODE_INLINE ? WHITEBOARD_MODE_BACKGROUND : WHITEBOARD_MODE_INLINE);
      applyWhiteboardMode();
      refreshMenu();
    });

    // 进入时自动全屏：切换后立即生效，启用即尝试，禁用撤销待执行的补救逻辑
    autoFullscreenMenuId = registerMenu(AUTO_FULLSCREEN_SETTING_LABEL + '：' + (readAutoFullscreen() ? '启用' : '禁用'), () => {
      writeValue(AUTO_FULLSCREEN_SETTING_KEY, !readAutoFullscreen());
      if (readAutoFullscreen()) {
        autoFullscreenTriggered = false;
        initAutoFullscreen();
      } else {
        releaseGestureFullscreen();
      }
      refreshMenu();
    });

    // 扩展资源显示范围：默认禁用，启用后对 iframe 与文档放映两类授课资源页生效，切换即时生效
    resourceExpandMenuId = registerMenu(RESOURCE_EXPAND_SETTING_LABEL + '：' + (readResourceExpandSetting() ? '启用' : '禁用'), () => {
      writeValue(RESOURCE_EXPAND_SETTING_KEY, !readResourceExpandSetting());
      syncResourceExpand();
      refreshMenu();
    });

  }

  /* ---------------- 404 异常页自动跳转登录（无配置项，始终启用） ---------------- */

  // 当前访问 URL 末尾为 "undefined"（典型为拼接参数缺失导致的路由 404）且页面出现 404 报错时，
  // 自动跳转到登录页；正常页面在 document-start 仅做一次字符串判断，不挂载任何监听器
  const NOT_FOUND_REDIRECT_TAIL = 'undefined';
  const NOT_FOUND_REDIRECT_URL = 'https://ucenter.17zuoye.com/minzhilogin.vpage';
  const NOT_FOUND_CHECK_INTERVAL = 300;
  const NOT_FOUND_CHECK_MAX_DURATION = 15000;

  let notFoundRedirectDone = false;
  let notFoundResourceErrorCount = 0;

  function isNotFoundTailUrl() {
    try {
      return location.href.slice(-NOT_FOUND_REDIRECT_TAIL.length) === NOT_FOUND_REDIRECT_TAIL;
    } catch (error) {
      return false;
    }
  }

  // 统计页面 404 响应：优先用 Resource Timing 的 responseStatus（覆盖文档自身与子资源），
  // 不支持时回退到资源加载失败计数
  function hasNotFoundResponse() {
    let supported = false;
    try {
      const navEntries = performance.getEntriesByType('navigation') || [];
      for (let i = 0; i < navEntries.length; i += 1) {
        const entry = navEntries[i];
        if (!('responseStatus' in entry)) continue;
        supported = true;
        if (entry.responseStatus === 404) return true;
      }
    } catch (error) {
      /* 忽略 */
    }
    try {
      const resEntries = performance.getEntriesByType('resource') || [];
      for (let i = 0; i < resEntries.length; i += 1) {
        const entry = resEntries[i];
        if (!('responseStatus' in entry)) continue;
        supported = true;
        if (entry.responseStatus === 404) return true;
      }
    } catch (error) {
      /* 忽略 */
    }
    return !supported && notFoundResourceErrorCount > 0;
  }

  function initNotFoundAutoRedirect() {
    try {
      if (!isNotFoundTailUrl()) return;

      // responseStatus 不可用时的兜底：捕获阶段统计资源加载失败
      window.addEventListener(
        'error',
        event => {
          const target = event.target;
          if (target && target !== window && target.nodeType === 1) notFoundResourceErrorCount += 1;
        },
        true
      );

      const startedAt = Date.now();
      const check = () => {
        if (notFoundRedirectDone) return;
        if (!isNotFoundTailUrl() || !hasNotFoundResponse()) return;
        notFoundRedirectDone = true;
        try {
          location.replace(NOT_FOUND_REDIRECT_URL);
        } catch (error) {
          location.href = NOT_FOUND_REDIRECT_URL;
        }
      };

      check();
      if (notFoundRedirectDone) return;

      // 文档 404 在 document-start 已可判定；子资源异步 404 通过短时轮询补检
      const timer = setInterval(() => {
        if (notFoundRedirectDone || Date.now() - startedAt > NOT_FOUND_CHECK_MAX_DURATION) {
          clearInterval(timer);
          return;
        }
        check();
      }, NOT_FOUND_CHECK_INTERVAL);
      document.addEventListener('DOMContentLoaded', check, { once: true });
      window.addEventListener('load', check, { once: true });
    } catch (error) {
      /* 忽略：检测异常不影响脚本其余功能 */
    }
  }

  // WPS 播放器域（imm.aliyuncs.com）：17zuoye.com 通过内嵌 iframe 放映 PPT，
  // 此上下文仅启用「PPT 放映模式隐藏 WPS 右键菜单」，其余功能均针对 17zuoye.com 页面，直接跳过以保证完全隔离
  if (isWpsPlayerHost()) {
    // 提示浮层隐藏从 document-start 就注入，保证放映首屏也不出现闪烁
    initWpsTipHide();
    // 加载异常自检：卡在 loading-main 且伴随 404 时冷却刷新
    initWpsAutoReload();
    onReady(() => {
      initWpsContextMenuHide();
      initOriginalImageHintHide();
      initWpsTipHide();
      initWpsHelperButton();
      initSpreadsheetTouchKeyboardIframe();
      initResourceExpandIframeLoadBridge();
    });
    return;
  }

  // 404 异常页自动跳转登录：URL 末尾为 undefined 且页面出现 404 时跳转（始终启用，无配置项）
  initNotFoundAutoRedirect();
  // 授课资源预览页：命中记忆设置时在 document-start 阶段立即校验并重定向
  initTeachResourceMemoryRedirect();
  installLanguageHooks();
  installUnloadGuard();

  onReady(() => {
    syncAiChatButton();
    // 答题工具互动页：跟随「Zingo 按钮」设置隐藏 div.interaction-bot
    initInteractionBotHide();
    syncHideToast();
    syncRewardButton();
    // 作业讲评提示：仅授课页面按设置隐藏 / 显示，切换设置即时生效
    syncHomeworkBadge();
    window.addEventListener('hashchange', syncHomeworkBadge);
    // 无教室授课页：roomId=no_classroom 时隐藏「答题」按钮（始终启用，无配置项）
    initAnswerButtonHide();
    syncAccountExitButton();
    window.addEventListener('hashchange', syncAccountExitButton);
    initExitRedirectGuard();
    applyDocumentLang();
    // 「右键单击可查看原图」提示：始终启用，全站全场景强制隐藏
    initOriginalImageHintHide();
    refreshMenu();
    if (isPreviewPage) initExitDialog();
    if (isPreviewPage) initPptScaleHide();
    if (isPreviewPage) initWpsContextMenuHide();
    if (isBrushPreviewPage()) initBrushPanelControl();
    syncWhiteboardBoardHide();
    if (isBrushPreviewPage()) initWhiteboardControl();
    if (isBrushPreviewPage()) initTouchActionLock();
    if (isPreviewPage) initAutoFullscreenRoute();
    if (isPreviewPage) initResourceExpandRoute();
    if (isPreviewPage) initSpreadsheetTouchKeyboard();
    if (isClassroomMainPage()) initTeachPageOpenGuard();
    // 课堂主页：按记忆设置静默同步学科、班级与教室状态
    initClassroomMemoryRoute();
    // 课堂主页：初始化学科班级对话框内的记忆控件与临时修改状态监听
    initClassroomMemoryDialog();
    // 课堂主页：搜索框 placeholder 与搜索图标样式增强（始终启用，无配置项）
    initClassroomSearchBoxStyle();
  });
})();
