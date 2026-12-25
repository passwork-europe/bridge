# French (`fr`): style and glossary

This page sets the rules for Bridge's French interface text and its glossary of agreed terms, for anyone who translates or reviews it.

French of France, neutral and current, readable in Belgium, Switzerland and Quebec too. Left-to-right. Written so that it reads like a French app written from scratch, not like a translation.

## Address

One decision: **vous**, everywhere. Apple (iOS, iPadOS, macOS: "Saisissez le code", "Vous pouvez…"), Slack ("Vous avez été mentionné", "Saisissez votre adresse e-mail") and Google and Microsoft all address the French user with *vous*; *tu* in French software reads as a consumer or youth brand, which Bridge is not. The only *tu* in the catalogue is inside mock-up chat bubbles on the Cases page (`cases.askPassword`, `cases.gotIt`, `cases.vpnPlease`), because colleagues in a team chat write to each other with *tu*; that is quoted content, not the interface speaking.

## Tone

Calm, plain, short sentences. No marketing exclamation, no "N'hésitez pas". "Veuillez" only where English says "Please". Security statements are translated exactly, not stronger, not weaker: "le serveur ne reçoit jamais la clé", "Personne ne pourra plus ouvrir le lien", "chiffré de bout en bout".

## Grammar by place

- **Buttons, menu items, tooltips, switches:** infinitive, as Apple does: "Copier", "Partager", "Annuler", "Télécharger", "Supprimer le pont", "Créer un pont", "Ouvrir la discussion". "Done" is "Terminé" (macOS sheets). "Try again" is "Réessayer".
- **Instructions and hints in a sentence, placeholders:** imperative with *vous*: "Saisissez les six lettres", "Scannez-le avec l'autre appareil", "Collez un mot de passe…", "Ajoutez une note (facultatif)".
- **Headings:** a sentence-like heading stays as in English ("Que souhaitez-vous envoyer ?", "Saisissez le code", "Votre secret est partagé"); a task heading is an infinitive ("Partager un mot de passe, un texte ou un fichier", "Recevoir sur cet appareil").
- **Step guides (flows):** the owner's actions are infinitives ("Chiffrer sur cet appareil", "Inviter l'autre personne"); what happens is a past participle or a present ("Lien ouvert", "Fermé, puis effacé", "Le pont s'ouvre ici").
- **Progress:** noun + ellipsis character: "Déchiffrement…", "Connexion…", "Envoi… {percent}", "Ouverture du pont…". Waiting: "En attente de l'autre appareil…".
- **Errors "Could not X":** "Impossible de + infinitive." then "Réessayez." ("Impossible de copier le lien.", "Impossible de supprimer le pont. Réessayez."). "Could not send" is "Échec de l'envoi."
- Accessible names of disabled controls keep the pattern "action, état": "Joindre un fichier, verrouillé".
- "This device" vs "that device": when the text stands on one device and speaks of the other one, "cet appareil" alone is read as the device in hand; write "l’autre appareil" or "cet appareil-là" ("déchiffré uniquement sur cet appareil-là", "Les quatre mêmes images sur l’autre appareil ?").
- Gender: generic masculine for statuses about a person ("Absent", "Invité") as Apple and Slack do; device names from Nearby are made up and have no known gender, so questions are built around them ("Voyez-vous les quatre mêmes sur {from} ?", not "{from} affiche-t-il…").

## Capitalisation

Sentence case for everything: only the first word and proper nouns take a capital ("Raccourcis clavier", "Limite de vues atteinte", "Réglages Système" because Apple capitalises it). Capitals keep their accents (É, À: "Échap", "À proximité").

## Punctuation and spacing

- **No-break spaces**, written as real characters in the JSON:
  - U+00A0 (espace insécable) before `:` and inside guillemets `« … »`;
  - U+202F (espace fine insécable) before `;` `?` `!`;
  - U+00A0 on both sides of the arrow in menu paths: "Partager → Code", "Réglages Système → Général → Ouverture".
  - No zero-width or bidirectional marks, ever.
- **Apostrophe:** typographic `’` (U+2019) everywhere, as Apple writes French. Never the ASCII `'`, which is also a quote character in ICU messages (`'{'`).
- **Quotes:** guillemets « » for UI labels quoted in a sentence: appuyez sur « Identiques ». Code values in the API texts keep ASCII double quotes as in English (`mode "secret"`). A button named inside a step text without quotes is allowed when English does the same ("Appuyez alors sur Identiques").
- The dash "—" and the middle dot "·" are kept as in English, with spaces. Colon replaces the English em dash when it introduces a consequence ("Rien ici : le propriétaire a supprimé le secret").
- Ellipsis is the single character `…`.

## Numbers, units, plurals

- Numbers go through `Intl` (`fr`): thin no-break space as thousands separator, comma as decimal separator; nothing to write by hand.
- Units in static text follow Apple's French: **Ko, Mo, Mio** ("La taille maximale est de 100 Mo", "fragments de 4 Mio"), "256 bits", "60 secondes", "10 min", "il y a 5 min", "il y a 3 h". `formatBytes` prints Ko/Mo/Go for French, so a size filled in by code (`{max}`, `{size}`) matches the static text.
- CLDR French plural categories: **one** (0 and 1), **many** (1 000 000 and other large round numbers, followed by "de"), **other**. Every plural spells out all three: `one {# jour} many {# de jours} other {# jours}`, `one {# appareil} many {# d’appareils} other {# appareils}`. A plural that wraps a whole sentence (`chatDetails.canJoin`) agrees the verb ("peut" / "peuvent").
- Relative time: "il y a # min", "il y a # h", "il y a # jour(s)", "à l’instant" (reads after "a quitté").

## Glossary

| English | French | Rejected | Source / reason |
|---|---|---|---|
| About (header link) | À propos | À propos de nous | Apple's short About. "À propos de nous" is a company page. |
| bridge (the one-time object) | pont (m.), le pont, les ponts | lien (clashes with link), partage, élément, "bridge" as a common noun (the card game) | the product metaphor kept literally, as in the other languages; "Supprimer le pont", "Créer un pont" read naturally |
| Bridge, Bridge by Passwork, Passwork | unchanged | — | brand |
| secret | secret (m.) | donnée secrète, information confidentielle | common word, short |
| password | mot de passe | — | Apple, Microsoft |
| view / views | vue / vues | consultation (long), ouverture, affichage | short enough for the pill "1 jour · 1 vue"; "vues" is the YouTube/Telegram counter word |
| view limit | limite de vues | — | |
| expires / expiry / time-to-live | expire / expiration / durée de vie | péremption, TTL | Apple "Expire le…", "durée de vie" is the standard French for TTL |
| Expires in | Expire dans | — | |
| erase / erased | effacer / effacé | détruire, purger | Apple "Effacer" (Erase); "détruit" kept only where English says destroyed |
| delete / remove | supprimer / supprimer, retirer (an attachment) | effacer (kept for erase) | Apple, Microsoft |
| link | lien | URL, hyperlien | Apple, Microsoft |
| QR code | code QR | QR code, QR-code | Apple and Microsoft French |
| connect code / code | code de connexion / code | code d’appairage, code d’association | plain, pairs with the "Connecter" button; tab is just "Code" |
| Connect (button) | Connecter | Se connecter (means sign in) | Apple |
| pairing (a device) | association | appairage (Android/Bluetooth jargon), jumelage | Apple "associer un appareil" |
| token (API) | jeton | token | Microsoft Terminology |
| claim token / poll token / owner token | jeton de récupération / jeton d’interrogation / jeton du propriétaire | jeton de réclamation (sounds like a complaint) | technical table only; "Bearer" stays in brackets |
| wrapped key | clé encapsulée | clé enveloppée | crypto usage (key encapsulation) |
| transcript (of the key exchange) | l’ensemble de l’échange | transcription (means a written record of speech) | the protocol sense: every message exchanged so far |
| print shop | chez un imprimeur | boutique d’impression (calque) | everyday French |
| Nearby | À proximité (tab, feature: « la fonction À proximité ») | Proximité, Appareils proches | Apple and Google French ("Partage à proximité") |
| device | appareil | périphérique (means peripheral), dispositif | Apple |
| this device / the other device / your other device | cet appareil / l’autre appareil / votre autre appareil | — | |
| chat / secure chat | discussion / discussion sécurisée | chat (anglicism), conversation, tchat | WhatsApp and Telegram French use "discussion"; Slack French "conversation" is for threads |
| room / channel | salon / canal | salle, chaîne | Discord/IRC French "salon"; Slack French "canal" |
| recipient | destinataire | récepteur | Apple Mail |
| guest / host / owner | invité / hôte / propriétaire | visiteur, créateur | Apple, Microsoft |
| visitor (of a bridge) | visiteur | — | |
| encrypt / decrypt / encrypted | chiffrer / déchiffrer / chiffré | crypter, décrypter, crypté (wrong in French security usage: décrypter means breaking without the key) | ANSSI, Apple ("chiffrement de bout en bout") |
| ciphertext / plaintext, in the clear | texte chiffré / texte en clair, en clair | cryptogramme | Microsoft |
| key | clé | clef | Apple spelling |
| zero-knowledge | connaissance zéro | divulgation nulle de connaissance (the academic term for ZK proofs, too long and a different thing), accès zéro | password-manager usage in French ("chiffrement à connaissance zéro") |
| end-to-end encrypted | chiffré de bout en bout | chiffré d’un bout à l’autre | Apple, WhatsApp |
| post-quantum | post-quantique | résistant au quantique | standard French crypto term |
| download / upload | télécharger / envoyer, envoi | téléverser (Quebec), uploader, charger | Apple France; diagram tags "envoi" / "réception" for space |
| share | partager | — | Apple |
| copy / copied | copier / copié | — | Apple |
| clipboard | presse-papiers | — | Apple, Microsoft |
| open source | open source (invariable) | code source ouvert, logiciel libre (not the same claim) | current French usage, Microsoft |
| source code | code source | — | |
| endpoint | point de terminaison | endpoint | Microsoft Terminology |
| chunk (file) | fragment | morceau, bloc, chunk | |
| settings / System Settings | Réglages / Réglages Système | Paramètres, Préférences Système (pre-Ventura) | macOS 13+ and iOS French |
| Accessibility / General / Login Items | Accessibilité / Général / Ouverture | Éléments de connexion | macOS Ventura+ French pane names |
| Open at login | Ouvrir à l’ouverture de session | Lancer au démarrage | macOS French |
| iCloud Private Relay | Relais privé iCloud | — | Apple French |
| Finder | le Finder | — | Apple keeps it, with the article |
| appearance / light / dark / system | Apparence / Clair / Sombre / Système | Thème, Foncé | macOS French |
| keyboard shortcut | raccourci clavier | — | Apple |
| Enter / Shift / Esc keys | Entrée / Maj / Échap | Return, Shift, Esc | French keyboard labels as macOS names them |
| tab (browser) | onglet | — | Apple Safari |
| Match / They match / Not the same | Identiques / Identiques / Différentes | Correspondance, Ça correspond | the button states the fact about the four pictures (images, f.) |
| Accept / Decline | Accepter / Refuser | Décliner | Apple |
| offer (Nearby) | proposition | offre (commercial) | |
| no signup | sans inscription | sans enregistrement | |
| Cases (nav) | Cas d’usage | Cas, Exemples | |
| For developers (nav) | Développeurs | Pour les développeurs (long in the bar) | |
| app | app | application (fine, longer) | Apple France writes "app" |
| notarized by Apple | notarié par Apple | certifié | Apple developer French |
