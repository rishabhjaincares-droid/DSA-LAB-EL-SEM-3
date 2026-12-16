# GridGuard

A C11 smart-grid failure and load-shedding simulator for a second-year Data Structures
using C project. All graph algorithms, data structures, allocation, demand profiles,
forecasting, events, repair scheduling and benchmarks run in C. The browser is a plain
HTML/CSS/JavaScript renderer with no package manager or frontend build step. The overview's
3D grid city uses a vendored copy of three.js 0.160 (MIT, `frontend/assets/three/`) and two
bundled OFL typefaces (Outfit, Geist Mono, `frontend/assets/fonts/`), served by the C process
from `/assets/`; nothing is fetched from the internet at runtime.

## Build, test and run in three commands

Run from the repository root. Prerequisites: GCC and GNU Make.

Windows PowerShell with MinGW:

```powershell
mingw32-make
mingw32-make test
mingw32-make run
```

Linux / macOS with GCC-compatible `cc` and Make:

```sh
make
make test
make run
```

Open [GridGuard](http://127.0.0.1:8080) for the landing page, or go straight to the
simulator at [/app](http://127.0.0.1:8080/app). The C process serves both frontend files and
JSON on loopback port 8080. No npm, database, Python, credentials or internet access
are required to run the bundled demo. Stop with Ctrl+C. On macOS use `make CC=cc`
if GCC is not installed. POSIX support is implemented; the recorded test run was Windows.

## Deploy on Render (free)

The repository includes a `Dockerfile` and a `render.yaml` blueprint.

1. Push the repository to GitHub or GitLab.
2. In Render, choose **New > Blueprint**, pick the repository and apply. Or choose
   **New > Web Service**, pick the repository, and select the *Docker* runtime and the *Free* plan.
3. Open the `onrender.com` URL when the deploy finishes. The landing page is at `/` and the
   simulator at `/app`.

The image compiles the C server, runs the unit tests (a failing test stops the deploy), and
starts it with `HOST=0.0.0.0` and the `PORT` Render provides. Run locally without these
variables, the server still listens only on `127.0.0.1:8080`.

On the free plan, keep in mind:

- **Everyone shares one grid.** The simulation lives in the single server process, so a fault
  injected by one visitor is seen by all of them. Load a dataset or use *Run the demo* to reset it.
- **The service sleeps after 15 idle minutes.** The first visit afterwards takes up to a minute,
  and the grid starts again from the demo dataset. Imported CSV grids are not kept across restarts.
- **The CPU is small.** *Run benchmark* and N−1 on the large random grids take noticeably longer
  than on a laptop, and other requests wait while they run.

## Try the failure story

1. Click **Fail Substation**, choose **S4**, then **Inject fault**.
2. The hospital retains 12 MW. Industrial Area becomes disconnected. Residential Area 4
   receives 18 / 35 MW through its fallback feeder. Surviving topology has two islands.
3. Open **Event Timeline**, **Repair Queue**, or the **Data Structure Inspector**.
4. **Step** processes the next queued repair event and restores full supply. **Play**
   advances time continuously; **Pause** stops it. At 1x, one real second advances one
   simulation minute. Speeds 2x and 5x are also available.
5. **Demand Spike** opens a regional range dialog. The sidebar slider applies to its
   selected consumer alone. Area indices follow consumer row order in the CSV.
6. **Demo mode** resets the teaching grid, schedules S4 failure at +15 seconds and a
   20% spike over areas 3–6 at +30 seconds, then completes the queued repair at +315 seconds.
   It stops automatically. No manual clicking is required after starting it.

The initial teaching grid has 400 MW generation capacity and 207 MW demand at 08:00.
Priorities are Hospital (1), Industrial (2), Residential (3). Partial supply is allowed.
Within a tier, lower-demand consumers are allocated first; this is deliberately an
explicit deterministic policy, not proportional fairness.

## DSA extensions

The Vulnerability Report can run an **N−1 contingency ranking**: it independently
fails each eligible teaching-grid asset in a copied graph and reruns the same
priority-tiered Dinic allocation. Benchmark-size grids show their bounded candidate
scope honestly. The Simulator also has opt-in **cascade protection**; at 95% line
utilization it trips the stressed line, records the event, and sends it through the
Fibonacci-heap event schedule and FIFO repair queue.

## Screens

Simulator with interactive topology and consumer status; vulnerability report; measured
benchmark charts; grid setup and CSV import; before/after comparison; system/demo page;
actual RB-tree, segment-tree, Fibonacci-heap and graph inspector; timeline; C-generated
24-hour demand forecast; FIFO repair queue. Large grids use a canvas topology renderer.

The Simulator also includes a dependency-free **3D physical grid emulation** for grids
up to 100 nodes. It represents sources as power plants, junctions as transmission
towers, hospitals as hospital buildings, industrial loads as factories, and residential
loads as houses. Drag to rotate, scroll to zoom, inspect a building, and observe only
backend-derived flow particles, outages, and repair activity. The C backend remains the
sole owner of simulation state; larger grids retain the clearer 2D canvas view.

The user authorized implementation from the Figma prototype after the Figma MCP quota
blocked detailed retrieval. [Design notes](docs/design-notes.md) record the adaptations,
unavailable values, and visual fidelity limitation. Customer counts are replaced with
backend-computed MW coverage, as approved. No resilience score or synthetic alternative
routing results are fabricated.

## Source organization and ownership

| Area | Files | Suggested owner |
|---|---|---|
| Grid and algorithms | `graph`, `maxflow`, `tarjan`, `dsu`, `loader` .c/.h pairs | Teammate A |
| Advanced structures and events | `fibheap`, `binaryheap`, `segtree`, `rbtree`, `skiplist`, `queue`, `hashtable`, `simulation` | Teammate B |
| API, UI, integration and report | `api`, `json`, `server`, `main`, `benchmark`, `frontend/`, `docs/` | Teammate C / shared for a two-person team |

Each structure has a separate unit-test file under `backend/tests/`. The project uses
no third-party C code or data structure libraries. HTTP uses Winsock on Windows and
POSIX sockets elsewhere. Formatting tools used during authoring are not runtime dependencies.

## Data and validation

Bundled CSVs: `data/demo`, `data/ieee14`, `data/random100`, `data/random1000`,
`data/random5000`. Regenerate with Python 3:

```sh
python scripts/generate_grids.py --seed 42
```

`nodes.csv`: `id,name,type,value_MW,priority` with type SOURCE, JUNCTION or CONSUMER.
Value is source capacity or consumer baseline demand; junction values are ignored.
Consumers require priority 1..3 and positive demand. `edges.csv`: `from,to,capacity_MW`.
Lines are undirected; parallel lines are supported. Capacities are finite and positive.
Quoted fields, doubled quotes and CRLF are supported; embedded newlines in fields are not.
Both IDs and names are unique lookup aliases. Grid Setup can import a pair of CSVs;
validation errors preserve the loaded grid. The UI previews the current validated data.

[IEEE14 conversion notes](data/ieee14/README.md) explain why the adaptation has 14 buses
plus source/load terminals, and how unspecified line ratings are handled. This is a
capacitated transport teaching model, not an AC/DC electrical power-flow solver.

## API and verification

[API contract](docs/api.md) · [State JSON Schema](docs/state.schema.json)

After starting the server, run the standard-library HTTP integration test:

```sh
python scripts/test_http.py
```

It changes the local simulation and restores the demo at completion. It checks all
datasets, flow conservation, line limits, tier allocation, S4 failure, repair, spikes,
invalid requests/imports, playback, demo completion and response schema. Unit tests also
compare Dinic with exhaustive min-cut and Tarjan with removal-based connectivity on
100 random small graphs each. They check Fibonacci heap links/degrees/order after
decrease/delete, RB invariants after insert/delete, randomized lazy-tree queries, and
the remaining structures' boundary cases.

Optional command-line options: `build/gridguard --dataset ieee14 --port 8081` (append
`.exe` on Windows). Always launch from the repository root.

## Benchmarks and report

Run `make benchmark` or `mingw32-make benchmark`, or click **Run benchmark** in the UI.
To replace the recorded JSON, use `./build/gridguard --benchmark > docs/benchmark-results.json`
(PowerShell: `./build/gridguard.exe --benchmark | Out-File -Encoding utf8 docs/benchmark-results.json`).
`python scripts/plot_benchmarks.py` refreshes publication-friendly PNG/SVG charts and
requires Matplotlib only for that optional step.

[Measured results](docs/benchmark-results.json) · [Chart](docs/benchmark-chart.png) ·
[Short report](docs/report.md) · [Viva/demo guide](docs/demo-guide.md) ·
[Verification record](docs/verification.md)

Heap measurements include allocation and compare identical seeded insert/drain workloads.
They do not benchmark decrease-key. The binary heap is faster in this measured workload;
the report explains why Fibonacci's asymptotic advantage does not imply a practical win.
Timings are host-specific and exclude HTTP serialization and browser rendering. Logs,
history and event records grow for the duration of a session and clear on reset.
