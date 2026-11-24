# Demo and viva run-through

1. Build, run unit tests, start server (README's three commands). Open localhost:8080.
2. Show the actual 20-node grid, 400 MW capacity and 207 MW demand. Explain edge labels
   as signed flow / capacity, not AC load-flow measurements.
3. Open Vulnerability Report before failing anything. Explain articulation versus bridge,
   why parallel edge IDs matter in Tarjan, and why an asset can have zero new exposure
   when it is already in a source-less component. Do not claim a resilience score.
4. Reset. Fail S4. Show hospital 12/12 MW, industrial 0/70 MW, residential 4 at 18/35 MW,
   120 MW total supply and two surviving islands. Point out cyan changed flows.
5. Show the real RB tree and allocation order, segment-tree baseline sum, and Fibonacci
   repair event at 08:05. Explain FIFO crew assumptions and DSU rebuilding.
6. Step once to complete the repair; all initial demand is restored. Open Demand Spike,
   choose consumer areas 3 through 6 and 20%; total demand becomes 232 MW. Show actual
   segment-tree nodes, lazy multipliers, demand forecast and timeline.
7. Run Demo mode. It owns reset, S4 fault, demand spike, repair and automatic pause.
   Explain one real second = one simulation minute at 1x. It completes in about 2.6 real
   seconds at its 2x setting; the browser may show only some intermediate frames.
8. Run Benchmark. Explain that binary heap wins the tested workload, that decrease-key
   is not part of this timing, and that 1000-node recompute excludes HTTP/browser time.
9. Load IEEE14 and explain added terminals and unspecified line ratings. Load the
   1000-node grid if time permits. Export a JSON incident snapshot.

Questions to rehearse:

* Why can DSU not simply remove a failed line? Union does not retain a split operation;
  reconstructing is the deliberate correct choice here.
* How is hospital priority guaranteed? Previous consumer terminal flow is preserved
  while subsequent tiers augment the same residual network; the sink is never traversed.
* Why Fibonacci despite slower results? It meets the advanced-structure learning objective;
  the measured workload favors simpler arrays and does not exercise decrease-key.
* What makes a Fibonacci decrease O(1) amortized? A cut is constant-time, while marking
  and cascading cuts are accounted for using the heap potential; an individual operation
  can take more than constant time.
* Why a lazy multiplier instead of a lazy addition? A percentage spike scales each
  regional demand, so sums, maxima and pending tags all multiply; tags compose by product.
* Is Tarjan enough to predict a shortage? It finds topological single points of failure.
  Bottleneck capacities can cause shortages even without a disconnection; use max-flow.
* Are “207 MW supplied” and “207 MW generation capacity” the same? No. The plant has
  400 MW available; source and line limits determine actual delivery, and demand caps it.
* Does IEEE14 output certify a real power grid? No. This simulator omits electrical
  laws, voltage, reactive power, losses and dynamics.
* Is total runtime O(V²E)? That is Dinic's per-run bound. Consumer-ordered allocation,
  tree materialization, rebuilding and vulnerability BFS work also count.
