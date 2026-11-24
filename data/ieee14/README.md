# IEEE 14-bus transport adaptation

Source: [MATPOWER case14](https://github.com/MATPOWER/matpower/blob/master/data/case14.m),
converted there from the University of Washington IEEE CDF archive (1962 test system).
`scripts/generate_grids.py` records the extracted Pd, Pmax and all branch endpoints.

Fourteen original buses remain junctions; five generator terminals and eleven demand
terminals are added (30 CSV nodes, 36 links). Splitting terminals preserves simultaneous
generation and load at a bus, which a single-type CSV row cannot otherwise encode.
Original branch rateA is 0, meaning unspecified/unlimited. Each original branch therefore
uses 259 MW (total active demand) as a finite transport bound, **not a thermal rating**.
Terminal link capacities equal their generator Pmax or load Pd. All loads use residential
priority as a declared teaching assumption; IEEE14 does not supply criticality labels.

This is a topology/active-demand adaptation for a capacitated transport simulator.
It does not solve IEEE AC/DC power flow: no impedance, reactive power, angle, voltage,
transformer, losses or Kirchhoff constraints. Outputs cannot be represented as validated
electrical operating limits. Hourly profiles and failures are GridGuard assumptions.
