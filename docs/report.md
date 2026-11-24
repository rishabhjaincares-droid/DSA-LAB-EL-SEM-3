# GridGuard: smart-grid failure and load-shedding simulator

**Course:** Data Structures using C, second year, RVCE.  
**Scope:** A semester application demonstrating advanced structures implemented from scratch.

## Problem and model

A grid is represented as a capacitated undirected transport graph. Sources have MW
generation limits; consumers have baseline MW demands and priority tiers; junctions
provide routing connectivity. Failing a node disables all incident lines. Failing a
line disables only that edge. The simulator detects surviving components, reallocates
power, reports consumer deficits, schedules a repair crew, and records the resulting
event history. Demand spikes affect contiguous consumer-index ranges.

This is an algorithmic teaching model. It does not enforce Kirchhoff's voltage laws,
impedance, reactive power, voltage bounds, losses, stability or real protection systems.
It must not be used to determine real electrical operating limits. Fractional MW
allocation is allowed. A consumer may be topologically connected but receive zero MW
because capacity is exhausted. “Disconnected” describes either that zero allocation or
loss of connectivity; island IDs and the graph inspector distinguish these cases.

## Structures and alternatives

| Structure | Application and implemented operations | Bounds and alternative considered |
|---|---|---|
| Adjacency-list graph | Nodes, parallel undirected capacity edges, surviving-edge iteration | O(V+E) memory/scan; a matrix would require O(V²) space on sparse grids. |
| Dinic residual network | BFS levels, blocking-flow DFS, reverse residual arcs | O(V²E) per invocation; Edmonds–Karp is simpler but has O(VE²) bound. |
| Tarjan DFS | Articulation points and bridges, tracking parent edge IDs | O(V+E); removing every asset and rerunning BFS is the slower test oracle. |
| Fibonacci heap | Insert, extract-min, decrease-key, cascading cut, delete; stable event tie order | Insert/decrease O(1) amortized, extract/delete O(log Q) amortized; binary heap is simpler and measured faster here. |
| Lazy segment tree | Multiplicative range spikes, range sum and maximum | O(log C) per update/query, O(C) storage; a flat array has O(range length) updates. |
| Red-Black tree | Ordered consumer insertion/deletion and in-order allocation walk | O(log C) insert/delete, O(C) walk; sorted arrays are viable but costly to update individually. |
| DSU | Path compression and union by size; label surviving islands | Near-linear O((V+E) α(V)) rebuild; BFS could also label components in O(V+E). |
| Skip list | Deficit ranking with insert/find/delete | Expected O(log C); RB tree could supply deterministic bounds, but a skip list demonstrates another advanced structure. |
| Circular queue | FIFO single-crew repair tasks and BFS frontier | O(1) amortized enqueue/dequeue; growing arrays avoid a fixed maximum. |
| Open-addressed hash table | Node ID/name aliases, linear probing, tombstones, resizing | Expected O(1), worst O(V); a linear name scan is inadequate for large CSVs. |

Here V/E denote graph vertices/edges, C consumers, and Q queued events. The segment tree
stores baseline demand including persistent spikes. Hourly profiles and deterministic
±1% noise are applied in C during recomputation. At the initial 08:00 hour all profiles
and noise factors are 1 so the CSV example is easy to verify by hand. Residential demand
peaks in the evening, industrial demand in working hours, and hospital demand is nearly
constant. The forecast reuses this model and assumes current spikes persist; it makes
no claim about future supplied MW.

## Allocation and event flow

The RB tree orders consumers by `(priority, demanded MW, internal node ID)`. Hospital
consumers are processed first, then industrial, then residential. Consumers within a
tier receive deterministic lower-demand-first service; this is a declared tie policy,
not equal-share fairness. A source supernode limits each plant's output. For every
surviving transmission edge, paired residual capacities start at `(capacity, capacity)`;
the resulting signed net flow is bounded by the edge's physical transport capacity.

A consumer-to-sink arc is added in RB-tree order, and Dinic augments the existing
residual graph. The sink never acts as an internal path vertex, so previous terminal
deliveries remain fixed while internal flows can reroute. Reverse arcs allow previous
routing choices to change without withdrawing hospital allocation. This is a stronger
within-tier ordering than one aggregate run per tier. There are up to C invocations;
O(V²E) is a **per-invocation** bound, not the bound for the entire recomputation.
Consumers are marked restored, limited or disconnected from their final allocation.
Conservation and capacity constraints are checked in the HTTP integration suite.

The event loop extracts the earliest Fibonacci-heap event, advances the simulation
clock, applies the fault/spike/profile/repair, recomputes, and appends a timestamped log.
Equal timestamps use insertion sequence numbers. Manual faults/spikes apply immediately;
the scripted demo puts these transitions in the heap. A single crew handles automatically
queued repairs in FIFO order: node repair takes 300 simulation seconds, line repair 180.
The duration is an explicit teaching assumption. Reset clears transient state.

## DSU limitation and vulnerability meaning

Ordinary DSU cannot delete an edge or split a previously merged component. Reusing a
DSU after a fault would therefore retain false connectivity. GridGuard discards and
rebuilds it from surviving vertices and edges after every change. Failed nodes have
island -1. Separate source reachability marks source-less surviving junctions correctly.

Tarjan returns articulation points/bridges in every surviving component, including
components already separated from a source. For each candidate, a source-reachability
comparison finds consumers that would newly lose every source path. Its total report
cost includes these candidate-specific BFS traversals; only the Tarjan pass itself is
O(V+E). Exposure is demanded MW, not a probabilistic risk or resilience score. The design's
undefined resilience score is shown as unavailable.

## Data, validation and tests

The teaching grid has 20 nodes and 23 lines: one 400 MW source, S1–S5, eight feeder
junctions, a 12 MW hospital, a 70 MW industrial area, and residential demands of
20/40/30/35 MW. At 08:00 total demand is 207 MW. Failure of S4 produces two surviving
components: hospital 12/12, industrial 0/70, residential 1–3 fully supplied, residential
4 at 18/35 through a fallback feeder. Total delivery is 120 MW. Crew completion restores
207 MW. A demand spike over consumer indices 3–6 raises demand to 232 MW.

The [IEEE14 adaptation](../data/ieee14/README.md) retains the original 14-bus connectivity
and active demands, with separate source/load terminals for mixed buses. Unspecified
MATPOWER branch ratings become explicit total-demand transport bounds. This conversion
is not a validated IEEE power-flow solution. Python generates seeded sparse 100/1000/5000
node grids; the C benchmark independently generates equivalent-scale seeded workloads.

Each structure has unit tests. Dinic matches exhaustive min-cut on 100 seeded small
graphs. Tarjan matches component counts after removals on 100 seeded graphs, including
parallel lines, disconnected components and failed vertices. Fibonacci tests validate
ring links, parent ordering, degrees, stable ties and size after decrease/delete/pop.
RB tests validate root color, equal black height, ordering and parent links after shuffled
deletions. Randomized segment-tree operations match a flat-array oracle. End-to-end
HTTP tests check schema, flow conservation, line capacities, faults, priorities, repair,
range spikes, imports, playback and demo completion on real CSV-loaded grids.

## Measured performance and conclusion

The checked-in [measurements](benchmark-results.json) and [charts](benchmark-chart.png)
record seven trials with seed 42 on Windows/GCC 6.3.0 using the default optimized build.
Heap medians include allocation and complete insert/drain workloads at 1k, 10k and 50k
items. Recompute measurements include demand materialization, DSU/reachability, RB rebuild,
residual max-flow, deficit ranking and history. HTTP JSON serialization, forecast rendering
and browser drawing are excluded; these are not end-to-end latency measurements.

The binary heap wins this workload. Fibonacci's pointer-heavy node allocations and
consolidation have higher constants and poorer locality than the binary heap's contiguous
array. The event workload does not use decrease-key, so its theoretical advantage there
is not exercised. Fibonacci is valuable for the course demonstration; a production
version of this event queue would reasonably choose the binary heap based on these data.
The 1000-node recompute target is met on the recorded sparse host workload, without a
guarantee for dense/adversarial graphs. An incremental solver, parallel crews, fair sharing,
realistic electrical constraints, bounded log retention and broader memory-tool testing
are future extensions.

## References

* [MATPOWER case14 data](https://github.com/MATPOWER/matpower/blob/master/data/case14.m),
  converted from the University of Washington IEEE CDF archive.
* [MATPOWER case format](https://matpower.org/docs/ref/matpower7.0/lib/caseformat.html),
  for interpretation of unspecified branch rating fields.
* [Project API and state semantics](api.md), [design/model gaps](design-notes.md), and
  [test evidence](verification.md) accompany the source.
