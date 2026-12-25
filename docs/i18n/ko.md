# Korean (`ko`) — style and glossary

This page sets the rules for Bridge's Korean interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/ko.json`. Source: `en.json`. CLDR plural categories for `ko`: `other` only.

## Address form

One decision: **합니다체 for statements and questions, 하세요 for requests.** No 해요체 sentence endings in UI text.

- Why: Apple (iOS/macOS 한국어) and Slack 한국어 write system text in 합니다체 (`연결할 수 없습니다`, `메시지를 삭제했습니다`, `삭제하시겠습니까?`) and ask with 하세요 (`다시 시도하세요`, `설정에서 허용하세요`). Toss writes 해요체 (`송금했어요`), but Toss is a consumer finance brand voice; Bridge is a security tool whose Mac app sits inside macOS System Settings–style screens, next to Apple's own 합니다체. 하십시오 (`다시 시도하십시오`) is the older Apple form and reads stiff on the web; 해 주세요 is not used, so there is one request form.
- Confirmation questions use the honorific 시: `이 브리지를 영구적으로 삭제하시겠습니까?`, `무엇을 보내시겠습니까?`. Casual questions in help links use 나요: `코드는 어디에 있나요?`, `코드가 있나요?`, `이게 무슨 뜻인가요?` (Apple and Slack use 나요 for such links).
- The user is not named. 당신 is never used. Where English must show "you/your" as a label, use 나 / 내: sender name `나`, `내 기기`, `내 다른 기기`, `내 브리지로 돌아가기` (Apple: `나의 iPhone 찾기`, KakaoTalk `나`).
- The only exception to 합니다체: the mock-up chat bubbles on the Cases page (`cases.askPassword`, `cases.gotIt`, `cases.vpnPlease`) are messages between colleagues and are written in casual 해요체, as people really type them.
- Errors follow Apple: what failed (`…할 수 없습니다`), then what to do (`…하세요`).

## Tone

Short, calm, factual. No exclamation marks, no marketing superlatives the English does not have. Security statements are exact: `누구도 이 링크를 다시 열 수 없게 됩니다`, `서버는 키를 절대 받지 않습니다`, `종단 간 암호화됨`, never `완벽하게 안전합니다`.

## Buttons, titles and labels

- Buttons, menu items, tabs, segmented labels: noun or noun + verb noun, as Apple does: `삭제`, `완료`, `취소`, `공유`, `복사`, `수락`, `거절`, `다시 시도`, `파일 첨부`, `브리지 삭제`. Phrases with an object use the -기 form: `브리지 만들기`, `채팅 열기`, `링크 복사`, `여기서 받기`, `Mac용 다운로드`. Never 합니다 on a button.
- Titles and headings: noun phrases or Apple's -음/-됨 forms, no period: `브리지 삭제됨`, `브리지 만료됨`, `브리지를 복호화할 수 없음`, `페이지를 찾을 수 없음`, `요청이 너무 많음`. A full-sentence title is allowed where the English is a statement to a person: `누군가 비밀 정보를 공유했습니다`, `링크가 준비되었습니다`.
- Status in progress: `…중…` with a space before 중: `연결 중…`, `복호화 중… 45%`, `보내는 중…`, `다시 연결 중`.
- Hide / Show: `가리기` / `보기` (Apple: 암호 가리기).
- Korean has no letter case; Latin words keep the English casing (Wi-Fi, QR 코드, macOS, iPhone).

## Particles after Latin words and placeholders

- Brand and product names take the particle of their Korean reading: Bridge (브리지) → `Bridge를`, `Bridge가`, `Bridge로`; Passwork (패스워크) → `Passwork가`; Mac (맥) → `Mac용`; iPhone and iPad → `iPhone 및 iPad`.
- A placeholder never carries a particle that depends on the last sound (은/는, 이/가, 을/를, 와/과, 으로/로). Sentences are built so the particle after `{name}` is sound-neutral (`에`, `에서`, `에게`, `의`) or a noun stands between: `{name}에서 거절했습니다`, `{name}에 보내기`, `{name} 기기와 비교`, `{action} 버튼을 다시 누르세요`. The ugly fallback `을(를)` is not used.
- Device names (made-up nearby names) act as the subject with `에서`, as Korean UIs write it for apps and devices: `{name}에서 수락하기를 기다리는 중…`.

## Punctuation and spacing

- Korean spacing rules (띄어쓰기) apply; Latin words and digits are spaced as words: `Bridge 앱`, `QR 코드`, `6자 코드`.
- `.` ends every running sentence; buttons, titles, tabs, chips and labels have none.
- Quoted UI names (button labels): single curly quotes as Apple 한국어 does: `‘일치’를 누르세요`, `‘손쉬운 사용’ 권한`. Menu paths keep the arrow with non-breaking spaces of the English and no quotes: `시스템 설정 → 일반 → 로그인 항목`, `공유 → 코드`.
- The separator `·` stays (`일치 · 완료`, `{size} · 암호화됨`).
- The English dash `—` in running text becomes a period or a comma and two clauses. It stays in document titles (`Passwork Bridge — 개발자용`), screen-reader suffixes (`— 완료`), theme captions (`시스템 — 현재 다크`) and the download dialog lead.
- Parentheses with no space before them after Korean: `시스템(현재 다크)`, `메모 추가(선택 사항)`, `uploadId와 chunkBytes`.
- Ellipsis: one character `…`.
- Phone-only breaks (`<break></break>`, `<br></br>`) sit between two phrases (eojeol), never inside a word: `무엇을 <br></br>보내시겠습니까?`, `누군가 보안 채팅에 <break></break>초대했습니다`.

## Numbers and units

- Counters in the message: devices 대 (`기기 2대`, `2대 중 1대`), views 회 (`열람 1회`), days 일, hours 시간, minutes 분, letters 자 (`6자 코드`). Only `other` in plurals.
- "N of M": `{max}대 중 {joined}대`, `{total}자 중 {n}번째 글자`.
- Sizes keep a space before the unit as Apple prints them. Bytes are glued to the number: `{n}바이트`, `{n}비트`. A file is at most 100 MiB, a text at most 50 KB, and a file travels in chunks of 4 MiB.
- Relative time: `방금`, `5분 전`, `3시간 전`, `2일 전`. "In …": `<clock>…</clock> 후 지워짐`, `{countdown} 후 만료`.
- Dates, times and sizes produced by code go through `Intl` (`ko`).

## Glossary

| English | Korean | Rejected | Why / source |
|---|---|---|---|
| About (header link) | 소개 | Bridge 소개; 정보 | Short header word. Bridge 소개 is longer than the other header links. |
| bridge (the one-time object) | 브리지 | 브릿지, 다리, 링크 | National Institute of Korean Language loanword spelling is 브리지 (브릿지 is non-standard). 링크 is taken by "link". |
| Bridge, Bridge by Passwork, Passwork | not translated | — | Brand. |
| secret | 비밀 정보 | 시크릿, 비밀, 보안 정보 | Plain for non-developers; 시크릿 is DevOps jargon (Kubernetes), 비밀 alone sounds personal. Field labels: `비밀 정보`. |
| secure chat / secret chat | 보안 채팅 | 비밀 채팅, 시크릿 채팅 | One name for one feature (both English names mean it). Telegram's 비밀 대화 is a different feature. |
| chat / room / channel | 채팅 / 대화방 / 채널 | 방, 룸 | KakaoTalk 채팅방/대화방, Slack 채널. |
| view (one opening) / views | 열람; count `열람 #회`; limit `열람 횟수` | 조회, 보기, 뷰 | 열람 is the reading of a protected document (DRM: 열람 횟수 제한). 조회수 means public page hits; 보기 is the Show button. |
| view limit | 열람 횟수 한도 | 조회 제한 | |
| expires / time-to-live | 만료 (`만료까지`, `… 후 만료`); TTL = 유효 기간 | TTL, 만기 | Apple, Microsoft: 만료, 유효 기간. 만기 is finance. |
| expired | 만료됨 | 기간 지남 | |
| erase / erased | 지우기 / 지워짐, 지워집니다 | 소거, 말소 | Apple (`iPhone 지우기`). |
| destroyed (ciphertext) | 파기 | 파괴 | Security usage (데이터 파기). |
| delete / remove | 삭제; remove a file chip = 제거 | 지우기 | Apple, Microsoft. |
| link | 링크 | URL | |
| QR code | QR 코드 | QR | Apple 한국어. |
| connect code | 연결 코드 | 페어링 코드, 접속 코드 | Short; Apple uses 연결. |
| Nearby (tab, path) | 근처 (tab, `공유 → 근처`, `cases.nameNearby`); 근처 기기 (feature in running text) | 주변, 니어바이, 가까운 기기 | Apple 한국어 (`근처의 기기`), Telegram 한국어 (`근처의 사람`). Tab needs one short word. |
| device | 기기 | 장치, 디바이스, 단말 | Apple 한국어 uses 기기. 장치 is Microsoft/hardware wording. |
| other device | 상대 기기 / 다른 기기 / 내 다른 기기 | 상대방 기기 | 상대 for the other end of the exchange, 다른 for the sender label, 내 다른 for the person's own device. |
| other person | 상대방 | 상대편 | |
| recipient | 받는 사람 | 수신자, 수취인 | Apple Mail 한국어 (`받는 사람`). |
| guest / host | 게스트 / 호스트 | 손님, 주최자 | Zoom, Airbnb 한국어. |
| owner (of a bridge) | 만든 사람 (UI); 소유자 (API text: owner token) | 주인, 작성자 | 소유자 sounds legal in UI; owner token is a technical term (Microsoft: 소유자). |
| visitor | 방문자 | | |
| encrypt / encrypted | 암호화 / 암호화됨, 암호화된 | | Apple, Microsoft. |
| decrypt / decrypted | 복호화 / 복호화됨 | 해독, 해제 | KISA and Korean cryptography standards use 복호화; 해독 means breaking a cipher. |
| ciphertext / plaintext | 암호문 / 평문 | 암호화된 텍스트 | KISA terminology. "nothing kept in the clear" = `평문으로 보관되는 것은 없습니다`. |
| key (cryptographic) | 키; 암호화 키, 복호화 키 | 열쇠 (except the emoji name) | Korean security writing (KISA): 키. |
| wrap (a key) | 래핑 | 감싸기 | Key wrapping = 키 래핑. |
| zero-knowledge | 영지식 | 제로 날리지 | Cryptography term (영지식 증명). |
| end-to-end encrypted | 종단 간 암호화(됨) | E2E 암호화, 엔드투엔드 | Apple, WhatsApp and KakaoTalk 한국어. |
| post-quantum | 양자 내성 | 포스트 양자 | KISA / NIST Korean usage (양자내성암호). |
| one-time | 일회성 / 한 번만 | 원타임, 일회용 (except "one-time links" for developers: 일회용 링크) | Titles: `안전한 일회성 공유`. |
| self-destructing link | 자동 삭제 링크 | 자폭 링크 | Calque rejected. |
| download / upload | 다운로드 / 업로드 | 내려받기 | Apple, Microsoft. |
| share | 공유 | 쉐어 | Apple. |
| copy / copied | 복사 / 복사됨 | | Apple. |
| send / receive | 보내기 / 받기 | 전송 / 수신 (buttons) | Apple Mail 한국어 (보내기, 받은 편지함). 전송 used in running text only. |
| accept / decline | 수락 / 거절 | 승인 / 거부 | AirDrop 한국어: 수락 / 거절. |
| offer (nearby / connect) | 요청 | 오퍼, 제안 | Neutral for secrets and chats. |
| Match / They match / Not the same | 일치 / 일치함 / 일치하지 않음 | 맞음, 다름 | Apple (암호 일치). |
| Try again (button) | 다시 시도 | 재시도 | Apple. Running text: `다시 시도하세요`. |
| Done / Cancel / Close / Dismiss | 완료 / 취소 / 닫기 / 닫기 | | Apple. |
| Hide / Show | 가리기 / 보기 | 숨기기 / 표시 | Apple (암호 가리기). 숨기기 is used by Apple for hiding apps/windows. |
| open source | 오픈 소스 | 오픈소스, 공개 소스 | Microsoft terminology spaces it. |
| free | 무료 | 프리 | |
| no signup | 가입 불필요 | 회원가입 없음 | |
| settings / appearance | 설정 / 화면 모드 | 외관, 모양 | macOS 13+ 시스템 설정 → 화면 모드. |
| Light / Dark / System | 라이트 / 다크 / 시스템 | 밝게 / 어둡게 | macOS 화면 모드 (라이트, 다크, 자동); "System" kept as 시스템 since the option is named after the system. |
| System Settings, General, Login Items, Accessibility, Finder | 시스템 설정, 일반, 로그인 항목, 손쉬운 사용, Finder | 시스템 환경설정, 접근성 | macOS 13+ names in Korean. |
| selection (macOS) | 선택 항목 | 선택 영역 | Apple. |
| keyboard shortcut | 키보드 단축키 | 핫키 | Apple. |
| screen recording / screen sharing / screenshot | 화면 기록 / 화면 공유 / 스크린샷 | 화면 녹화 | macOS / iOS 한국어 (화면 기록). |
| window | 윈도우 | 창 | Apple 한국어 writes 윈도우. |
| restart | 재시동 | 재부팅, 다시 시작 | Apple 한국어 (재시동). |
| Private Relay | iCloud 비공개 릴레이 | 프라이빗 릴레이 | Apple. |
| cases (nav) | 활용 사례 | 케이스, 사용 예 | Website section name. |
| endpoint, token, chunk, claim token, poll token, envelope | 엔드포인트, 토큰, 청크, 클레임 토큰, 폴링 토큰, 봉투 | | Developer usage; field names in code stay English. |
| Live / Reconnecting (status) | 실시간 / 다시 연결 중 | 라이브 | Status next to a dot. |
