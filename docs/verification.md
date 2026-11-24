# Verification record

Verified on 4 November 2026 (Asia/Calcutta client date), Windows, MinGW GCC 6.3.0,
C11, default `-O2 -Wall -Wextra -Wpedantic` build. The local C server was bound to
127.0.0.1:8080. GCC needed execution outside the Codex sandbox because its installed
Windows DLLs failed to load inside it; no toolchain or operating-system settings changed.

## Complete user story

Browser fault control → `POST /api/fail` → C graph/DSU/reachability/residual allocation →
real consumer status → event/repair queue → restoration displayed in the browser.

| Boundary | Result | Evidence |
|---|---|---|
| Build | Pass | `mingw32-make all test`, exit 0, no compiler warnings in final build. |
| Structures | Pass | All 14 test groups listed below passed. |
| Numerical flow | Pass | 100 seeded small graphs matched exhaustive min-cut. HTTP tests assert edge capacity limits and node flow conservation. |
| Vulnerabilities | Pass | 100 seeded graphs matched component-count changes under edge/node removals; parallel edges and disconnected components included. |
| API contract | Pass | Every full-state response in `scripts/test_http.py` checked against the explicit subset used in `docs/state.schema.json`. |
| CSV datasets | Pass | demo 20 nodes; IEEE14 adaptation 30 terminals/buses; random 100, 1000, 5000. Fault/recompute and conservation checked on each real CSV-loaded grid. |
| S4 failure | Pass | Hospital 12/12, industrial 0/70, residential 4 at 18/35; 120/207 MW total; two surviving islands. J2 correctly disconnected. |
| Repair | Pass | Single FIFO crew, duplicate repairs rejected; step completes repair and restores 207/207 MW. |
| Demand | Pass | Consumer range 3–6 at +20% produces 232 MW demand; fractional/out-of-range indices rejected. |
| Imports | Pass | Valid paired CSV import succeeds; unknown endpoint, invalid header/type/priority/value, duplicate node, NaN and oversized numeric value preserve current grid. |
| Playback | Pass | Server time advances while playing and remains unchanged after pause. |
| Unattended demo | Pass | Browser started demo once; C scheduled fault/spike/repair and automatically paused at 08:05:15 with 232/232 MW served. No manual stepping used for this browser check. |
| Browser → import | Pass | Selected both bundled demo CSVs with native file chooser flow, applied, and observed `custom`, 20 nodes, 23 links and 207 MW. |
| Report export | Pass | Browser full incident-report JSON download completed. |
| UI screens | Pass | Dashboard, vulnerability report, live benchmark charts, grid setup, before/after comparison, system/export page, RB-tree/segment-tree/event inspector visually inspected. |
| Responsive UI | Pass | 1440 px desktop inspected against prototype; 390 px mobile body width stayed within viewport. Navigation scrolls internally. |
| Browser console | Pass | Final fresh browser run returned an empty developer-log list. |

Unit-test groups: graph, hash table, circular queue, DSU, Dinic, Tarjan, Fibonacci heap,
binary heap, lazy segment tree, Red-Black tree, skip list, CSV loader, simulation, JSON.
Advanced-structure tests include shuffled RB deletion and invariant checks, Fibonacci
decrease/cuts/deletion/stable ties with ring/parent/degree validation, duplicate RB keys,
and 1000 randomized segment-tree update/query operations against a flat array.

The HTTP suite's final recorded loaded-CSV 1000-node fault recomputation was **8.6499 ms**.
The independent seeded synthetic benchmark's checked-in seven-trial results are:

| Nodes | Edges | Median recompute ms | Maximum ms |
|---:|---:|---:|---:|
| 100 | 199 | 0.2970 | 0.5230 |
| 1000 | 1999 | 17.4918 | 21.7091 |
| 5000 | 9999 | 218.3827 | 245.3703 |

| Items inserted then drained | Fibonacci median ms | Binary median ms |
|---:|---:|---:|
| 1000 | 1.3245 | 0.2413 |
| 10000 | 14.8707 | 2.9831 |
| 50000 | 103.4024 | 21.1419 |

These are actual measurements, not constant UI data. They depend on machine load.
The 1000-node 200 ms target passed on this workload. The 5000-node workload is slower;
no claim is made that all grid sizes or dense cases stay under 200 ms. Heap timings
include allocation, but do not test decrease-key performance. Recompute timings exclude
JSON transport, forecast serialization and browser rendering.

## Findings resolved

* Source-less surviving junctions originally retained an operational status. Recompute
  now marks source reachability for every surviving node.
* The unattended spike initially left R2 at 45/48 MW after S4 repair. The teaching CSV's
  R2 terminal capacity is now 60 MW, and the test explicitly asserts full final service.
* Polling now tracks a backend revision across resets/dataset loads, so a change at the
  same simulation timestamp still updates the browser.
* Sidebar range controls were moved into a dedicated regional-spike dialog to retain
  the prototype's compact control column. Single-area slider application remains available.

## Limits of verification

Windows was executed; POSIX/macOS paths were reviewed but not run here. No memory-sanitizer
or Valgrind result is claimed. Recursion in Dinic/Tarjan can require more stack on very deep
graphs. Timing tests use sparse synthetic/CSV fixtures, not adversarial dense networks.
The browser uses a canvas for larger grids; detailed inspector rendering is most useful
on the teaching grid. Logs/history grow within a session and reset on grid reload.

Figma MCP detailed access was blocked by its Starter-plan quota. The user authorized
prototype/metadata implementation; screenshots were inspected, but pixel-perfect assets
and component parity cannot be claimed. [Design notes](design-notes.md) list all model gaps.
This is a capacitated transport demonstration, not a validated electrical-grid solver.
