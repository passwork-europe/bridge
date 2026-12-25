# Arabic (`ar`): style and glossary

This page sets the rules for Bridge's Arabic interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Modern Standard Arabic, neutral, readable from Morocco to the Gulf. Right-to-left. Latin digits (0-9), because `Intl` runs as `ar-u-nu-latn` and codes, times and sizes must read the same as on the other screen.

## Address

One decision: **second person masculine singular, formal MSA**, the form Apple (iOS/macOS Arabic), Google and Microsoft use for the generic user ("أدخل الرمز", "اضغط «متطابقة»", "انسخ ما تحتاج إليه"). No dual/plural "you", no feminine forms, no "حضرتك". Possessive suffix `ـك` ("سرك", "جهازك").

## Tone

Calm, plain, short sentences. No colloquial words, no exaggerated politeness; "يُرجى" only where English says "Please". Security statements are translated exactly: "لا يحصل الخادم على المفتاح أبدًا", not stronger, not weaker.

## Grammar by place

- **Buttons, menu items, tab-like actions, tooltips:** verbal noun (masdar), as Apple does: "نسخ", "مشاركة", "إلغاء", "تنزيل", "حذف الجسر", "إنشاء جسر", "فتح الدردشة". "Done" is "تم".
- **Instructions and hints in a sentence:** imperative: "امسح الرمز", "أرسل هذا الرابط", "افتح Bridge".
- **Progress statuses:** "جارٍ …" + masdar, ending with the ellipsis character: "جارٍ فك التشفير…".
- **Errors "Could not X":** "تعذّر + masdar": "تعذّر نسخ الرابط." Then "حاول مرة أخرى." Button "Try again" is the masdar "إعادة المحاولة".
- **Step titles in flow cards:** masdar for the owner's actions ("التشفير على هذا الجهاز"), passive past/present for what happens ("يُفتح الجسر هنا", "فُكّ التشفير على هذا الجهاز").
- Passive verbs carry the damma (يُشفَّر، يُمحى، يُفتح) where the bare form would be misread. Otherwise diacritics are not written, except tanween on adverbs (أبدًا، فورًا، أيضًا) and shadda where it disambiguates (تعذّر، مشفّر، سرًّا).

## Capitalisation, punctuation, spacing

- No capitals in Arabic; Latin names keep theirs (Bridge, Wi-Fi, iCloud, QR).
- Arabic comma "،", semicolon "؛", question mark "؟". Colon and full stop are the Latin ones.
- Quotes: guillemets « » for UI labels and feature names in a sentence: اضغط «متطابقة», ميزة «بالجوار». JSON values from the API stay in ASCII quotes.
- The dash "—" and the middle dot "·" are kept as in English, with spaces.
- Menu paths use a **left-pointing arrow** in RTL with non-breaking spaces: "مشاركة ← رمز", "إعدادات النظام ← عام ← عناصر تسجيل الدخول".
- No bidi or zero-width marks in strings. Latin words sit inline; the markup isolates numbers, codes and links. The conjunction "و" is attached to a following Latin word without a space ("iPhone وiPad", "sessionId وcode"), as Apple writes it.
- "for Mac" is "لـ Mac" (prefix with tatweel and a space before a Latin word).

## Numbers and plurals

- Latin digits; sizes keep `KB`, `MB`, `MiB` because `formatBytes` prints those units in every language and limits must match what the app shows.
- Arabic has six plural forms, all spelled out in every plural message: `zero` (0) `# يوم`, `one` → the word with "واحد/واحدة" and no digit (يوم واحد، مشاهدة واحدة), `two` → the dual without digit (يومان/يومين، مشاهدتان، جهازان/جهازين), `few` (3-10) → plural (# أيام، # مشاهدات، # أجهزة), `many` (11-99) → singular accusative with tanween (# يومًا، # جهازًا), `other` (100-102…) → singular genitive (# يوم، # مشاهدة).
- The dual follows case: nominative "جهازان" alone, genitive "جهازين" after "من" (joinedCount) or "بإمكان" (canJoin).
- Relative time uses "قبل": قبل دقيقة، قبل ساعتين، قبل 5 دقائق. "just now" = "قبل لحظات" (reads well after "غادر").

## Glossary

| English | Arabic | Rejected | Source / reason |
|---|---|---|---|
| About (header link) | حول | حولنا; نبذة | Short header word, as Apple's About. حولنا is a company page. |
| bridge (the one-time object) | جسر، الجسر، الجسور | رابط (clashes with link), عنصر, مشاركة | Product metaphor kept, literal and short; "حذف الجسر" reads naturally |
| Bridge, Bridge by Passwork, Passwork | unchanged, Latin | — | brand |
| secret | سر، سرًّا، سرك | بيانات سرية (long), سرية | common word; used in the tagline as plural "الأسرار" |
| password | كلمة سر | كلمة مرور | Apple Arabic uses "كلمة السر"; both exist, one is chosen everywhere |
| view / views | مشاهدة / مشاهدات | مرة فتح، عرض | "عرض" collides with "offer" (العرض) and "show"; مشاهدة is YouTube/Telegram usage |
| view limit | حد المشاهدات | — | |
| expires / expiry / time-to-live | تنتهي الصلاحية / الصلاحية / مدة الصلاحية | ينقضي، مدة البقاء | Apple: "تنتهي صلاحية" |
| Expires in | تنتهي الصلاحية خلال | — | |
| erase / erased | يُمحى / محو | يُمسح | "محو" is Apple's word for Erase |
| delete / remove | حذف / إزالة | مسح | Apple |
| link | رابط | وصلة | Apple, Microsoft |
| QR code | رمز QR | كود QR، باركود | Apple Arabic |
| connect code / code | رمز الربط / رمز | كود، رمز الاتصال, رمز الإقران | "اتصال" means network connection; "رمز" is Apple's word for code |
| Connect (button) | ربط | اتصال، توصيل | pairs with رمز الربط |
| token (API) | رمز مميز | توكن | Microsoft Terminology |
| claim token / poll token | رمز المطالبة / رمز الاستطلاع | — | technical table only |
| Bearer owner token (API table) | رمز المالك (Bearer) | Bearer برمز المالك | the Arabic noun first, the HTTP scheme in brackets; "Bearer برمز" mixed two grammars |
| names are made up (Nearby) | الأسماء عشوائية | مُختلَقة | "مختلق" connotes falsehood |
| Nearby | بالجوار (tab and feature, «بالجوار» in sentences) | قريب، الأجهزة القريبة (too long for the tab) | short, natural "in the vicinity" |
| device | جهاز، أجهزة | — | Apple |
| this device / the other device | هذا الجهاز / الجهاز الآخر | — | |
| chat / secure chat | دردشة / دردشة آمنة | محادثة | WhatsApp/Telegram Arabic "دردشة" |
| room / channel | غرفة / قناة | — | |
| recipient | المستلم | المتلقي | Apple Mail |
| guest / host / owner | الضيف / المضيف / المالك | — | |
| encrypt / decrypt / encrypted | تشفير / فك التشفير / مشفّر | إلغاء التشفير | Apple, Microsoft |
| ciphertext / plaintext | النص المشفّر / نص غير مشفّر | نص مُعمّى | Microsoft |
| key | مفتاح | — | |
| wrapped key | المفتاح المغلّف | المفتاح الملفوف | |
| zero-knowledge | معرفة صفرية | انعدام المعرفة | security-vendor usage |
| end-to-end encrypted | مشفّر تمامًا بين الطرفين | من طرف إلى طرف | WhatsApp Arabic |
| post-quantum | المقاوم للحوسبة الكمّية | ما بعد الكم | understood without background |
| download / upload | تنزيل / رفع | تحميل (ambiguous: used for both) | Apple: تنزيل |
| share | مشاركة | — | Apple |
| copy / copied | نسخ / تم النسخ | — | Apple |
| open source | مفتوح المصدر | — | |
| source code | الشيفرة المصدرية | الكود المصدري | Microsoft |
| code (programming) | الشيفرة | الكود | Microsoft |
| endpoint | نقطة نهاية | — | Microsoft |
| settings / System Settings | الإعدادات / إعدادات النظام | التفضيلات | macOS Ventura+ Arabic |
| Accessibility / Login Items / General | تسهيلات الاستخدام / عناصر تسجيل الدخول / عام | — | macOS Arabic |
| iCloud Private Relay | «الترحيل الخاص» في iCloud | — | Apple Arabic |
| Finder | Finder | — | Apple keeps it Latin |
| appearance / light / dark / system | المظهر / فاتح / داكن / النظام | — | macOS Arabic |
| keyboard shortcut | اختصار لوحة المفاتيح | — | Apple |
| clipboard | الحافظة | — | Apple, Microsoft |
| tab (browser) | علامة تبويب | لسان | Apple Safari |
| Match / They match | متطابقة | تطابق | the button states the fact, like English |
| Accept / Decline | قبول / رفض | — | Apple |
| no signup | بلا تسجيل | — | |
| Cases (nav) | الاستخدامات | حالات الاستخدام (long) | |
| For developers | للمطورين | — | |
