# Spanish (`es`): style and glossary

This page sets the rules for Bridge's Spanish interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/es.json`. Source: `en.json`. Neutral international Spanish: one text for Spain and Latin America, no regionalisms, no vosotros.

## Address form: tú

One decision for the whole product: **tú**, never usted.

Why: the products Bridge's users know in this place all say tú in Spanish.

- Apple's Spanish UI (both Spain and Latin America) addresses the user with tú: “Inténtalo de nuevo”, ““App” quiere enviarte notificaciones”, apple.com/es and /mx: “Descubre…”, “Compra…”.
- Slack's Spanish UI says tú (“Escribe tu correo electrónico”, “Ya puedes…”), as do Telegram, WhatsApp, Notion and Google.
- Usted is still found in banking and government software; it would read stiff next to Apple's own system dialogs in the Mac and iPhone apps.

Forms: imperative tú (“Revisa”, “Escribe el código”, “Inténtalo de nuevo”), possessives “tu/tus”, “contigo”, “te”. Plural you (vosotros/ustedes) never appears; the other party is “la otra persona”.

Regional neutrality: prefer words both regions use. “Teléfono” (not móvil/celular), “equipo” for a computer (not ordenador/computadora, as Microsoft's neutral Spanish does), “portátil”, “en tiempo real” (not en directo/en vivo), “expira” (not caduca/vence) for the timer and for a lapsed offer, “computación cuántica”. Typing is “escribir” (“Escribe el código”, “{device} escribió tu código”): “introducir” is Spain, “ingresar” is Latin America. Checking is “revisar” (“Revisa tu conexión”): “comprobar” leans Spain. “Intenta cerrar…” rather than Spain's “prueba a cerrar…”; “prueba con un código nuevo” is fine everywhere. “En el camino” (not “por el camino”) for “on the way”; “localmente” (not “en local”); “centro de impresión” (not “copistería”). Preterite for recent past (“Usaste la última vista”, “Alguien compartió…”), which reads natural everywhere.

## Tone

Short, plain, friendly, exact. No marketing superlatives the English does not have. Security statements are exact: “cifrado de extremo a extremo”, “conocimiento cero”, “descifrado solo en este dispositivo”, “nadie podrá volver a abrir el enlace” — never stronger or weaker than the source.

Errors follow Apple's Spanish: what happened, then what to do. “No se pudo … . Inténtalo de nuevo.” “Por favor” only where English has “please” in a conversational line; English “Please try again” in errors becomes plain “Inténtalo de nuevo.” (Apple style).

## Capitalisation

- Sentence case everywhere: only the first word and proper names are capitalised (“Crear bridge”, “Copiar enlace”, “Límite de vistas alcanzado”). No English title case.
- Buttons and menu items: infinitive (“Copiar enlace”, “Eliminar bridge”, “Descargar archivo”, “Abrir chat”), as Apple and Microsoft do. Calls to action inside a sentence or a card use the tú imperative (“Introdúcelo”, “Comparte este bridge”).
- Step titles in the progress guides are infinitives or short statements, no final full stop.
- Small lowercase status lines stay lowercase (“conectado”, “reconectando”, “descifrado”, “hace un momento”).

## Punctuation and spacing

- Opening marks are mandatory: ¿…? and ¡…!, also when a placeholder starts the sentence (“¿{from} muestra los mismos cuatro?”).
- Quotation marks: “…” (curly double), as Apple's Spanish UI writes them. Button names inside a sentence are quoted (pulsa “Coinciden”); feature name “Cerca” is quoted in prose so it is not read as the adverb.
- Where English uses a spaced em dash to join two clauses, Spanish uses a colon or a semicolon (“No hay nada aquí: el propietario eliminó el secreto.”). The em dash stays only as the title separator (“Passwork Bridge — página no encontrada”) and in screen-reader suffixes (“— completado”).
- Ellipsis: one glyph “…”, attached to the word (“Conectando…”).
- Menu paths: non-breaking spaces around “→” (“Compartir → Código”, “Ajustes del Sistema → General → Ítems de inicio”).
- No comma between a short subject and its verb; comma after a fronted adverbial (“En el otro dispositivo, abre…”).

## Numbers and units

- Numbers, dates, times, sizes and percentages come from `Intl` with `es` (1234,5; 1.000.000; 45 %; 2,4 MB). Never written in the strings.
- Units as Spanish writes them, which here equals English: KB, MB, MiB, bytes, “min”, “h” (no full stop: SI symbols). Days and hours are written out: “1 día”, “3 días”, “1 hora”.
- “El tamaño máximo es de 100 MB”, “supera los {mb} MB”.
- Plural forms (CLDR `es`): `one`, `many`, `other`. `many` is used for large round numbers (1 000 000 and up in compact/exponent form) and takes “de” before a noun: `many {# de días}`. Abbreviated units take no “de” (`many {hace # h}`).

## Glossary

| English | Spanish | Rejected | Why / source |
|---|---|---|---|
| About (header link) | Acerca de | Sobre nosotros | Apple Spanish About. “Sobre nosotros” is a company page. |
| bridge (the one-time object) | el bridge, pl. los bridges (lowercase) | puente; enlace | “Eliminar puente” reads literal and odd; the object carries the product's name, as Spanish UIs keep “tuit” or “story”. Not every bridge is a link (chats, channels), so “enlace” is wrong. Masculine, like most borrowed nouns. |
| Bridge (the product) | Bridge (no article: “Abre Bridge”) | – | Brand, not translated. Capital vs. lowercase tells the app from the object. |
| secret | secreto | Secret; texto secreto | Plain word. |
| view / views (one opening) | vista / vistas | visualización; apertura | Short enough for the “1 día · 1 vista” button; Microsoft and YouTube (Latin America) “vistas”. “Visualizaciones” is twice as long; “apertura” is unusual as a count. |
| expires in / expiry | Expira en / caducidad | Caduca en; Vence en | “Expira” is understood the same in Spain and Latin America (Microsoft neutral Spanish); “caducidad” for the noun in the panel name, as Google and Microsoft write “fecha de caducidad”. |
| time-to-live | tiempo de vida | TTL; período de vida | Microsoft Terminology “período de vida (TTL)”; “tiempo de vida” is the common form in Spanish networking texts. |
| link | enlace | vínculo; link | Apple, Google, Slack Spanish: “enlace”, “Copiar enlace”. |
| QR code | código QR | QR | Apple Spanish (“Escanear código QR”). |
| connect code / code | código de conexión / código | código de vinculación | Matches the button “Conectar”. |
| connect (button) / pair (prose) | Conectar / vincular | emparejar; enlazar | Apple and Google Spanish use “vincular” for pairing a device in prose; “emparejar” is Microsoft/Bluetooth Spain. |
| Nearby | Cerca (quoted as a feature in prose: “Cerca”) ; “dispositivo cercano” | Nearby; Dispositivos cercanos | Short tab label; Apple Spanish AirDrop says “dispositivos cercanos”, the prose follows that. |
| device | dispositivo | aparato | Apple, Microsoft. |
| computer (device kind) | equipo; “PC con Windows”, “Equipo con Linux” | ordenador; computadora | Microsoft's neutral Spanish “equipo” avoids the Spain/Latin America split. |
| phone / laptop | teléfono / portátil | móvil; celular; laptop | Neutral words understood in every region. |
| chat / secure chat / secret chat | chat / chat seguro / chat secreto | conversación | Telegram Spanish “Chat secreto”; WhatsApp, Slack “chat”. |
| room (chat for two) | sala | habitación; cuarto | Zoom, Teams, Matrix Spanish “sala”. |
| channel (receive) | canal | – | Telegram, Slack Spanish “canal”. |
| recipient | destinatario | receptor | Apple Mail/Messages “destinatario”. |
| guest / host | Invitado / Anfitrión | Huésped; Host | Zoom, Teams, Apple SharePlay Spanish “anfitrión”. |
| owner | propietario | dueño; creador | Google Drive Spanish “Propietario”. |
| you (sender label) | Tú | Yo | Follows the tú address, as English “You”. |
| encrypt / decrypt | cifrar / descifrar | encriptar / desencriptar | Apple, Microsoft, RAE: “cifrar”; “encriptar” is a calque. |
| ciphertext | texto cifrado | criptograma | Common in Spanish security texts, Microsoft Terminology. |
| plaintext / in the clear | texto sin cifrar / sin cifrar | texto plano; en claro | Users understand “sin cifrar”; “texto plano” is also plain text format. |
| key | clave | llave; key | Apple, Microsoft (“clave de cifrado”). “Llave” only for the 🔑 emoji name. |
| wrap (a key) | envolver; “clave envuelta” | encapsular | Spanish NIST/CCN texts: “envoltura de claves (key wrapping)”. |
| zero-knowledge | conocimiento cero | zero-knowledge | Spanish security vendors' pages (“cifrado de conocimiento cero”). |
| end-to-end encrypted | cifrado de extremo a extremo | cifrado punto a punto | WhatsApp, Signal, Apple Spanish. |
| post-quantum | poscuántico | post-cuántico; resistente a la computación cuántica | RAE prefix “pos-”; “resistente” would be stronger than the source. |
| download / upload | descargar, descarga / subir, subida | bajar; cargar | Apple and Google Spanish buttons “Descargar”; Google Drive “Subir”. |
| share | compartir / Compartir | – | Apple's share sheet “Compartir”. |
| copy / copied | copiar / Copiado | – | Apple. |
| show / hide | mostrar / ocultar | enseñar; esconder | Apple (“Mostrar contraseña”). |
| accept / decline | Aceptar / Rechazar | Declinar | Apple FaceTime/AirDrop Spanish. |
| match (emoji compare) | Coinciden / No coinciden | Igual; Correcto | Apple Spanish for verification codes: “los códigos coinciden”. |
| done | Listo | OK; Hecho | Neutral; “Hecho” is a calque. |
| try again (button) | Reintentar; in sentences “Inténtalo de nuevo.” | Volver a intentar | Microsoft/Google button; Apple sentence. |
| open source | de código abierto | open source; código libre | Standard Spanish term (OSI, Wikipedia). |
| free | gratis | gratuito (fine in prose); libre | App Store Spanish “Gratis”. |
| no signup | sin registro | sin inicio de sesión | Signup is “registro”, not signing in. |
| settings | Ajustes | Configuración; Preferencias | Apple's Spanish (`es`) name, matches the Mac and iPhone apps. |
| appearance / light / dark / system | Apariencia / Claro / Oscuro / Automático | Sistema | macOS Spanish appearance options. |
| keyboard shortcut | atajo de teclado | función rápida de teclado; shortcut | Google, Slack, Microsoft Spanish; shorter than Apple's “función rápida”. |
| System Settings, General, Login Items, Accessibility, Finder | Ajustes del Sistema, General, Ítems de inicio, Accesibilidad, Finder | – | macOS 13+ Spanish (`es`) names. |
| iCloud Private Relay | Relay privado de iCloud | – | Apple Spanish product name. |
| screen recording / screenshots | grabación de pantalla / capturas de pantalla | screenshots | macOS Spanish. |
| Wi-Fi | red Wi-Fi | wifi; WLAN | Apple Spanish “Wi-Fi”. |
| press (a button, in prose) | pulsar (“pulsa “Coinciden””) | presionar; tocar; hacer clic | Neutral across touch and mouse; Apple writes “Toca” on iOS and “Haz clic” on macOS, Bridge runs on both. Mac-only text uses “Haz clic”. |
| Enter / Shift (key names) | Intro / Mayús | Enter / Shift | Apple and Microsoft Spanish key names. |
| enter / type (a code, an address) | escribir (“Escribe el código”) | introducir; ingresar | “Introducir” is Spain's word, “ingresar” Latin America's; “escribir” is what the person does and is neutral. |
| check (verb, in instructions) | revisar (“Revisa tu conexión”) | comprobar; verificar | “Comprobar” leans Spain (Apple es-419 writes “Revisa tu conexión”); “verificar” is kept for the cryptographic sense (“No se pudo verificar el otro dispositivo”). |
| self-destructing (links) | que se autodestruyen | autodestructivos | “Autodestructivo” describes a behaviour (self-destructive); Telegram Spanish says “mensajes que se autodestruyen”. |
| their device (diagram) | El otro dispositivo | Su dispositivo | “Su” next to “Tu dispositivo” reads as formal “your”; the caption says “el dispositivo de la otra persona”. |
| endpoint | punto de conexión | endpoint | Microsoft Terminology. |
| token (owner/claim/poll) | token de propietario / de reclamación (claim) / de sondeo; “(Bearer)” kept | – | API names stay English in code; the type is explained in Spanish. |
| chunk (file part) | fragmento | chunk; bloque | Plain word; field name `chunkBytes` stays in code. |
| embed | insertar; “código para insertar” | incrustar; embeber | YouTube Spanish “Insertar”. |
| emoji names | Unicode CLDR `es` annotations (plátano, gafas, seta, bombilla, chincheta, Papá Noel) | regional synonyms | Both screens show the same picture; CLDR is the one shared source. |

## Kept identical to English on purpose

Global list in `untranslated.json`: `brand.full`, `nav.byPassworkShort`, `developers.groupBridges` (“Bridges” is the Spanish plural of the borrowed noun), and the placeholder-only messages `homePage.docTitle`, `http.unreachableDetail`, `nearby.deviceBrowser`, `shortcutBlock.chipLabel`.

Identical in Spanish but not in that list (the owner should add them): `emoji.cactus` (“cactus”), `emoji.pizza` (“pizza”), `emoji.robot` (“robot”), `format.ttl10min` (“10 min”, the Spanish abbreviation is the SI symbol).
