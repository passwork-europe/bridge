# Hindi (`hi`): style and glossary

This page sets the rules for Bridge's Hindi interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/hi.json`. Source: `en.json`. Standard Hindi in Devanagari, in the mixed Hindi-English register that Indian users see every day on their phones (Google, Android, WhatsApp, YouTube, Paytm in Hindi), not the Sanskritised register of government forms. Digits are Latin (0-9): the app formats with `hi-u-nu-latn`, as Google and Apple Hindi UIs do.

## Address form: आप

One decision for the whole product: **आप**, never तुम or तू.

Why: every interface Bridge's users know addresses them with आप in Hindi.

- Apple iOS/macOS Hindi: "आप … कर सकते हैं", "फिर से कोशिश करें".
- Google (Android, Gmail, Google Pay, Chrome) Hindi: "आपका डिवाइस", "शेयर करें", "फिर से कोशिश करें".
- Slack, WhatsApp and Microsoft Hindi: आप with the -एं/-ें imperative.
- तुम would read over-familiar in a security tool; तू is impossible in UI.

Forms: imperative with -एं/-ें ("खोलें", "भेजें", "चुनें", "दबाएं", "डालें", "आज़माएं"), possessive "आपका/आपकी", plural verb agreement for आप ("आप … कर सकते हैं"). The other person is "दूसरा व्यक्ति", referred to with the respectful plural ("उनके जुड़ते ही", "वे जुड़ते हैं"). Nearby device names (made-up names like "Teal Otter") take masculine agreement, after "डिवाइस" ("{name} आपको एक सीक्रेट भेजना चाहता है").

Hindi has no letter case: Latin words keep their English casing (Wi-Fi is written "वाई-फ़ाई", but iPhone, macOS, Finder, SSH, VPN, CI stay Latin).

## Tone

Short, plain, friendly, exact. No marketing superlatives that the English does not have. Security statements are exact: "एंड-टू-एंड एन्क्रिप्टेड", "ज़ीरो-नॉलेज", "सिर्फ़ इसी डिवाइस पर डिक्रिप्ट किया गया", "इसके बाद कोई भी यह लिंक नहीं खोल पाएगा" — never stronger or weaker than the source.

Errors follow Google/Apple Hindi: what happened in the passive ("… नहीं हो सका", "… नहीं किया जा सका"), then what to do ("फिर से कोशिश करें"). "कृपया" only where English has "please".

## Buttons, titles and labels

- Buttons and menu items: object + verb in the -एं/-ें form, as Google and Apple Hindi do ("लिंक कॉपी करें", "ब्रिज डिलीट करें", "फ़ाइल डाउनलोड करें", "चैट खोलें"). A bare verb stays a verb: "शेयर करें", "भेजें", "रद्द करें", "बंद करें", "हो गया".
- Titles: a phrase or a statement without "।" ("ब्रिज डिलीट हो गया", "पेज नहीं मिला", "यह सुरक्षित क्यों है"). A title that asks ends with "?".
- Progress: "… हो रहा है…" / "… जा रहा है…" ("कनेक्ट हो रहा है…", "डिक्रिप्ट हो रहा है… 45%").
- Hide/show toggles: "छिपाएं" / "दिखाएं" (Google Hindi: "पासवर्ड दिखाएं").
- Diagram labels and tags stay a word or two ("अपलोड", "डाउनलोड", "डिक्रिप्टेड", "लिंक में").

## Punctuation and spacing

- Running sentences end with the पूर्ण विराम "।" (no space before it), as Apple and Google Hindi do. "?" and "!" as in English. Strings that have no final full stop in English get none.
- Quotation marks: “…” (curly double). Button names inside a sentence are quoted: “मेल खाते हैं” दबाएं, “डाउनलोड करें” दबाएं.
- Dash: spaced em dash " — " where the English has one; screen-reader suffixes keep the leading dash ("— पूरा हुआ").
- Ellipsis: one glyph "…", attached to the word ("कनेक्ट हो रहा है…").
- Menu paths keep the arrows and the spacing of the English: "शेयर करें → कोड", "सिस्टम सेटिंग्ज़ → सामान्य → लॉगिन आइटम".
- Nukta is written in loanwords as Google writes them: फ़ाइल, फ़ोन, ज़ीरो, ज़्यादा, सिर्फ़, वाई-फ़ाई, रेफ़रेंस.
- Nasalisation uses the anusvara (Google style): यहां, वहां, पाएं, दबाएं, कहां, चांद. One spelling everywhere.
- No ZWJ/ZWNJ or other invisible characters.
- Phone-only breaks (`<break></break>`, `<br></br>`) sit at a phrase boundary: "किसी ने आपके साथ / सुरक्षित चैट खोली है", "आप क्या / भेजना चाहेंगे?", "पासवर्ड, / टेक्स्ट या फ़ाइल शेयर करें".
- `<rest>` parts (dropped on phones) are put first in Hindi word order, so the verb that remains works alone: "`<rest>इस डिवाइस पर </rest>पाएं`" → "पाएं".

## Numbers and units

- Numbers, dates, times, sizes and percentages come from `Intl` with `hi-u-nu-latn` (Latin digits, Indian grouping 1,23,456). Never written in the strings.
- Units stay as English writes them: KB, MB, MiB, बाइट for bytes in running text.
- Time units are written out: "10 मिनट", "1 घंटा", "3 घंटे", "1 दिन". Relative time: "अभी-अभी", "5 मिनट पहले", "1 घंटा पहले", "3 घंटे पहले", "2 दिन पहले".
- "N of M": "{max} में से {joined} डिवाइस".
- Plural forms (CLDR `hi`): `one` (0 and 1) and `other`. Most nouns here do not inflect for number in the direct case (डिवाइस, व्यू, दिन, मिनट), so both forms are often equal; घंटा/घंटे and verb agreement ("जुड़ सकता है"/"जुड़ सकते हैं") differ.

## Glossary

| English | Hindi | Rejected | Why / source |
|---|---|---|---|
| About (header link) | परिचय | इसके बारे में | Short header word. इसके बारे में is longer than the other header links. |
| bridge (the one-time object) | ब्रिज (m.), pl. ब्रिज | पुल; लिंक | The object carries the product's name, like ブリッジ in Japanese and "Bridge" in German. "पुल" reads literal; not every bridge is a link (chats, channels). Masculine, after लिंक/पुल. |
| Bridge, Bridge by Passwork, Passwork | not translated (Latin) | — | Brand. "Bridge" in Latin = the app, "ब्रिज" in Devanagari = the object. |
| secret | सीक्रेट (m.) | गुप्त जानकारी; रहस्य | Short, the loanword users know from "सीक्रेट चैट" (Telegram Hindi); "रहस्य" is a mystery, "गुप्त जानकारी" too long for buttons. |
| secure chat / secret chat | सुरक्षित चैट / सीक्रेट चैट | — | "सुरक्षित" is Google/WhatsApp Hindi for secure; Telegram Hindi "सीक्रेट चैट". |
| chat | चैट (f.) | बातचीत | WhatsApp/Google Hindi "चैट". "बातचीत करें" only for the verb "talk". |
| room | रूम (m.) | कमरा | Google Meet/Clubhouse Hindi keep "रूम"; "कमरा" is a physical room. |
| channel | चैनल (m.) | माध्यम | YouTube/Telegram Hindi. |
| message | मैसेज (m.) | संदेश | Google Messages and WhatsApp Hindi say "मैसेज"; "संदेश" is Apple's and formal. |
| view / views (one opening) | व्यू (m.), pl. व्यू | दृश्य; बार देखा गया | YouTube Hindi "व्यू"; "दृश्य" is a scene. |
| view limit | व्यू की सीमा | — | |
| expires / expiry / time-to-live | अवधि खत्म होना / अवधि / तय अवधि | एक्सपायर; समाप्ति; TTL | "अवधि" (period) is the everyday word for validity; "खत्म" is colloquial and short, "समाप्त" is formal. Label in front of a span: "अवधि". |
| erase / erased | मिटाना / मिट जाना | हटाना | Google Hindi "मिटाएं" for clearing data; kept for automatic erasure. |
| delete | डिलीट करें | मिटाएं | WhatsApp/Android Hindi "डिलीट करें"; distinct from erase, as in the English. |
| remove | हटाएं | — | Google Hindi. |
| link | लिंक (m.) | कड़ी | Google, WhatsApp. |
| QR code | QR कोड | क्यूआर कोड | Google Pay/Paytm Hindi write the letters in Latin. |
| connect code / code | कनेक्ट कोड / कोड | संपर्क कोड | Matches the button "कनेक्ट करें". |
| connect | कनेक्ट करें | जोड़ें | Android Hindi "कनेक्ट करें" for devices and networks; "जुड़ना" used for joining ("डिवाइस जुड़ गया"). |
| join | जुड़ना | शामिल होना | Google Meet Hindi "जुड़ें"; shorter. |
| Nearby | आस-पास | नियरबाय | Google's Hindi Nearby Share: "आस-पास शेयर करें". |
| device | डिवाइस (m.) | उपकरण | Google/Android Hindi "आपका डिवाइस". |
| recipient | पाने वाला | प्राप्तकर्ता | Google Pay Hindi; "प्राप्तकर्ता" is formal. |
| guest / host | मेहमान / होस्ट | अतिथि | Google Meet Hindi "होस्ट"; "मेहमान" everyday. |
| owner | मालिक | स्वामी | Google Drive Hindi "मालिक". |
| you (sender label) | आप | मैं | Follows आप; English "You" is second person. |
| receive (button) | पाएं | प्राप्त करें; रिसीव करें | Google Hindi "पाएं"; short in tiles and tabs. Received: "मिल गया/मिल गई". |
| encrypt / decrypt | एन्क्रिप्ट करना / डिक्रिप्ट करना | कूटबद्ध करना | WhatsApp/Google Hindi "एन्क्रिप्ट". |
| encrypted | एन्क्रिप्टेड | कूटबद्ध | WhatsApp Hindi "एंड-टू-एंड एन्क्रिप्टेड". |
| ciphertext / encrypted data | एन्क्रिप्टेड डेटा | सिफ़रटेक्स्ट | Users understand "एन्क्रिप्टेड डेटा"; API field names stay in code. |
| plaintext / in the clear | सादा टेक्स्ट / बिना एन्क्रिप्शन के | प्लेनटेक्स्ट | Plain meaning. |
| key (crypto) | कुंजी (f.) | की; चाबी | Microsoft Hindi "कुंजी". "की" would collide with the postposition की. |
| key (keyboard) | कुंजी | की; बटन | Microsoft Hindi. |
| key (emoji 🔑) | चाबी | — | The everyday object word. |
| wrap (a key) | रैप करना | लपेटना | Technical term kept as loanword. |
| zero-knowledge | ज़ीरो-नॉलेज | शून्य-ज्ञान | Indian security marketing keeps the term. |
| end-to-end encrypted | एंड-टू-एंड एन्क्रिप्टेड | शुरू से अंत तक कूटबद्ध | WhatsApp Hindi. |
| post-quantum | पोस्ट-क्वांटम | क्वांटम-सुरक्षित | Exact; "क्वांटम-सुरक्षित" would be stronger. |
| download / upload | डाउनलोड करें / अपलोड | — | Google/Apple Hindi. |
| share | शेयर करें | साझा करें | Google/WhatsApp Hindi "शेयर करें"; "साझा करें" is Apple's formal form. |
| copy / copied | कॉपी करें / कॉपी हो गया | प्रतिलिपि | Google Hindi. |
| show / hide | दिखाएं / छिपाएं | — | Google Hindi ("पासवर्ड दिखाएं"). |
| accept / decline | स्वीकार करें / अस्वीकार करें | मानें | Google/Android Hindi call and share prompts. |
| match (emoji compare) | मेल खाते हैं / मेल नहीं खाते | मैच | Plain Hindi idiom; button and sentence agree. |
| attach | अटैच करें | संलग्न करें | Gmail Hindi "अटैच करें". |
| open source | ओपन सोर्स | मुक्त स्रोत | Indian tech press. |
| free | मुफ़्त | निःशुल्क | Google Play Hindi "मुफ़्त". |
| no signup | बिना साइन अप | बिना पंजीकरण | Google Hindi "साइन अप". |
| account | अकाउंट | खाता | Google Hindi "Google अकाउंट". |
| settings | सेटिंग | सेटिंग्ज़ | Google/Android Hindi "सेटिंग". macOS names keep Apple's spelling ("सिस्टम सेटिंग्ज़"). |
| appearance | दिखावट | रूप | Chrome Hindi "दिखावट". |
| light / dark / system | लाइट / डार्क / सिस्टम | हल्का / गहरा | YouTube/Android Hindi "डार्क थीम". |
| keyboard shortcut | कीबोर्ड शॉर्टकट | कुंजीपटल शॉर्टकट | Google/Microsoft Hindi. |
| System Settings, General, Login Items, Accessibility | सिस्टम सेटिंग्ज़, सामान्य, लॉगिन आइटम, ऐक्सेसिबिलिटी | — | macOS Hindi names (to be confirmed against a Hindi Mac). Finder stays "Finder". |
| iCloud Private Relay | iCloud प्राइवेट रिले | — | Apple Hindi product name. |
| screen recording / screenshots | स्क्रीन रिकॉर्डिंग / स्क्रीनशॉट | — | Android Hindi. |
| Wi-Fi | वाई-फ़ाई | Wi-Fi | Google and Apple Hindi. |
| phone | फ़ोन | — | |
| press (in prose) | दबाएं | टैप करें; क्लिक करें | Neutral across touch and mouse; Mac-only settings say "क्लिक करें". |
| endpoint | एंडपॉइंट | — | Developer loanword. |
| token | टोकन | — | API names (owner, claim, poll) stay Latin. |
| chunk (file part) | हिस्सा | चंक | Plain word. |
| request (API, rate limit) | अनुरोध | रिक्वेस्ट | Google Hindi "बहुत ज़्यादा अनुरोध". |
| Cases (nav) | उदाहरण | यूज़ केस | Short nav label meaning "examples". |

## Kept identical to English on purpose

`brand.full`, `nav.byPassworkShort` (brand lock-up), `nearby.deviceWindows` ("Windows PC": product names stay Latin), and the placeholder-only messages `homePage.docTitle`, `http.unreachableDetail`, `nearby.deviceBrowser`, `shortcutBlock.chipLabel`. All of them are already listed in `untranslated.json`.
