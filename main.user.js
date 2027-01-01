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

  // 设置项：授课页面退出弹窗显示（默认启用，仅教学资源预览页生效；设置项在所有页面都展示）
  const EXIT_SETTING_KEY = 'showExitDialog';
  const EXIT_SETTING_LABEL = '页面内退出弹窗';
  const DEFAULT_SHOW_DIALOG = true;

  // 设置项：隐藏 Zingo 悬浮按钮（默认启用，全站生效）
  const AI_SETTING_KEY = 'hideAiChatButton';
  const AI_SETTING_LABEL = 'Zingo 按钮';
  const DEFAULT_HIDE_AI_BUTTON = true;

  const AI_CHAT_SELECTOR = '.aiChatButtonWrapper.draggable-source';
  const AI_STYLE_ID = 'ai-chat-button-hide';

  // 设置项：隐藏「更换浏览器提示」（默认启用，仅授课页 classroom 主页面生效）
  const TOAST_SETTING_KEY = 'hideChangeBrowserToast';
  const TOAST_SETTING_LABEL = '更换为 Chrome 提示';
  const DEFAULT_HIDE_TOAST = true;

  const TOAST_SELECTOR = '[class*="toast-container"]';

  // 设置项：工具栏「奖励」按钮（默认显示；隐藏后授课资源预览页不再展示该按钮）
  const REWARD_SETTING_KEY = 'showRewardButton';
  const REWARD_SETTING_LABEL = '工具栏“奖励”按钮';
  const DEFAULT_SHOW_REWARD = true;

  const REWARD_BUTTON_SELECTOR = 'footer.preview-footer button.btn.jiangli';
  const REWARD_STYLE_ID = 'reward-button-hide';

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

  // 设置项：切换到画笔时隐藏画笔控制窗口（默认禁用，仅授课资源预览页生效）
  const BRUSH_SETTING_KEY = 'hideBrushPanelOnSwitch';
  const BRUSH_SETTING_LABEL = '切换到画笔时隐藏画笔控制窗口';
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

  // 设置项：进入授课页面时自动全屏（默认禁用；启用后在授课资源预览页自动点击工具栏「全屏」按钮）
  const AUTO_FULLSCREEN_SETTING_KEY = 'autoFullscreenOnEnter';
  const AUTO_FULLSCREEN_SETTING_LABEL = '进入授课页面时自动全屏';
  const DEFAULT_AUTO_FULLSCREEN = false;

  const FULLSCREEN_BUTTON_SELECTOR = 'footer.preview-footer button.btn.screen';

  // 设置项：在新标签页中打开授课页面（默认启用；禁用后课堂主页改为当前标签页跳转，授课页退出改为回到课堂主页）
  const OPEN_TEACH_NEW_TAB_SETTING_KEY = 'openTeachPageInNewTab';
  const OPEN_TEACH_NEW_TAB_SETTING_LABEL = '在新标签页中打开授课页面';
  const DEFAULT_OPEN_TEACH_IN_NEW_TAB = true;

  const TEACH_RESOURCE_URL_RE = /\/view\/teach-resource\//i;

  // 设置项：关闭页面时是否弹出浏览器原生「离开此网站？系统可能不会保存您所做的更改。」（默认启用，仅授课资源预览页生效）
  const UNLOAD_SETTING_KEY = 'showUnloadConfirm';
  const UNLOAD_SETTING_LABEL = '关闭 / 刷新授课页面前询问';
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

  function readToastSetting() {
    return readValue(TOAST_SETTING_KEY, DEFAULT_HIDE_TOAST);
  }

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
    const enabled = readToastSetting() && isClassroomMainPage();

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

  /* ---------------- 工具栏「奖励」按钮 ---------------- */

  function readRewardSetting() {
    return readValue(REWARD_SETTING_KEY, DEFAULT_SHOW_REWARD);
  }

  // 通过样式规则隐藏，页面重渲染后依然生效；恢复显示时直接移除规则
  function syncRewardButton() {
    const style = document.getElementById(REWARD_STYLE_ID);

    if (readRewardSetting()) {
      if (style) style.remove();
      return;
    }

    if (style) return;
    const node = document.createElement('style');
    node.id = REWARD_STYLE_ID;
    node.textContent = REWARD_BUTTON_SELECTOR + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(node);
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

  /* ---------------- 强制隐藏「右键单击可查看原图」提示 ---------------- */

  // 该提示由页面 / 内嵌预览器自行渲染（脚本内没有生成逻辑），此处以全局强制隐藏规则处理；始终启用，无配置项
  const ORIGINAL_IMAGE_HINT_TEXT = '右键单击可查看原图';
  const ORIGINAL_IMAGE_HINT_HIDE_ATTR = 'data-mzy-hint-hidden';
  // 判定上界：超长文本一定不是提示本身，直接跳过以降低误伤与开销
  const ORIGINAL_IMAGE_HINT_MAX_LENGTH = 120;
  const ORIGINAL_IMAGE_HINT_ATTRS = ['title', 'data-tip', 'data-title', 'data-original-title', 'aria-label'];
  const ORIGINAL_IMAGE_HINT_SYNC_DELAY = 300;

  let originalImageHintTimer = null;
  let originalImageHintObserver = null;

  // 去掉提示文本后只允许残留极少量修饰字符（括号、标点、空白），避免把含该话术的正常段落整段隐藏
  function isOriginalImageHintText(rawText) {
    const text = (rawText || '').trim();
    if (!text || text.length > ORIGINAL_IMAGE_HINT_MAX_LENGTH) return false;
    if (text.indexOf(ORIGINAL_IMAGE_HINT_TEXT) === -1) return false;
    const rest = text.split(ORIGINAL_IMAGE_HINT_TEXT).join('');
    const residue = rest.replace(/[\s\u00a0·・—–\-－_（）()【】\[\]{}<>「」『』：:！!？?。.、，,~～]/g, '');
    return residue.length <= 4;
  }

  function markOriginalImageHintHidden(element) {
    if (!element || element.nodeType !== 1) return;
    if (element.hasAttribute(ORIGINAL_IMAGE_HINT_HIDE_ATTR)) return;
    element.setAttribute(ORIGINAL_IMAGE_HINT_HIDE_ATTR, '');
    element.style.setProperty('display', 'none', 'important');
  }

  // 属性形式的提示（浏览器原生 tooltip）：直接移除对应属性
  function stripOriginalImageHintAttrs(element) {
    if (!element || element.nodeType !== 1) return;
    for (const attr of ORIGINAL_IMAGE_HINT_ATTRS) {
      const value = element.getAttribute(attr);
      if (value && value.indexOf(ORIGINAL_IMAGE_HINT_TEXT) !== -1) element.removeAttribute(attr);
    }
  }

  // 自内向外上溯，隐藏承载该提示的最小完整容器（提示常与图标 / 关闭按钮同级，只隐藏文本节点会残留外框）
  function hideOriginalImageHintByText(element) {
    if (!element || element.nodeType !== 1) return;
    let target = element;
    let parent = element.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      if (!isOriginalImageHintText(parent.textContent)) break;
      target = parent;
      parent = parent.parentElement;
    }
    markOriginalImageHintHidden(target);
  }

  // 只扫描给定子树（新增节点 / 初始全量），避免每次变更都遍历整棵文档
  function scanOriginalImageHint(root) {
    if (!root) return;
    const scope = root.nodeType === 1 ? root : null;
    if (!scope) return;

    const attrSelector = ORIGINAL_IMAGE_HINT_ATTRS.map(attr => '[' + attr + ']').join(',');
    if (scope.matches && scope.matches(attrSelector)) stripOriginalImageHintAttrs(scope);
    scope.querySelectorAll(attrSelector).forEach(stripOriginalImageHintAttrs);

    const leaves = [];
    if (!scope.children.length) leaves.push(scope);
    scope.querySelectorAll('*').forEach(el => {
      if (!el.children.length) leaves.push(el);
    });
    for (const leaf of leaves) {
      if (!isOriginalImageHintText(leaf.textContent)) continue;
      hideOriginalImageHintByText(leaf);
    }
  }

  function scheduleOriginalImageHintSync(nodes) {
    if (nodes && nodes.length) {
      for (const node of nodes) {
        if (node && node.nodeType === 1) scanOriginalImageHint(node);
      }
    }
    if (originalImageHintTimer !== null) return;
    originalImageHintTimer = setTimeout(() => {
      originalImageHintTimer = null;
      // 兜底全量扫描：覆盖文本被拆成多段、属性后置写入等场景
      scanOriginalImageHint(document.body || document.documentElement);
    }, ORIGINAL_IMAGE_HINT_SYNC_DELAY);
  }

  function initOriginalImageHintHide() {
    scanOriginalImageHint(document.documentElement);

    if (originalImageHintObserver) return;
    originalImageHintObserver = new MutationObserver(records => {
      const added = [];
      let touched = false;
      for (const record of records) {
        if (record.type === 'attributes') {
          stripOriginalImageHintAttrs(record.target);
          touched = true;
          continue;
        }
        record.addedNodes.forEach(node => added.push(node));
        if (record.removedNodes.length) touched = true;
      }
      if (added.length) scheduleOriginalImageHintSync(added);
      else if (touched) scheduleOriginalImageHintSync();
    });

    originalImageHintObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ORIGINAL_IMAGE_HINT_ATTRS,
    });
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

  /* ---------------- 切换到画笔时隐藏画笔控制窗口 ---------------- */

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

  /* ---------------- 进入授课页面时自动全屏 ---------------- */

  let autoFullscreenTriggered = false;
  let gestureFullscreenHandler = null;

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

    gestureFullscreenHandler = event => {
      if (!readAutoFullscreen() || !isBrushPreviewPage() || document.fullscreenElement) {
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
      if (!readAutoFullscreen() || !isBrushPreviewPage()) {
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

  function initAutoFullscreenRoute() {
    initAutoFullscreen();
    window.addEventListener('hashchange', () => {
      autoFullscreenTriggered = false;
      if (!isBrushPreviewPage()) {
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

  /* ---------------- 设置面板开关 ---------------- */

  let exitMenuId = null;
  let aiMenuId = null;
  let unloadMenuId = null;
  let toastMenuId = null;
  let rewardMenuId = null;
  let wpsHelperMenuId = null;
  let brushMenuId = null;
  let whiteboardMenuId = null;
  let whiteboardModeMenuId = null;
  let openTeachNewTabMenuId = null;
  let autoFullscreenMenuId = null;
  let accountExitMenuId = null;
  let exitRedirectMenuId = null;
  let globalHeaderMenuId = null;
  let classroomHeaderMenuId = null;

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
    unregisterMenu(toastMenuId);
    unregisterMenu(rewardMenuId);
    unregisterMenu(wpsHelperMenuId);
    unregisterMenu(brushMenuId);
    unregisterMenu(whiteboardMenuId);
    unregisterMenu(whiteboardModeMenuId);
    unregisterMenu(openTeachNewTabMenuId);
    unregisterMenu(autoFullscreenMenuId);
    unregisterMenu(accountExitMenuId);
    unregisterMenu(exitRedirectMenuId);
    unregisterMenu(globalHeaderMenuId);
    unregisterMenu(classroomHeaderMenuId);

    /* 【全局】 */
    globalHeaderMenuId = registerMenu('【全局】', () => {});

    aiMenuId = registerMenu(AI_SETTING_LABEL + '：' + (readValue(AI_SETTING_KEY, DEFAULT_HIDE_AI_BUTTON) ? '隐藏' : '显示'), () => {
      writeValue(AI_SETTING_KEY, !readValue(AI_SETTING_KEY, DEFAULT_HIDE_AI_BUTTON));
      syncAiChatButton();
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

    toastMenuId = registerMenu(TOAST_SETTING_LABEL + '：' + (readToastSetting() ? '隐藏' : '显示'), () => {
      writeValue(TOAST_SETTING_KEY, !readToastSetting());
      syncHideToast();
      refreshMenu();
    });

    exitMenuId = registerMenu(EXIT_SETTING_LABEL + '：' + (readExitSetting() ? '显示' : '隐藏'), () => {
      writeValue(EXIT_SETTING_KEY, !readExitSetting());
      refreshMenu();
    });

    // 工具栏「奖励」按钮：切换后立即隐藏 / 恢复，无需刷新页面
    rewardMenuId = registerMenu(REWARD_SETTING_LABEL + '：' + (readRewardSetting() ? '显示' : '隐藏'), () => {
      writeValue(REWARD_SETTING_KEY, !readRewardSetting());
      syncRewardButton();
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

    // 在新标签页中打开授课页面：禁用后课堂主页改为当前标签页跳转
    openTeachNewTabMenuId = registerMenu(OPEN_TEACH_NEW_TAB_SETTING_LABEL + '：' + (readOpenTeachInNewTab() ? '启用' : '禁用'), () => {
      writeValue(OPEN_TEACH_NEW_TAB_SETTING_KEY, !readOpenTeachInNewTab());
      refreshMenu();
    });

    // 进入授课页面时自动全屏：切换后立即生效，启用即尝试，禁用撤销待执行的补救逻辑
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
    });
    return;
  }

  installLanguageHooks();
  installUnloadGuard();

  onReady(() => {
    syncAiChatButton();
    syncHideToast();
    syncRewardButton();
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
    if (isClassroomMainPage()) initTeachPageOpenGuard();
  });
})();
