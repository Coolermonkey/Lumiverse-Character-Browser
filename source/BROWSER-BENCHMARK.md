# Developer browser benchmark

Settings → Developer contains an explicit **Run benchmark** action, progress, cancellation, a retained last completed result and a JSON download. The benchmark runs on the Lumiverse server, including when started from a phone. It does not install a browser automatically. Browser integration must already be installed.

The native helper launches a bounded child process using the same bundled runtime and installed, pinned Camoufox version. The test uses a disposable profile and the production `NativeExtractor` read scheduler, page cancellation and idle timers. Account sessions, saved cards and history stay unchanged. One benchmark can run at a time across native sessions sharing the runtime root. Starting is rejected while this user's tracked Character Browser actions or browser installation are busy. Subsequent detected Character Browser activity is flagged in the report; unrelated applications and other users can still affect timings.

## Workload

- A generated page containing 24 distinct 256 × 320 PNG images and card text. Source-page traffic is intercepted and fulfilled locally; other page requests are blocked. No source accounts or real character data are used.
- Fresh browser launch plus first decoded page; seven repeated loads in the same browser.
- Five previews while a yieldable scan is waiting for 1.2 seconds. A second page can serve the preview during the scan.
- Cancel an unfinished preview and open its replacement.
- Wait for the 60-second browser idle timeout. Record whether the browser closed on its own before the test performs final cleanup.

The benchmark runs once. It starts a fresh browser profile and leaves the operating system disk cache alone. The report gives median and p95 timings with sample counts. With so few samples, p95 is close to the slowest run.

## Resource measurements

The benchmark samples its worker process and descendants about once per second, excluding its own OS sampler. It never collects process command lines, usernames, hostnames, URLs or credentials. Windows uses private committed bytes; Linux/macOS use summed RSS, which may count shared memory more than once. These measures are not directly interchangeable. They exclude the live Lumiverse server, unrelated browser instances and local AI models. Short peaks can be missed; platform query failures are counted, and unavailable measurements remain unavailable rather than reported as zero.

CPU is cumulative process CPU time. 100% means one logical CPU. The UI's active CPU average excludes the idle wait. The report also retains whole-run CPU time/average. Memory after idle cleanup still includes the disposable worker itself; that worker exits at completion. The test leaves scheduling unchanged.

The report contains fixture/app/browser versions, platform/architecture, logical CPU count, total memory, timestamps, run order, timings, resource samples and an activity warning. It is stored per user through the native storage allowlist. A canceled/failed run retains the previous completed report. Closing the settings view stops UI polling but leaves the bounded test running; reopening reconnects to it. The server shuts it down on helper disposal. Graceful cancellation closes the owned browser; a watchdog can terminate only the benchmark's own process tree. Cleanup removes only the generated workspace beneath `native-runtime/benchmarks`.

## Limits

These results measure local browser/scheduler behavior. They do not measure website access, Cloudflare, network delays, real extraction/save completion, Chub/Saucepan integration differences or end-to-end phone UI latency. They cannot certify minimum system requirements. This release's actual process-metric and browser acceptance runs are on Windows; Linux/macOS parsing is regression-covered but has not been exercised on those hosts.

## Saved reports

New reports keep format 1 and record a single Performance result. You can still view and export your last two-mode comparison until the next successful run replaces it. Canceling a test or encountering an error preserves the last completed report.

See [browser scheduling](BROWSER-SCHEDULING.md) for the current policy and validation scope.
