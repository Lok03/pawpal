// Prints the on-screen app windows as one JSON line whenever they change.
// Only window positions and owner process ids are read, not titles or content,
// so macOS does not ask for Screen Recording permission.
import Foundation
import CoreGraphics

let ownPid = Int(CommandLine.arguments.dropFirst().first ?? "0") ?? 0
var last = ""
setvbuf(stdout, nil, _IOLBF, 0)

// Separate, opt-in mode. Query only the aggregate event counter. No event tap,
// key codes, characters, application names or timestamps leave this process.
if CommandLine.arguments.contains("--rhythm") {
    func count() -> UInt32 {
        CGEventSource.counterForEventType(.combinedSessionState, eventType: .keyDown)
    }
    var previous = count()
    while getppid() == ownPid {
        usleep(33_333)
        let current = count()
        if current != previous { print("tap") }
        previous = current
    }
    exit(0)
}

while true {
    let opts: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
    var out: [[String: Int]] = []
    if let list = CGWindowListCopyWindowInfo(opts, kCGNullWindowID) as? [[String: Any]] {
        for w in list { // front-most first
            guard (w[kCGWindowLayer as String] as? Int) == 0,
                  let pid = w[kCGWindowOwnerPID as String] as? Int, pid != ownPid,
                  let alpha = w[kCGWindowAlpha as String] as? Double, alpha > 0.1,
                  let b = w[kCGWindowBounds as String] as? [String: Double],
                  let num = w[kCGWindowNumber as String] as? Int else { continue }
            let width = Int(b["Width"] ?? 0), height = Int(b["Height"] ?? 0)
            if width < 120 || height < 80 { continue }
            out.append(["id": num, "pid": pid, "x": Int(b["X"] ?? 0), "y": Int(b["Y"] ?? 0), "w": width, "h": height])
        }
    }
    if let data = try? JSONSerialization.data(withJSONObject: out), let s = String(data: data, encoding: .utf8), s != last {
        last = s
        print(s)
    }
    usleep(200_000)
}
