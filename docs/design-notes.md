# Design correspondence and model gaps

Reference: [GridGuard Figma prototype](https://www.figma.com/proto/0kPXpGb3k0Ybu2I2VbeRQP/DSA-Lab-Sem-3?node-id=4-2&scaling=min-zoom&page-id=0%3A1).
The initial page metadata and the nine prototype frames were inspected. Figma MCP's
Starter-plan quota prevented detailed design context/asset retrieval. The user explicitly
authorized implementation using the visible prototype and available metadata instead.
The result follows the dark navy panels, cyan controls, status chips, typed network nodes,
three-column dashboard, lower detail tabs, inspector, report tables and workspace navigation.
Pixel-perfect component/asset parity has not been established.

| Design content | Implementation |
|---|---|
| Scripted customer counts and 62% / 91% comparison | User approved MW coverage from C and actual grid size. No customer model. |
| 12-node, 13-link network; demand 217 MW | Actual bundled demo is 20 nodes, 23 links, 207 MW at 08:00. |
| S2 failure and 22 / 35 MW residential supply | Actual S4 scenario yields 18 / 35 MW through its 18 MW fallback feeder. |
| Resilience score 78 / 100; risk High/Medium/Low | Score shown as unavailable; no score/risk thresholds supplied. Report shows actual connectivity exposure MW. |
| “Without smart routing” synthetic outcome | Before / after actual snapshots. No invented alternative allocation algorithm. |
| “Smart recovery” versus “full recompute” | Median and maximum of actual full recomputations. No unimplemented incremental solver. |
| Illustrative benchmark values favor Fibonacci heap | Measured host results; binary heap wins this workload. |
| Edmonds–Karp label and complexity | Dinic implementation, with O(V²E) bound per invocation and repeated-consumer caveat. |
| Junction capacity / load labels | Junctions have no capacity field; line capacities and actual flows are displayed instead. |
| Forecast and fixed recalculation progress percentage | C computes hourly demand forecast. Indeterminate spinner during requests; no fabricated progress percentage. |
| UTC clock | SIM clock, an elapsed teaching timeline with no real-world date/time claim. |
| CSV import with a different schema | The project-brief CSV headers are enforced by the C loader. |

Changes to domain values are documented and are never patched into frontend state.
The frontend implements rendering, coordinate layout, number formatting, chart scaling,
HTTP calls and export formatting only. All allocation, profiles, forecasting, event times,
island labels, overload ranking and vulnerability results are C outputs.
