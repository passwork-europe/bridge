// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

nonisolated(unsafe) var failures = 0
func check(_ ok: Bool, _ what: String) { print(ok ? "ok   \(what)" : "FAIL \(what)"); if !ok { failures += 1 } }

func feed(_ items: [(build: String, version: String)]) -> Data {
  let body = items.map { "<item><title>Bridge \($0.version)</title><sparkle:version>\($0.build)</sparkle:version><sparkle:shortVersionString>\($0.version)</sparkle:shortVersionString></item>" }.joined()
  return Data("<?xml version=\"1.0\"?><rss version=\"2.0\" xmlns:sparkle=\"http://www.andymatuschak.org/xml-namespaces/sparkle\"><channel><title>Bridge</title>\(body)</channel></rss>".utf8)
}

check(AppcastRules.newest(in: feed([("3210", "0.32.10")])) == AppcastRules.Release(build: 3210, version: "0.32.10"), "one item is the newest")
check(AppcastRules.newest(in: feed([("3210", "0.32.10"), ("3300", "0.33.0"), ("3250", "0.32.50")]))?.version == "0.33.0", "the highest build wins, whatever the order")
check(AppcastRules.newest(in: feed([])) == nil, "a feed with no item has no release")
check(AppcastRules.newest(in: Data("<html><body>not a feed".utf8)) == nil, "a page that is not XML has no release")
check(AppcastRules.newest(in: feed([("abc", "1.0")])) == nil, "a build that is not a number is ignored")
let release = AppcastRules.Release(build: 3216, version: "0.32.16")
check(!AppcastRules.isNewer(release, than: 3216), "the same build is up to date")
check(!AppcastRules.isNewer(release, than: 3300), "an installed build ahead of the feed is up to date")
check(AppcastRules.isNewer(release, than: 3215), "a lower installed build is offered the update")
exit(failures == 0 ? 0 : 1)
