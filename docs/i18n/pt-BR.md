# Portuguese, Brazil (`pt-BR`): style and glossary

This page sets the rules for Bridge's Brazilian Portuguese interface text and its glossary of agreed terms, for anyone who translates or reviews it.

Catalogue: `web/src/i18n/messages/pt-BR.json`. Source: `en.json`. Brazilian Portuguese as written in Brazilian software UI (current orthography, Acordo Ortográfico de 1990). Readers in Portugal will understand it, but the vocabulary is Brazilian (celular, notebook, baixar, tela, arquivo, aplicativo/app).

## Address form: você

One decision for the whole product: **você**, never tu, never o senhor/a senhora.

Why: this is how every product Bridge's users know addresses them in Brazil.

- Apple's Brazilian UI and site say você (“Você tem certeza…?”, “Tente novamente.”, apple.com/br: “Descubra…”, “Compre…”).
- Slack, Nubank, WhatsApp, Telegram, Google and Microsoft in pt-BR all say você with the third-person imperative (“Digite seu e-mail”, “Toque para continuar”).
- Tu is regional (South, parts of the Northeast) and reads as European Portuguese in software; o senhor is too formal for a free open-source tool.

Forms: imperative in the third person of você (“Digite o código”, “Tente novamente”, “Abra o Bridge”, “Escolha”), possessive “seu/sua” (no article in short labels: “Seu segredo”, “Seu progresso”), object “você” after the verb (“convida você”, “enviar uma senha para você”), never “te”/“lhe” in UI text. Buttons and menu items use the infinitive (“Copiar link”, “Apagar bridge”, “Baixar arquivo”, “Abrir chat”), as Google, Microsoft and Slack pt-BR do.

Gender-neutral wording where the English is neutral: “quem criou a bridge” (the owner), “a outra pessoa” (they), “Qualquer pessoa com ele” (anyone with it). Fixed role labels take the masculine generic, as Microsoft and Google pt-BR do (“Convidado”, “Anfitrião”, “destinatário”).

## Tone

Short, plain, friendly, exact, Brazilian. No marketing superlatives the English does not have. Security statements are exact: “criptografado de ponta a ponta”, “Conhecimento zero”, “descriptografado só neste dispositivo”, “ninguém consegue abrir o link depois do último acesso” — never stronger or weaker than the source.

Errors follow Brazilian Apple/Google: what happened, then what to do. “Não foi possível … . Tente novamente.” “Por favor” only where it reads naturally; the English “Please try again” is just “Tente novamente.”. “Too many …” → “… demais” (“Tentativas demais”, “Solicitações demais”).

## Capitalisation

- Sentence case everywhere: only the first word and proper nouns are capitalised (“Criar uma nova bridge”, “Página não encontrada”, “Atalhos de teclado”). No English title case (Apple's pt-BR menus use title case, but the web, Google, Microsoft and Slack pt-BR use sentence case, and so does the English source).
- Titles and headings: no final full stop.
- Small lowercase status lines stay lowercase (“ao vivo”, “reconectando”, “agora mesmo”).
- macOS names keep the capitals macOS shows: “Ajustes do Sistema”, “Geral”, “Itens de Início”, “Acessibilidade”, “Finder”.

## Punctuation and spacing

- Quotation marks: curly double “ ” (Brazilian norm; « » is European). Button names inside a sentence are quoted: escolha “São iguais”, escolha “Baixar”.
- Dash: spaced em dash “ — ” (Brazilian travessão), as in the English. Screen-reader suffixes keep a leading dash: “— concluída”, “— etapa atual”.
- Ellipsis: one glyph “…”, no space before it (“Conectando…”, “Pressione as teclas…”).
- Menu paths: non-breaking spaces around “→” where the English has them (“Compartilhar → Código”, “Compartilhar → Por perto”).
- Colon followed by a sentence starts lowercase (Brazilian norm): “Atenção: o link contém …”.
- Clitic pronouns with a hyphen after infinitives as in standard written Brazilian UI: “concluí-la”, “lê-la”, “encerrá-lo”, “tê-la removido”.
- Abbreviated “config” only in the chat mock-up (“A config da VPN, por favor”), as a Brazilian would type it.

## Numbers and units

- Numbers, dates, times, sizes and percentages come from `Intl` with `pt-BR` (1.234,5; 45%; 2,4 MB). Never write them in the strings.
- Units as English writes them, which is also Brazilian usage: KB, MB, MiB, bytes. Short time units without a full stop: “10 min”, “há 5 min”, “há 2 h”. Days and hours written out: “1 dia”, “3 dias”, “1 hora”.
- Relative time: “há 5 min”, “há 3 dias”, “agora mesmo” (“saiu há 5 min”, “saiu agora mesmo”).
- Plural forms (CLDR `pt`): `one` (0 and 1 — “0 dispositivo” is CLDR, so add `=0` where a zero reads better, as in `chatDetails.canJoin`), `many` (millions: “1 milhão de dias”, so the many form takes “de”: “# de dias”), `other`.

## Glossary

| English | Portuguese (Brazil) | Rejected | Why / source |
|---|---|---|---|
| About (header link) | Sobre | Sobre nós | Apple pt-BR About. “Sobre nós” is a company page. |
| bridge (the one-time object) | a bridge, pl. as bridges | ponte; o bridge; link | “Apagar ponte” reads literal and odd; the object carries the product's name, kept lowercase. Gender follows the Portuguese equivalent (a ponte), the way Brazilians say “a live”, “a call”. Not every bridge is a link (chats, channels). |
| Bridge (the product/app) | o Bridge (“Abra o Bridge”, “Atualize o Bridge”) | – | Brand, not translated. Masculine like “o app”; the article tells the app (o Bridge) from the object (a bridge). |
| secret | segredo | secret; dado sigiloso | Plain word, Telegram pt-BR “Chat Secreto” family. |
| view / views (one opening of a link) | acesso / acessos | visualização; abertura | “1 dia · 1 acesso” fits the pill and the segmented control; “visualização” is twice as long and means watching. “Limite de acessos” is the common Brazilian phrase for one-time links. |
| expires in / expiry | Expira em / validade | Vence em | Apple and Google pt-BR “expira”; “vencer” is for bills. |
| time-to-live | tempo de vida | TTL | Microsoft Terminology “vida útil (TTL)”; “tempo de vida” is the usual Brazilian dev term. |
| erase / delete | apagar | excluir; deletar; eliminar | Apple iOS/macOS pt-BR (“Apagar”), WhatsApp (“Apagar para todos”), Telegram pt-BR. Microsoft/Slack “Excluir” rejected for one consistent verb; “deletar” is slang. |
| link | o link | vínculo; ligação | Universal in Brazil (Apple, Google, Slack). Kept identical in the tab. |
| QR code | QR Code | código QR | Brazilian usage is “QR Code” (Banco Central/Pix, Nubank, every bank app); “código QR” is Apple's and reads European. Shorter in tabs. |
| connect code / code | código de conexão / código | código de pareamento | Matches the button “Conectar”; “pareamento” is used for the act (“O pareamento de dispositivos…”, “pareiam”), as in Bluetooth. |
| connect (button) | Conectar | Parear | Apple/Google pt-BR. |
| Nearby | Por perto (feature, with article: “o Por perto”) | Nearby; Próximos; Proximidade | Short tab label; natural Brazilian phrase (“dispositivos por perto”). Android's “Compartilhamento por proximidade” is too long. |
| device | dispositivo | aparelho | Apple/Microsoft/Google pt-BR. |
| phone / laptop | celular / notebook | telefone; smartphone; laptop | Everyday Brazilian words. |
| chat / secure chat / secret chat | o chat / chat seguro / chat secreto | conversa | Telegram pt-BR “Chat Secreto”; Slack pt-BR keeps “chat”. |
| room (chat for two) | sala | quarto | Google Meet/Zoom pt-BR “sala”. |
| channel (receive) | canal | channel | Telegram pt-BR “Canal”. |
| recipient | destinatário | recebedor | Apple Mail, Gmail pt-BR. |
| guest / host | Convidado / Anfitrião | Visitante; Host | Google Meet/Zoom/Teams pt-BR “anfitrião”, “convidado”. |
| owner | quem criou (UI); proprietário (API text) | dono; criador | Neutral in UI; Google Drive pt-BR “proprietário” for the API descriptions next to `ownerToken`. |
| you (sender label) | Você | Eu | Follows the você address; English “You” is second person. |
| encrypt / decrypt | criptografar / descriptografar | encriptar; cifrar; decriptar | Apple, Microsoft and WhatsApp pt-BR. “decifrado” only in the tiny diagram tag where space is very short. |
| encrypted data / ciphertext | dados criptografados | texto cifrado | Users understand “dados criptografados”; field names stay in code. |
| plaintext / in the clear | texto em claro / sem criptografia | texto puro; texto simples | Microsoft Terminology “texto não criptografado/texto em claro”. |
| key | chave | key | Apple Chaves do iCloud, Microsoft. |
| wrap (a key) | encapsular | embrulhar; envolver | Brazilian crypto texts use “encapsulamento de chave”. |
| zero-knowledge | conhecimento zero | zero-knowledge | Standard Brazilian rendering (prova de conhecimento zero). |
| end-to-end encrypted | criptografado de ponta a ponta / criptografia de ponta a ponta | ponta-a-ponta | WhatsApp, Signal, Apple pt-BR. |
| post-quantum | pós-quântico | resistente a quânticos | Literal, standard in Brazilian crypto texts; does not overstate. |
| download (verb / button) | baixar / Baixar; noun “download” | descarregar; transferir | Apple, Google and App Store pt-BR “Baixar”; “descarregar” is European. |
| upload | enviar / envio; noun “upload” in API text | carregar; subir | Google Drive pt-BR “Enviar arquivo”; “Cancelar envio”. “subir” only in the diagram caption (“sobem para o servidor”). |
| share | compartilhar / Compartilhar | partilhar | Apple share sheet pt-BR “Compartilhar”; “partilhar” is European. |
| copy / copied | copiar / Copiado | – | Apple. |
| show / hide | mostrar / ocultar | esconder | Apple pt-BR “Mostrar Senha”, “Ocultar”. |
| accept / decline | Aceitar / Recusar | Rejeitar; Negar | Apple AirDrop and FaceTime pt-BR “Aceitar”, “Recusar”. |
| match (emoji compare) | São iguais / Não são iguais | Coincidem; Correspondem | Plain spoken Portuguese, short for a button. |
| done (button) | OK | Concluído; Pronto | Apple iOS/macOS pt-BR translates Done as “OK”. Step status: “concluída”. |
| offer (nearby send) | solicitação | oferta; proposta | “oferta” means a sales offer in Portuguese; the nearby offer is a request to send. |
| open source | de código aberto / Código aberto | open source; fonte aberta | Brazilian press and OSI pt-BR. |
| free | grátis | gratuito; livre | App Store pt-BR “Grátis”. |
| no signup | sem cadastro | sem registro; sem inscrição | “Cadastro” is the Brazilian word for signing up (Nubank, gov.br). |
| settings | Ajustes | Configurações; Preferências | Apple iOS “Ajustes” and macOS 13+ “Ajustes do Sistema”; the app lives next to them. |
| appearance / light / dark / system | Aparência / Claro / Escuro / Automático | Sistema | macOS pt-BR appearance choice “Automático”. |
| keyboard shortcut | atalho de teclado / atalho | tecla de atalho; shortcut | macOS pt-BR “Atalhos de Teclado”. |
| System Settings, General, Login Items, Accessibility | Ajustes do Sistema, Geral, Itens de Início, Acessibilidade | Preferências do Sistema | macOS 13+ pt-BR names. |
| iCloud Private Relay | Retransmissão Privada do iCloud | – | Apple pt-BR product name. |
| screen recording / screen sharing / screenshots | gravação de tela / compartilhamento de tela / capturas de tela | prints; screenshots | macOS pt-BR. |
| Wi-Fi | rede Wi-Fi | WLAN | Apple and Brazilian usage. |
| press (a button, in prose) | escolha (escolha “São iguais”) | toque; clique; pressione | Neutral across touch and mouse. “Clique” only in Mac-only settings text; “pressione” only for keys. |
| request (HTTP) | requisição | pedido; solicitação | Brazilian dev usage; “solicitação” for rate-limit messages to users. |
| endpoint | endpoint | ponto de extremidade; rota | Brazilian developers keep “endpoint”; Microsoft's “ponto de extremidade” is unused in practice. |
| token (owner/claim/poll) | token; “Token Bearer do proprietário”, “claim token”, “poll token” | – | API names stay; Brazilian devs say “token Bearer”. |
| chunk (file part) | parte | chunk; bloco | Plain word; `chunkBytes` stays in code. |
| staging | homologação | staging | Brazilian corporate/dev term for the staging environment. |
| dismiss (a toast) | Fechar | Dispensar; Ignorar | “Dispensar” is a calque (to let someone go); Brazilian UI closes a notice with “Fechar” (same as common.close). |
| padded / padding | padding | preenchimento | Brazilian developers say “padding” for crypto padding; “preenchimento” reads as filling in a form. API page only. |
| hide from recording | Ocultar esta janela em gravações | de gravações | “de gravações” read as “a window of recordings”; “em gravações” says where it is hidden. |

## Kept identical to English on purpose

Already in `untranslated.json`: `brand.full`, `nav.byPassworkShort`, `homePage.docTitle`, `developers.groupBridges` (“Bridges” is the Portuguese plural too), `shareWording.tabLink` (“Link”), `emoji.panda` (“panda”), `emoji.pizza` (“pizza”), `format.ttl10min` (“10 min”), `nav.menu` (“Menu”), and the placeholder-only messages `http.unreachableDetail`, `nearby.deviceBrowser`, `shortcutBlock.chipLabel`.

Needs adding to `untranslated.json`: `emoji.banana` (“banana” is the Portuguese word; Apple's pt-BR emoji name is “banana”).
