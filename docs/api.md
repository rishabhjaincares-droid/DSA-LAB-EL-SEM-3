# GridGuard API contract v1

Same-origin HTTP at `http://127.0.0.1:8080`. Units: MW, milliseconds, simulation seconds.
All displayed domain values originate in C. Frontend may format numbers, draw charts,
and arrange nodes, but cannot calculate allocation, status, coverage, or timing.
Transmission lines are undirected capacity-constrained transport links, not AC power flow.

GET `/api/grid` and all successful mutation endpoints return State:
```
{version:1,revision:integer,dataset:string,time:number,clock:string,playing:boolean,speed:number,
 scenario:string,health:string,
 summary:{nodes:number,edges:number,sourceMW:number,demandMW:number,suppliedMW:number,
 shedMW:number,coveragePercent:number,islands:number,failed:number,recomputeMs:number,
 reserveMW:number,generationUsePercent:number,cascadeEnabled:boolean,cascadeThresholdPercent:number},
 nodes:[{id:string,name:string,type:"SOURCE"|"JUNCTION"|"CONSUMER",baseMW:number,
 demandMW:number,suppliedMW:number,priority:number,area:number,failed:boolean,
 island:number,status:"RESTORED"|"LIMITED"|"DISCONNECTED"}],
 edges:[{id:string,from:string,to:string,capacityMW:number,flowMW:number,failed:boolean,
 active:boolean,utilizationPercent:number,rerouted:boolean}],
 consumers:[same consumer node objects],
 events:[{time:number,clock:string,kind:string,message:string}],
 repairs:[{id:string,type:string,start:number,due:number,status:string}],
 history:[{time:number,demandMW:number,suppliedMW:number}],
 before:{time:number,demandMW:number,suppliedMW:number,coveragePercent:number,
 consumers:[{id:string,demandMW:number,suppliedMW:number,status:string}]},
 forecast:{points:[{time:number,clock:string,demandMW:number}],peakMW:number,peakClock:string},
 notices:[string]}
```
`flowMW` is signed in edge from-to direction. `islands` counts surviving connected
components (including source-less islands), excluding failed nodes. Failed nodes have
island -1. Consumers get area indices 1..C in CSV row order; ranges refer to these indices.
`coveragePercent` is supplied MW / demanded MW, not customer coverage.
`before` captures the state just before the most recent manual fault/spike or demo start.
Equal-tier consumers are allocated in RB-tree order `(priority,demandMW,id)`.
`revision` increases on recomputation and across dataset loads. `rerouted` compares each
active line's flow to the captured pre-event flow. Forecast assumes persistent current
spikes and applies the same hourly demand model; it predicts demand, not supplied MW.
The machine-readable State schema is in `docs/state.schema.json`.
`reserveMW` is unused generation capacity (`sourceMW - suppliedMW`); it is not a
claim that transmission lines could deliver all of that headroom to every consumer.

* POST `/api/fail` `{type:"node"|"edge",id:string}`: immediate fault, auto-queues repair.
* POST `/api/repair` `{type?:"node"|"edge",id:string}`: enqueue repair, never instant restore.
  Single crew, FIFO; node repair 300 s, edge repair 180 s. Duplicate tasks are rejected.
* POST `/api/spike` `{fromArea:integer,toArea:integer,percent:number}`: range [1,C], 0..100.
  Multiplicative, persistent until reset; composes with hourly profiles.
* POST `/api/step` `{}`: process next event; paused thereafter.
* POST `/api/play` `{playing?:boolean,speed?:1|2|5}`: wall clock advances simulation;
  one real second = 60 simulation seconds at 1x. Server owns advancement.
* POST `/api/reset` `{}`: reload current dataset, clear events, reset to 08:00.
* POST `/api/demo` `{}`: reset demo, schedule S4 fault at +15s, spike at +30s,
  restoration by crew, and start playback; no client simulation.
* POST `/api/cascade` `{enabled:boolean,thresholdPercent?:50..100}`: opt-in thermal
  protection. A line at or above the threshold trips, is logged as `CASCADE_TRIP`, and
  is sent to the existing repair queue. Default threshold: 95%.
* POST `/api/setup` `{dataset:"demo"|"ieee14"|"random100"|"random1000"|"random5000"}`:
  atomic load of bundled files; invalid data leaves previous grid intact.
* POST `/api/import` `{nodesCsv:string,edgesCsv:string}`: validate both files in C, then
  load as `custom`. Static staging paths under `data/`; invalid input preserves the
  running grid and previously validated custom CSVs. `custom` is accepted by setup/reset.
  JSON request limit is 2 MiB. CSV values must be finite and at most 1e9 MW; IDs <64
  bytes, names <128 bytes, at most 10,000 nodes and 100,000 edges. Names must be unique
  and cannot collide with another node's ID because both are hash-table lookup aliases.
* GET `/api/status`: `{time,consumers,summary}`.
* GET `/api/events`: `{events,repairs,history}`.
* GET `/api/vulnerabilities`: `{nodes:[{id,areasAffected,affectedMW}],
  bridges:[{id,areasAffected,affectedMW}],basis:string}`. Tarjan on surviving undirected
  graph; affected consumers lose all connectivity to any source if candidate removed.
* GET `/api/contingencies`: independently fails each eligible source/junction or line
  in an isolated graph copy and reruns priority Dinic allocation. Returns ranked rows
  `{id,type,suppliedMW,lostMW}` plus an explicit scope; grids over 256 assets test the
  first 128 eligible candidates to preserve interactive response time.
* GET `/api/structures`: `{rbTree:{root,nodes:[{id,left,right,parent,color,priority,demandMW}]},
  segmentTree:{size,totalMW,maxMW,nodes:[{index,left,right,sumMW,maxMW,lazy}]},
  eventQueue:{size,nodes:[{id,parent,degree,marked,time,kind,target}]},
  sheddingOrder:[string],overloaded:[{id,deficitMW}],repairQueue:[...],
  complexity:{...}}`. These are actual data structure snapshots, not illustrative trees.
* GET `/api/benchmark`: measured repeated workloads; `{seed,repetitions,heaps:[{operations,
  fibMs,binaryMs}],recompute:[{nodes,edges,medianMs,maxMs}],environment,notes:[string]}`.
  Explicit request runs benchmark and returns measurements; no fabricated results.
* GET `/api/report`: full State JSON download.

Errors: HTTP 400 invalid JSON/fields/range, 404 unknown ID/route/dataset, 409 duplicate fault
or repair, 413 body too large, 500 internal/load failure. Body `{error:string}`.
No external credentials, telemetry, customer counts, live frequency, voltage, losses,
or carbon estimates. Such Figma fields are unavailable until an appropriate model exists.
The small local HTTP transport supports Content-Length and connection-close requests;
chunked requests are explicitly rejected. State is in memory; imported custom CSVs persist.
