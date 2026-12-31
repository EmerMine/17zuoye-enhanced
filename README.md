<div align="center">

# ![Logo](https://cdn-cnc.17zuoye.cn/ucenter/public/skin/common/images/minhang.ico) minzhizuoye-enhanced 闵智作业增强

[![GreasyFork](https://img.shields.io/static/v1?label=%20&message=GreasyFork&style=flat-square&labelColor=7B0000&color=960000&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABmJLR0QA/wD/AP+gvaeTAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAB3RJTUUH3ggEBCQHM3fXsAAAAVdJREFUOMudkz2qwkAUhc/goBaGJBgUtBCZyj0ILkpwAW7Bws4yO3AHLiCtEFD8KVREkoiFxZzX5A2KGfN4F04zMN+ce+5c4LMUgDmANYBnrnV+plBSi+FwyHq9TgA2LQpvCiEiABwMBtzv95RSfoNEHy8DYBzHrNVqVEr9BWKcqNFoxF6vx3a7zc1mYyC73a4MogBg7vs+z+czO50OW60Wt9stK5UKp9Mpj8cjq9WqDTBHnjAdxzGQZrPJw+HA31oulzbAWgLoA0CWZVBKIY5jzGYzdLtdE9DlcrFNrY98zobqOA6TJKHW2jg4nU5sNBpFDp6mhVe5rsvVasUwDHm9Xqm15u12o+/7Hy0gD8KatOd5vN/v1FozTVN6nkchxFuI6hsAAIMg4OPxMJCXdtTbR7JJCMEgCJhlGUlyPB4XfumozInrupxMJpRSRtZlKoNYl+m/6/wDuWAjtPfsQuwAAAAASUVORK5CYII=)](https://greasyfork.org/zh-CN/scripts/613214)
[![Github](https://img.shields.io/static/v1?label=%20&message=Github&style=flat-square&labelColor=181717&color=24292f&logo=github)](https://github.com/EmerMine/minzhizuoye-enhanced)
[![ScriptCat](https://img.shields.io/static/v1?label=%20&message=ScriptCat&style=flat-square&labelColor=1296dc&color=2aa3e3&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAADSSURBVDhPpdHPCkFBFMdxW3ZKinfgdShslBVZ2coDKFmwIFnhFeQVFLJWPIG9fzW+Z7pzm+nemym/+tQ9M2dOM92UUuovdjFE3aqT1CC9ujaLaTwg2aMKs2dUIHuSJzJwbnCCnSNWgYMsWDlDn7MHbOGbHSIDFvDNEpEBffhmgMiADnzThTNghA98I71jhANKmME3c5ThPCGHF37ljTz0OXO4Afm3vpHeFsIBTWzQwxVJuUF61mjDeYJRwAQX3APyPUURTr9TxMgG4va02EV/KvUFFfR621BQz+0AAAAASUVORK5CYII=)](https://scriptcat.org/zh-CN/script-show-page/9880)
[![GitHub License](https://img.shields.io/github/license/EmerMine/minzhizuoye-enhanced?style=flat-square)](https://github.com/EmerMine/minzhizuoye-enhanced/blob/main/LICENSE)
[![GitHub issues](https://img.shields.io/github/issues/EmerMine/minzhizuoye-enhanced?style=flat-square)](https://github.com/EmerMine/minzhizuoye-enhanced/issues)
[![GitHub Release](https://img.shields.io/github/v/release/EmerMine/minzhizuoye-enhanced?style=flat-square)](https://github.com/EmerMine/minzhizuoye-enhanced/releases/latest)
[![GitHub Repo stars](https://img.shields.io/github/stars/EmerMine/minzhizuoye-enhanced?style=flat-square)](https://github.com/EmerMine/minzhizuoye-enhanced/stargazers)

</div>

为闵智作业修复部分问题及增加一些功能。本脚本含有未经审查的 AI 生成，介意勿用。

修复问题：

- 不正确的语言标识符
- 授课页面退出弹窗卡顿

新增功能：

- 隐藏 Zingo 悬浮按钮
- 隐藏更换为 Chrome 提示
- 自定义退出登录按钮显示及行为
- 自定义关闭 / 刷新授课页面前询问
- 切换到画笔时隐藏画笔控制窗口
- 授课页面工具栏启动第三方白板
- 禁用浏览器捏合缩放（可解决闵智作业手势与浏览器手势冲突）
- 在同标签页内打开授课页面
- 进入授课页面自动全屏
- 隐藏授课页面工具栏“奖励”按钮
- 授课页面 PPT 放映时隐藏工具栏“缩放”按钮

更多功能正在开发中！

## 快速开始

1. 安装一个用户脚本管理器，如[篡改猴](https://www.tampermonkey.net/faq.php#Q209)或[暴力猴](https://violentmonkey.github.io/get-it)。
2. 安装用户脚本

   - 稳定版：[单击此处安装](https://github.com/EmerMine/minzhizuoye-enhanced/releases/latest/download/minzhizuoye-enhanced.user.js)

     适用于所有用户，特别是追求稳定性的。

     你也可以在 [GreasyFork](https://update.greasyfork.org/scripts/613214/闵智作业增强.user.js) 或 [ScriptCat](https://scriptcat.org/scripts/code/9880/闵智作业增强.user.js) 上安装脚本的稳定板。

   - 开发板：[单击此处安装](https://raw.githubusercontent.com/EmerMine/minzhizuoye-enhanced/main/main.user.js)

        适用于想尝试新功能的用户，可能会不稳定。
