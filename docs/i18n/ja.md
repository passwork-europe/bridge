# Japanese (`ja`) — style and glossary

This page sets the rules for Bridge's Japanese interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/ja.json`. Source: `en.json`. CLDR plural categories for `ja`: `other` only.

## Address form

Polite です・ます in all running text: hints, errors, confirmations, descriptions. This is how Apple (iOS/macOS 日本語), Slack, LINE and Google Workspace address users in Japanese. Never plain だ・である, never keigo beyond です・ます (no いただけますでしょうか).

- The user is almost never named. Japanese drops the pronoun; あなた appears only where the English "You/Your" must be a visible label (the sender name `chatMessage.sideMe`, the diagram's `あなたのデバイス`), as Slack 日本語 does.
- Requests: 〜してください. Polite retry: もう一度お試しください (Apple, Microsoft).
- Errors follow Apple: what failed in the past tense (〜できませんでした), then what to do (〜してください).

## Tone

Short, calm, factual. No exclamation marks. No marketing superlatives that the English does not have. Security and legal statements (zero-knowledge, end-to-end, "nobody can open it", one-time) are translated exactly: 誰も開けなくなります, not 絶対に安全です.

## Buttons, titles and labels

- Buttons, menu items, tabs and segmented labels are noun-style or 〜を＋verb stem, as Apple does: 削除, 完了, キャンセル, 共有, コピー, ブリッジを作成, ファイルを添付, チャットを開く. Never です・ます on a button.
- Titles and headings: noun phrases or plain-form statements without 。 (ブリッジを削除しました, 閲覧回数の上限に達しました, 安全な理由). A title that asks is a question with ？ (このブリッジを完全に削除しますか？).
- Status in progress: 〜中… (接続中…, 復号中…, 送信中… 45%).
- Toggles that hide/show: 非表示 / 表示 (Apple), not 隠す / 見せる.
- Japanese has no letter case; Latin words keep the English casing (Wi-Fi, QRコード, macOS).

## Punctuation and spacing

- Full-width 、。：？（）「」 inside Japanese text. 。 ends every running sentence; titles, buttons, chips and labels have no 。.
- Quoted UI names (button labels, menu paths): 「」 — 「一致」を押してください, 「システム設定」→「一般」→「ログイン項目」.
- The English separator `·` becomes the katakana middle dot `・` (一致・完了, {size}・暗号化済み).
- The English dash `—` in running text is normally removed and the sentence restructured (two sentences with 。). Kept only in document titles (`Passwork Bridge — 開発者向け`) and in the screen-reader suffixes `— 完了`.
- No space between Japanese and Latin letters or digits (Bridgeを開く, iPhoneとiPad, 6文字), as Apple's Japanese UI writes it. A space is kept where a code token stands on its own (`# の後ろ`, `bridge.example.com のような`, `ユーザー deploy`, `Bearer トークン`).
- Arrows of a menu path keep the non-breaking spaces of the English: `共有 → コード`.
- Ellipsis: one character `…`.
- Phone-only breaks (`<break></break>`, `<br></br>`) sit after a particle (セキュアチャットに / 招待されました, 何を / 送りますか？).

## Numbers and units

- Counts take the Japanese counter in the message: devices 台 (2台のデバイス, 1台中…), views 回 (閲覧1回), days 日, hours 時間, minutes 分, letters 文字. No plural forms beyond `other`.
- Ordinals: {n}文字目. "N of M": `{max}台中{joined}台`, `{total}文字中{n}文字目`.
- Sizes keep a space before the unit, as Apple's ByteCountFormatter prints them in Japanese. A file is at most 100 MiB, a text at most 50 KB, and a file travels in chunks of 4 MiB.
- Relative time: たった今, 5分前, 3時間前, 2日前.
- Dates, times and sizes produced by code go through `Intl`; never in the string.

## Glossary

| English | Japanese | Rejected | Why / source |
|---|---|---|---|
| About (header link) | 概要 | このBridgeについて; 紹介 | Short header word for the product page. このBridgeについて is too long for the header. |
| bridge (the one-time object) | ブリッジ | 橋, リンク, 共有 | Product noun; katakana is how Japanese UIs carry such terms (Slack チャンネル, Notion ページ). リンク is taken by "link". |
| Bridge, Bridge by Passwork, Passwork | not translated | — | Brand. |
| secret | シークレット | 秘密, 秘密情報, 機密情報 | Used by GitHub and AWS Japanese UIs (シークレット); 秘密 sounds personal, 機密情報 is corporate. |
| secure chat / secret chat | セキュアチャット | シークレットチャット, 安全なチャット | One name for one feature; シークレット is reserved for the secret object. 安全なチャット reads as a description, not a name. |
| chat / room / channel | チャット / ルーム / チャンネル | 部屋 | Slack 日本語 (チャンネル), LINE (トーク / ルーム). |
| view (one opening) / views | 閲覧 / 閲覧回数; counter 閲覧#回 | ビュー, 表示回数 | 閲覧 is the act of reading; ビュー is analytics jargon; 表示 collides with Show. |
| view limit | 閲覧回数の上限 | ビュー制限 | |
| expires / expiry / time-to-live | 有効期限 (the moment), 有効期間 (the span chosen) | 期限切れまで, TTL | Apple and Microsoft: 有効期限. The expiry control chooses a span → 有効期間. |
| expired | 有効期限切れ | 失効 | Apple (証明書の有効期限切れ). |
| erase / erased | 消去 | 抹消, 破棄 | Apple (iPhoneを消去). 破棄 kept only for "destroyed" ciphertext. |
| delete / remove | 削除 | 消す | Apple, Microsoft. |
| link | リンク | URL | |
| QR code | QRコード | QR | Apple, LINE. |
| connect code | 接続コード | 接続用コード, ペアリングコード | Short; "pairing" appears only as the verb ペアリング in the technical note. |
| code (tab) | コード | | |
| Nearby (feature, tab) | 近く (tab, menu path `共有 → 近く`); 近くのデバイス (feature in running text) | ニアバイ, 付近, 周辺 | Telegram 日本語 "近くの人", AirDrop text "近くのデバイス". Tab needs one short word. |
| device | デバイス | 端末, 機器 | Apple 日本語 (デバイス). 端末 is carrier/telecom wording. |
| other device | 相手のデバイス / 別のデバイス | | 相手 when it belongs to the other person or is the other end of the exchange; 別の for "your other device". |
| recipient | 受信者 | 受取人 | Microsoft (Outlook 受信者). |
| guest / host | ゲスト / ホスト | 訪問者, 主催者 | Zoom 日本語. |
| owner (of a bridge) | 作成者 (UI); オーナー (API text: owner token) | 所有者 | 所有者 sounds legal; the owner is whoever created it. |
| visitor | 閲覧者 / 訪問者 (embed text) | | |
| encrypt / encrypted | 暗号化 / 暗号化された・暗号化済み | | Apple, Microsoft. |
| decrypt | 復号 | 復号化, 解読 | IPA and JIS cryptography usage: 復号. 解読 means breaking the cipher. |
| ciphertext / plaintext | 暗号文 / 平文 | 暗号データ | Standard cryptography terms (IPA). |
| key (cryptographic) | 鍵 (running text); 暗号化キー / 復号用の鍵 in error messages | キー alone | Japanese security writing uses 鍵; キー alone collides with keyboard keys. |
| wrap (a key) | ラップ | 包む | Standard term (key wrapping = 鍵ラップ). |
| zero-knowledge | ゼロ知識 | ゼロナレッジ | Cryptographic usage (ゼロ知識証明); ゼロナレッジ is marketing katakana. |
| end-to-end encrypted | エンドツーエンドで暗号化 / エンドツーエンド暗号化 | E2E暗号化 | LINE, WhatsApp 日本語. |
| one-time | 1回限り | ワンタイム, 使い捨て | Natural in titles (1回限りの共有); ワンタイムパスワード is a different thing. |
| self-destructing link | 自動で消えるリンク | 自己破壊リンク | Literal calque rejected. |
| download / upload | ダウンロード / アップロード; diagram arrows 受信 / 送信 | DL | Diagram has room for two characters only. |
| share | 共有 | シェア | Apple, Microsoft. |
| copy / copied | コピー / コピーしました | 複製 | Apple. |
| send / receive | 送信 / 受信 | 送る (on buttons) | Apple Mail. Running text may use 送る/受け取る. |
| accept / decline (a nearby offer) | 受け入れる / 辞退 | 承認 / 拒否 | AirDrop 日本語 uses 受け入れる / 辞退. |
| offer (nearby / connect) | リクエスト | オファー, 招待 | Neutral for both secrets and chats; 招待 only for a chat invitation. |
| Match / Not the same (emoji check) | 一致 / 不一致 | 一致しています | Button length; noun-style as Apple. |
| Try again (button) | 再試行 | もう一度試す | Apple. Running text: もう一度お試しください. |
| Done / Cancel / Close | 完了 / キャンセル / 閉じる | | Apple. |
| Hide / Show | 非表示 / 表示 | 隠す / 見せる | Apple. |
| open source | オープンソース | | |
| free | 無料 | フリー | フリー is ambiguous (freeware/free of charge). |
| no signup | 登録不要 | サインアップ不要 | |
| settings / appearance | 設定 / 外観 | 表示設定 | macOS システム設定 → 外観. |
| Light / Dark / System | ライト / ダーク / システム | 明るい / 暗い | macOS 外観モード. |
| System Settings, General, Login Items, Accessibility, Finder | システム設定, 一般, ログイン項目, アクセシビリティ, Finder | 環境設定 | macOS 13+ names. |
| keyboard shortcut | キーボードショートカット | ホットキー | Apple. |
| screen recording / screenshot | 画面収録 / スクリーンショット | 画面録画 | macOS (画面収録). |
| window | ウインドウ | ウィンドウ | Apple writes ウインドウ. |
| Private Relay | iCloudプライベートリレー | | Apple. |
| cases (nav) | 活用例 | ケース, 使用例 | Website section name. |
| endpoint, token, chunk, claim token, poll token | エンドポイント, トークン, チャンク, クレームトークン, ポーリングトークン | | Developer katakana; field names in code stay English. |
| Live / Reconnecting (status) | 接続済み / 再接続中 | ライブ, 接続中 | Status next to a dot. 接続中 was rejected on review: the same product shows 接続中… for "Connecting…", so a green dot with 接続中 reads as "still connecting". 接続済み is the finished state (Apple Bluetooth/Wi-Fi settings). |
| "closed for everyone", "lets no one else in" | もう誰も開けません / もう誰も参加できません | 全員に対して閉じられます, ほかの人は開けません | The English idiom calqued word for word reads as bureaucratic Japanese; say what happens to the reader: nobody can open / join any more. Same strength as the English. |
| #key (diagram tag) | #key — リンク内 | #鍵 | The tag imitates a URL fragment, so the Latin token stays; #鍵 looks like a hashtag. |
| Automation friendly | 自動化しやすい | 自動化に最適 | 最適 ("ideal") is a superlative the English does not make. |
| Locked on your device (step title) | お使いのデバイスでロック | 施錠 | 施錠 is for doors and padlocks; software uses ロック (Apple: 画面をロック). |
| The recipient can only read it (tile subtitle) | 受信者は閲覧のみ | 受信者は閲覧のみ可能です | Tile subtitles are labels, not sentences; 可能です is office prose. |
