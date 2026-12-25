# Public pages, sitemap, and the agent guide

## Scope

This file owns this feature's behaviour and its requirement numbers. Cross-cutting facts are owned by the numbered specs. The ownership sentence is in `AGENTS.md` under "Ownership".


What a browser with scripts off, a crawler, and an assistant can read on a Bridge server. The interactive app is unchanged: the same `index.html` still starts it.

## Purpose and scope

The public pages may be indexed. A bridge address (`/b/…`) and the API may not. Passwork's privacy and responsible-use pages exist only on the official instance. `/agents` tells an assistant how to use the `passwork-bridge` command, and when not to.

This is not an access control. `robots.txt`, `/llms.txt`, and `/llms-full.txt` do not grant or refuse a request, and they do not promise that a crawler will index the site.

## Surfaces

| Surface | What it does |
|---|---|
| Web server | Serves `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, `agents.md`, and the HTML shell with per-page metadata and an English article inside `#root`. |
| Website with scripts | The React app replaces `#root`. `@media (scripting: enabled)` hides that article before the first paint. Links between public pages are normal links on the website, so each page arrives with its own metadata. The app preview keeps in-app links. |
| Website without scripts | The article inside `#root` for `/`, `/cases`, `/developers`, `/agents`, and, on the official instance, `/privacy` and `/responsible-use`. |
| Self-hosted server | Same, without `/privacy` and `/responsible-use` in the sitemap, the article's Passwork links, or the llms links. Canonical URLs use that server's host. The agent guide's links to product pages are absolute and name Passwork's site. |
| Apple apps, embed | No footer, so no new link. The embed does not receive the home article. The apps load their own build of `index.html`; the server does not inject the article into that file. |
| CLI | Unchanged. The guide describes it; it does not add a command. |

## Rules

- **PUB-ROBOT-01.** `robots.txt` has one `User-agent: *` group and `Disallow: /b/` only. It names no other crawler.
- **PUB-ROBOT-02.** When the request's protocol is `http` or `https` and the Host header is a plain host, the response adds `Sitemap: {origin}/sitemap.xml`. A Host header that is not a plain host is not copied into the file.
- **PUB-ROBOT-03.** `X-Robots-Tag: noindex, nofollow` is sent for `/b`, `/b/…`, `/api`, and `/api/…`, and not for the public pages, the sitemap, the llms files, or `/agents.md`.
- **PUB-SITE-01.** The sitemap lists `/`, `/cases`, `/developers`, and `/agents`, as absolute URLs on the request's origin.
- **PUB-SITE-02.** `/privacy` and `/responsible-use` are listed only when `BRIDGE_OFFICIAL_INSTANCE` is set. They are not linked from the home article otherwise.
- **PUB-SITE-03.** The sitemap does not list `/b/…`, `/api/…`, `/connect`, `/chats`, `/shared`, `/embed`, or `/download`.
- **PUB-HTML-01.** A direct request for `/`, `/cases`, `/developers`, or `/agents` puts an English article inside `#root`, not in `<noscript>`. `/agents` uses `docs/agents.md`. Headings have the same ids in that HTML and in the React page, and `#fragment` links resolve to them. `/privacy` and `/responsible-use` use `docs/legal/` with the repository note removed, and only on the official instance.
- **PUB-HTML-02.** `/?embed=1` and `/embed` do not include that article. A bridge URL is not written into the HTML or into canonical, `og:url`, or JSON-LD.
- **PUB-HTML-03.** The article on `/`, `/cases`, and `/developers` links About to `https://passwork.pro/bridge/` and For developers to `https://passwork.pro/bridge/developers/`. Those two links are the same on every instance. `/cases` and `/developers` stay on this server and in the sitemap.
- **PUB-META-01.** Each of those pages sets `<title>`, the description, `og:title`, `og:description`, `og:type`, twitter title and description, and one JSON-LD graph. A safe origin also sets one `rel=canonical` and `og:url` to that origin plus the path, without the query. `/agents` adds one `link rel=alternate` to `/agents.md` with type `text/markdown`. Moving from `/agents` to `/developers` and then home replaces that set; a bridge page removes it and does not publish its own URL.
- **PUB-META-02.** JSON-LD on `/` is `WebSite`, `WebApplication`, and `SoftwareSourceCode`. `Organization` (Passwork Europe S.L., from the privacy policy) is included only on the official instance. `/developers` is a `TechArticle` plus `SoftwareSourceCode`. `/agents` is a `TechArticle` with `inLanguage` `en`. The code repository is `https://github.com/passwork-europe/bridge`. A self-hosted origin is not replaced with `bridge.passwork.pro`.
- **PUB-LLMS-01.** `/llms.txt` and `/llms-full.txt` are `text/plain` and say they are not an access control. Official-only links are omitted when the instance is not official.
- **PUB-AGENT-01.** `/agents.md` is `text/markdown`, the bytes of `docs/agents.md`, not an HTML page.
- **PUB-AGENT-02.** With scripts, `/agents` shows the same headings as that file, in an element with `lang="en"` and `dir="ltr"`. Copy instructions copies those bytes. View as Markdown goes to `/agents.md`.
- **PUB-AGENT-03.** The footer links to `/agents` on every instance. The developers page does too. The labels are in the ten catalogues. The guide is not translated.
- **PUB-SAFE-01.** The content security policy is unchanged. The Markdown reader escapes HTML and does not emit a `javascript:` or protocol-relative link.

## Text the guide must keep true

Taken from `cli/src/passwork_bridge/cli.py`, `client.py`, `web/src/lib/format.ts`, and `server/src/config.ts`.

- The command is `passwork-bridge`. Piped text loses one trailing LF, and a CR before that LF, before the `MAX_TEXT_BYTES` check (`01` "Limits"). Files and chats are not in the client.
- `--ttl` defaults to `1d`. `--views` defaults to 1. The server's defaults and the website's choices are `01` "Limits".
- The client uses `https://bridge.passwork.pro` only when `BRIDGE_SERVER` is unset. A set variable is not approval. Plain `http` only for loopback. Redirects are not followed.
- Loading the page or `GET /api/bridges/:id/preview` spends no view and returns no ciphertext. `get` calls `POST /api/bridges/:id/claims` and spends a view before decryption. Piped `get` adds a newline after each owner text.
- A successful `send` does not keep the owner token, so the website cannot revoke that link. The ciphertext remains until expiry. The guide must not say a view erases every copy.

## Tests

| Requirement | Test |
|---|---|
| PUB-ROBOT-01, PUB-ROBOT-02, PUB-SITE-01…03, PUB-HTML-01…03, PUB-META-01…02, PUB-LLMS-01, PUB-AGENT-01, PUB-SAFE-01 | `server/test/publicSite.test.ts`, `server/test/page.test.ts`, `server/test/markdown.test.ts` |
| PUB-AGENT-02, PUB-AGENT-03 | `web/test/agents.test.tsx`, `web/test/i18n.test.ts`, `web/e2e/agents.spec.ts` |

## Not verified

The live site, until the next deploy. Product links in `docs/agents.md` are absolute and name Passwork's site, so GitHub and the documentation site do not treat themselves as the server. A crawler that executes scripts sees the React app. The English article is in the HTML inside `#root`, and `@media (scripting: enabled)` hides it only while scripts run. Whether a browser shows `text/markdown` inline depends on the browser.
