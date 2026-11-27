// SPDX-License-Identifier: AGPL-3.0-only
import AppKit

nonisolated(unsafe) var failures = 0
func check(_ ok: Bool, _ what: String) { print(ok ? "ok   \(what)" : "FAIL \(what)"); if !ok { failures += 1 } }
func wait(_ seconds: Double) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }

@MainActor func run() {
  let a = NSPasteboard(name: NSPasteboard.Name("bridge-test-a-\(UUID().uuidString)"))
  SecretPasteboard.copy("hunter2", lifetime: 0.6, board: a)
  check(a.string(forType: .string) == "hunter2", "the text is on the clipboard")
  check(a.types?.contains(SecretPasteboard.concealed) == true && a.types?.contains(SecretPasteboard.transient) == true, "it is marked concealed and transient")
  wait(1.2)
  check(a.string(forType: .string) == nil, "it is gone after its lifetime")
  
  let b = NSPasteboard(name: NSPasteboard.Name("bridge-test-b-\(UUID().uuidString)"))
  SecretPasteboard.copy("first secret", lifetime: 0.6, board: b)
  b.clearContents()
  b.setString("something else the person copied", forType: .string)
  wait(1.2)
  check(b.string(forType: .string) == "something else the person copied", "a later copy is left alone")
  
  let c = NSPasteboard(name: NSPasteboard.Name("bridge-test-c-\(UUID().uuidString)"))
  SecretPasteboard.copy("old", lifetime: 0.5, board: c)
  SecretPasteboard.copy("new", lifetime: 2.0, board: c)
  wait(1.0)
  check(c.string(forType: .string) == "new", "a second copy is not cleared by the first one's timer")
  wait(1.5)
  check(c.string(forType: .string) == nil, "and goes at its own time")
  print(failures == 0 ? "ALL OK" : "\(failures) FAILED")
  
  
  exit(failures == 0 ? 0 : 1)
}
MainActor.assumeIsolated { run() }
