# Chinese, Simplified (`zh-Hans`) — style and glossary

This page sets the rules for Bridge's Simplified Chinese interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/zh-Hans.json`. Source: `en.json`. Mainland usage and terminology. CLDR plural categories for `zh-Hans`: `other` only.

## Address form

你, never 您. Apple (iOS/macOS 简体中文: “你的 iPhone”), WeChat, Feishu and Slack's Chinese UI all address the user as 你; 您 reads as banking or customer-service copy and is too stiff for a tool people use in a hurry. One decision for the whole product.

- Requests: 请…; retry after an error: 请重试 / 请稍候再试 (Apple, Microsoft).
- Errors follow Apple: what failed (无法…), then what to do (请…). No 抱歉, no 亲.
- The pronoun is dropped wherever Chinese drops it; 你 stays where English "your/you" is a visible label (`你的设备`, sender name `你`).

## Tone

Short, calm, factual, no exclamation marks, no marketing superlatives the English does not have. Casual phrasing only in the chat mock-ups on the Cases page (收到，可以关闭房间了). Security and legal statements are exact: 任何人都无法再打开此链接 (not 绝对安全), 只有这两台设备能读取, 服务器永远拿不到密钥.

## Buttons, titles and labels

- Buttons and menu items are verb + object, no 。: 删除分享, 复制链接, 添加文件, 开始安全聊天, 重试. Single-word actions as Apple: 完成, 取消, 关闭, 分享, 复制, 下载.
- Titles: noun phrase or short statement without 。 (分享已过期, 已达到查看次数上限). A question title ends with ？ (要永久删除此分享吗？).
- Status in progress: 正在…… with one `…` (正在连接…, 正在解密… 45%).
- Show / hide: 显示 / 隐藏 (Apple).
- Latin words keep the English casing (Wi-Fi, macOS, iPhone, App).

## Punctuation and spacing

- Full-width punctuation inside Chinese text: ，。：；？！（）“”、. 。 ends running sentences; titles, buttons, chips, labels and diagram lines have none.
- Quotes: “” (mainland). UI names quoted in running text: 请点按“一致”, “系统设置”→“通用”→“登录项”.
- Spacing follows Apple's Simplified Chinese UI: one half-width space between Chinese and Latin letters or Arabic digits (`Bridge 服务器`, `100 MB`, `24 小时后过期`, `在此 Wi-Fi 中`), none next to full-width punctuation (`（AES-GCM）`, `“一致”`). Placeholders that carry a number or Latin text get the space (`{size} · 已加密`, `正在解密 {percent}`); placeholders that carry a name do not (`给{name}发消息`, `{name}已拒绝。`), since the made-up device names may be Chinese.
- The separator `·` stays as ` · ` (also used by Apple and WeChat for meta lines).
- The English dash `—` in running text is replaced by a comma, colon or a new sentence. Kept in document titles (`Passwork Bridge — 开发者`), the screen-reader suffixes (`— 已完成`), the diagram key tag and the theme caption.
- Arrows of menu paths keep the non-breaking spaces of the English: `分享 → 连接码`.
- Phone-only breaks (`<break></break>`, `<br></br>`) sit at a phrase boundary: `有人与你<break></break>开启了安全聊天`, `你想发送<br></br>什么？`, after `、` or `。`.
- `press` → 点按 (Apple's current iOS/macOS verb), `click` (Mac shortcut chip) → 点按 as well.

## Numbers and units

- Measure words in the message: devices 台 (`# 台设备`), views 次 (`# 次查看`), days 天, hours 小时, minutes 分钟. Only the `other` plural form.
- Sizes keep a space before the unit as Apple prints them. Bits keep a space too: `{n} 位`. A file is at most 100 MiB, a text at most 50 KB, and a file travels in chunks of 4 MiB.
- Relative time: 刚刚, `5 分钟前`, `3 小时前`, `2 天前`. Countdown days: `3 天 01:00:00`.
- "N of M": `{joined}/{max} 台设备`; "Letter 2 of 6": `第 2 个字母，共 6 个`.
- Dates, times and sizes produced by code go through `Intl`.

## Glossary

| English | Chinese | Rejected | Why / source |
|---|---|---|---|
| About (header link) | 关于 | 关于我们 | Apple 关于. 关于我们 is a company page. |
| bridge (the one-time object) | 分享 (删除分享, 分享已过期, 分享链接无效, 创建分享) | 桥, 桥接, Bridge as a common noun | The other languages keep the bridge metaphor, but 桥 as a UI noun reads as a literal calque (此桥已过期) and 桥接 is networking jargon. Mainland file-sharing UIs (Baidu Netdisk, Alibaba Cloud Drive, Feishu) call the shared object 分享: 分享已过期, 取消分享, 分享链接. Where the noun and the verb would meet, the verb is reworded (Share this bridge → 分享给他人; Someone shared a secure chat with you → 有人向你发起了安全聊天). Where the noun stands alone and could be read as the verb, it gets a determiner or a head noun: 该分享的密钥 (not 分享的密钥, "the shared key"), 返回…和该分享, 你创建的分享页面, 在此打开分享 (not 分享在此打开). |
| Bridge, Bridge by Passwork, Passwork | not translated | — | Brand. |
| secret (the content) | 机密内容; 机密信息 in the tagline | 秘密, 密文, 保密信息 | Microsoft (Azure Key Vault 机密) and GitHub Chinese docs use 机密; 秘密 is personal, 密文 is reserved for ciphertext. 内容 makes it read naturally in sentences. |
| secure chat / secret chat | 安全聊天 | 加密聊天, 私密聊天, 秘密聊天 | One name for one feature (the Mac shortcut "Secret chat" is the same feature). 私密聊天 is used only for the descriptive "private chat(s)". |
| private chat (description) | 私密聊天 | 私聊 | 私聊 is a direct message in group apps. |
| room / channel | 房间 / 频道 | 聊天室 | Slack 中文 (频道), Chinese voice/chat apps (房间). |
| view (one opening) / views | 查看; `# 次查看`; label 查看次数 | 浏览, 访问次数, 阅读 | 查看 is the neutral act of opening; 浏览 is page views. |
| view limit | 查看次数上限 | 查看限制 | |
| expires / expiry | 有效期 (label, span), …后过期 (countdown), 到期 (in sentences) | 失效时间, 存活时间 | Apple and Microsoft: 有效期 / 已过期. |
| time-to-live | 有效期 | TTL, 生存时间 | |
| expired | 已过期 | 已失效 | Baidu Netdisk: 分享已过期. |
| erase / erased | 清除 | 抹掉, 抹除 | 抹掉 is Apple's word for wiping a device; for data on a server 清除 is natural. |
| destroyed (ciphertext) | 销毁 | | |
| delete / remove | 删除 / 移除 (attachment chip only) | | Apple, Microsoft. "The owner removed the secret" is 创建者已删除机密内容: for the owner's act it is the same 删除 as the Delete button. |
| reload (the page) | 刷新页面 | 重新载入 | 载入 is Taiwan usage; mainland browsers and apps say 刷新 (Chrome 中国, WeChat). |
| link | 链接 | 连接, 网址 | 连接 is "connect". |
| QR code | 二维码 | QR 码 | Mainland usage, Apple 相机 (扫描二维码), WeChat. |
| connect code / code (tab) | 连接码 (also the tab and the menu path `分享 → 连接码`) | 代码, 配对码, 验证码 | 代码 means program code (kept for "Copy code" on the developers page); 验证码 is an SMS one-time password. Six-letter code → 六位连接码. |
| Nearby (feature, tab) | 附近 (tab, menu path, feature name in quotes: “附近”功能) | 附近的设备 (tab too long), 近场 | Telegram 中文 “附近的人”, AirDrop descriptions. |
| device | 设备 | 终端, 机器 | Apple. |
| other device | 另一台设备 / 对方的设备 | | 对方 when it belongs to the other person. |
| recipient | 接收者 | 收件人, 接收人 | 收件人 is email (Outlook). |
| guest / host (chat sides) | 访客 / 发起人 | 客人 / 主持人, 房主 | 发起人 is how Feishu/WeChat name the creator of a meeting or group; 主持人 is a meeting role, 房主 too gamey. |
| owner (of a bridge) | 创建者; API "owner token" → 创建者令牌 | 所有者, 拥有者 | The owner is whoever created it. |
| visitor | 访客 | | |
| encrypt / encrypted | 加密 / 已加密 | | Apple, Microsoft. |
| decrypt | 解密 | 破解 | 破解 means breaking it. |
| ciphertext / plaintext | 密文 / 明文 | 加密数据 (kept only for the diagram legend "encrypted data") | Standard cryptography terms. |
| key (cryptographic) / key (keyboard) | 密钥 / 按键 | 钥匙 (only the emoji name) | Microsoft. |
| wrap (a key) | 封装 | 包装, 包裹 | Key wrapping = 密钥封装. |
| zero-knowledge | 零知识 | 零信任 | Cryptography (零知识证明); 零信任 is a different concept. |
| end-to-end encrypted | 端到端加密 | E2E 加密 | WeChat, WhatsApp 中文. |
| one-time | 一次性 | 单次 | |
| self-destructing link | 自毁链接 | 阅后即焚链接 | 阅后即焚 kept as the idiom 用后即焚 for the "Gone after use" step. |
| download / upload | 下载 / 上传 | | |
| share | 分享 | 共享 | WeChat, Feishu, Apple 中国 (分享); 共享 kept for "screen sharing" (屏幕共享, macOS). |
| copy / copied | 复制 / 已复制 | 拷贝 | Apple writes 拷贝, but WeChat, Feishu, Windows and the web say 复制; this is a web-first product. |
| send / receive | 发送 / 接收 | | |
| accept / decline | 接受 / 拒绝 | 同意 / 忽略 | AirDrop 中文. |
| offer (nearby / connect) | 请求 | 邀请, 报价 | Neutral for secrets and chats; 邀请 only for a chat invitation. |
| Match / Not the same | 一致 / 不一致 | 匹配 | Short, as a verdict on four pictures. |
| Try again (button) | 重试 | 再试一次 | Apple. |
| Done / Cancel / Close / Dismiss | 完成 / 取消 / 关闭 / 关闭 | 好的 | Apple. |
| open source | 开源 | | |
| free | 免费 | 自由 | 自由软件 is a different idea. |
| no signup / no account | 无需注册 / 无需账户 | 免注册, 帐户 | 账户 is the current standard character (Apple 中国). |
| settings / appearance | 设置 / 外观 | | macOS 系统设置 → 外观. |
| Light / Dark / System | 浅色 / 深色 / 跟随系统 | 亮色 / 暗色, 自动 | macOS 浅色/深色; 跟随系统 is how WeChat and Feishu name the system option. |
| System Settings, General, Login Items, Accessibility, Finder | 系统设置, 通用, 登录项, 辅助功能, 访达 | 系统偏好设置, Finder | macOS 13+ names in 简体中文 (Finder is 访达). |
| keyboard shortcut | 键盘快捷键 / 快捷键 | 热键 | Apple. |
| screen recording / screen sharing / screenshot | 屏幕录制 (录屏 in the short switch label) / 屏幕共享 / 截屏 | 屏幕截图 | macOS. |
| Private Relay | iCloud 专用代理 | iCloud 私人中继 | Apple 中国. |
| Wi-Fi | Wi-Fi | 无线局域网 | Apple's settings say 无线局域网, but people and every other app say Wi-Fi; sentences such as 同一 Wi-Fi are what users read. |
| app | App | 应用, 应用程序 | Apple 中国 (App Store, 在任何 App 中). |
| cases (nav) | 使用场景 | 案例 | Website section. |
| endpoint, token, chunk, claim token, poll token | 端点, 令牌, 分块, 领取令牌, 轮询令牌 | | Microsoft/Azure Chinese docs. Field names in code stay English. |
| Live / Reconnecting | 实时 / 正在重新连接 | 在线 | Status next to a dot. |
| Staging | 测试环境 / 测试服务器 | 预发布 | Everyday developer usage. |
