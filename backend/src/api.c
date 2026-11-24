#include "api.h"
#include "tarjan.h"
#include "maxflow.h"
#include "benchmark.h"
static void keystr(Json *j, const char *key, const char *s) {
    json_printf(j, "\"%s\":", key);
    json_string(j, s);
}
static double coverage(double d, double x) {
    return d > EPS ? 100 * x / d : 100;
}
static void summary(Simulation *s, Json *j) {
    int failed = 0;
    for (int i = 0; i < s->grid.n; i++)
        failed += s->grid.nodes[i].failed;
    for (int i = 0; i < s->grid.m; i++)
        failed += s->grid.edges[i].failed;
    json_printf(j,
                "{\"nodes\":%d,\"edges\":%d,\"sourceMW\":%.6f,\"demandMW\":%.6f,\"suppliedMW\":%."
                "6f,\"shedMW\":%.6f,\"coveragePercent\":%.6f,\"islands\":%d,\"failed\":%d,"
                "\"recomputeMs\":%.6f,\"reserveMW\":%.6f,\"generationUsePercent\":%.6f,"
                "\"cascadeEnabled\":%s,\"cascadeThresholdPercent\":%.6f}",
                s->grid.n, s->grid.m, s->sourceMW, s->totalDemand, s->totalSupplied,
                MAX(0, s->totalDemand - s->totalSupplied),
                coverage(s->totalDemand, s->totalSupplied), s->islands, failed, s->recomputeMs,
                MAX(0, s->sourceMW - s->totalSupplied),
                s->sourceMW > EPS ? 100 * s->totalSupplied / s->sourceMW : 0,
                s->cascadeEnabled ? "true" : "false", s->cascadeThreshold);
}
static void node_json(Node *n, Json *j) {
    json_printf(j, "{");
    keystr(j, "id", n->id);
    json_printf(j, ",");
    keystr(j, "name", n->name);
    json_printf(j, ",");
    keystr(j, "type", n->type == SOURCE ? "SOURCE" : n->type == JUNCTION ? "JUNCTION" : "CONSUMER");
    json_printf(j,
                ",\"baseMW\":%.6f,\"demandMW\":%.6f,\"suppliedMW\":%.6f,\"priority\":%d,\"area\":%"
                "d,\"failed\":%s,\"island\":%d,",
                n->base, n->demand, n->supplied, n->priority, n->area, n->failed ? "true" : "false",
                n->island);
    keystr(j, "status", node_status(n));
    json_printf(j, "}");
}
static void consumers(Simulation *s, Json *j) {
    json_printf(j, "[");
    int k = 0;
    for (int i = 0; i < s->grid.n; i++)
        if (s->grid.nodes[i].type == CONSUMER) {
            if (k++)
                json_printf(j, ",");
            node_json(&s->grid.nodes[i], j);
        }
    json_printf(j, "]");
}
static void logs(Simulation *s, Json *j) {
    json_printf(j, "[");
    for (int i = 0; i < s->logCount; i++) {
        LogEntry *l = &s->log[i];
        char c[32];
        sim_clock(l->time, c);
        json_printf(j, "%s{\"time\":%.3f,", i ? "," : "", l->time);
        keystr(j, "clock", c);
        json_printf(j, ",");
        keystr(j, "kind", l->kind);
        json_printf(j, ",");
        keystr(j, "message", l->message);
        json_printf(j, "}");
    }
    json_printf(j, "]");
}
static void repairs(Simulation *s, Json *j) {
    json_printf(j, "[");
    for (int i = 0; i < s->repairCount; i++) {
        Repair *r = &s->repairs[i];
        char name[64];
        if (r->type)
            snprintf(name, sizeof(name), "E%d", r->target + 1);
        else
            strcpy(name, s->grid.nodes[r->target].id);
        json_printf(j, "%s{", i ? "," : "");
        keystr(j, "id", name);
        json_printf(j, ",");
        keystr(j, "type", r->type ? "edge" : "node");
        json_printf(j, ",\"start\":%.3f,\"due\":%.3f,", r->start, r->due);
        keystr(j, "status",
               r->complete            ? "COMPLETE"
               : s->activeRepair == i ? "IN_PROGRESS"
                                      : "QUEUED");
        json_printf(j, "}");
    }
    json_printf(j, "]");
}
static void history(Simulation *s, Json *j) {
    json_printf(j, "[");
    for (int i = 0; i < s->historyCount; i++) {
        History h = s->history[i];
        json_printf(j, "%s{\"time\":%.3f,\"demandMW\":%.6f,\"suppliedMW\":%.6f}", i ? "," : "",
                    h.time, h.demand, h.supplied);
    }
    json_printf(j, "]");
}
void state_json(Simulation *s, Json *j) {
    char clock[32];
    sim_clock(s->time, clock);
    json_printf(j, "{\"version\":1,\"revision\":%u,", s->revision);
    keystr(j, "dataset", s->dataset);
    json_printf(j, ",\"time\":%.3f,", s->time);
    keystr(j, "clock", clock);
    json_printf(j, ",\"playing\":%s,\"speed\":%d,", s->playing ? "true" : "false", s->speed);
    keystr(j, "scenario",
           s->demo                                   ? "Demo"
           : s->totalSupplied + EPS < s->totalDemand ? "Disrupted"
                                                     : "Normal");
    json_printf(j, ",");
    keystr(j, "health",
           s->totalSupplied + EPS < s->totalDemand ? "Supply disrupted" : "All demand served");
    json_printf(j, ",\"summary\":");
    summary(s, j);
    json_printf(j, ",\"nodes\":[");
    for (int i = 0; i < s->grid.n; i++) {
        if (i)
            json_printf(j, ",");
        node_json(&s->grid.nodes[i], j);
    }
    json_printf(j, "],\"edges\":[");
    for (int i = 0; i < s->grid.m; i++) {
        Edge e = s->grid.edges[i];
        json_printf(j, "%s{\"id\":\"E%d\",", i ? "," : "", i + 1);
        keystr(j, "from", s->grid.nodes[e.from].id);
        json_printf(j, ",");
        keystr(j, "to", s->grid.nodes[e.to].id);
        json_printf(j,
                    ",\"capacityMW\":%.6f,\"flowMW\":%.6f,\"failed\":%s,\"active\":%s,"
                    "\"utilizationPercent\":%.6f,\"rerouted\":%s}",
                    e.capacity, e.flow, e.failed ? "true" : "false",
                    graph_active(&s->grid, i) ? "true" : "false", 100 * fabs(e.flow) / e.capacity,
                    s->beforeEdges && graph_active(&s->grid, i) &&
                            fabs(e.flow - s->beforeEdges[i].flow) > EPS
                        ? "true"
                        : "false");
    }
    json_printf(j, "],\"consumers\":");
    consumers(s, j);
    json_printf(j, ",\"events\":");
    logs(s, j);
    json_printf(j, ",\"repairs\":");
    repairs(s, j);
    json_printf(j, ",\"history\":");
    history(s, j);
    json_printf(j,
                ",\"before\":{\"time\":%.3f,\"demandMW\":%.6f,\"suppliedMW\":%.6f,"
                "\"coveragePercent\":%.6f,\"consumers\":[",
                s->beforeTime, s->beforeDemand, s->beforeSupplied,
                coverage(s->beforeDemand, s->beforeSupplied));
    int k = 0;
    for (int i = 0; s->beforeNodes && i < s->grid.n; i++)
        if (s->beforeNodes[i].type == CONSUMER) {
            Node *n = &s->beforeNodes[i];
            json_printf(j, "%s{", k++ ? "," : "");
            keystr(j, "id", n->id);
            json_printf(j, ",\"demandMW\":%.6f,\"suppliedMW\":%.6f,", n->demand, n->supplied);
            keystr(j, "status", node_status(n));
            json_printf(j, "}");
        }
    json_printf(j, "]},\"forecast\":{\"points\":[");
    double peak = 0, peakTime = s->time;
    double start = floor(s->time / 3600) * 3600;
    for (int h = 0; h <= 24; h++) {
        double time = start + h * 3600, d = sim_demand_at(s, time);
        char c[32];
        sim_clock(time, c);
        if (d > peak) {
            peak = d;
            peakTime = time;
        }
        json_printf(j, "%s{\"time\":%.3f,\"demandMW\":%.6f,\"clock\":", h ? "," : "", time, d);
        json_string(j, c);
        json_printf(j, "}");
    }
    char peakClock[32];
    sim_clock(peakTime, peakClock);
    json_printf(j, "],\"peakMW\":%.6f,\"peakClock\":", peak);
    json_string(j, peakClock);
    json_printf(j, "},\"notices\":[\"Coverage is MW served, not customer counts.\",\"Capacitated "
                   "transport model; no electrical voltage, frequency or losses.\",\"Forecast "
                   "models demand only, assuming current spikes persist.\"");
    if (!strcmp(s->dataset, "ieee14"))
        json_printf(j, ",\"IEEE14: 14 buses plus generator/load terminals; original line ratings "
                       "unspecified, using total-demand transport bounds.\"");
    json_printf(j, "]}");
}
static void vulnerabilities(Simulation *s, Json *j) {
    Graph *g = &s->grid;
    Vulnerability v;
    tarjan(g, &v);
    int *before = gg_alloc(sizeof(int) * g->n), *after = gg_alloc(sizeof(int) * g->n);
    graph_reachable(g, -1, -1, before);
    json_printf(j, "{\"basis\":\"Tarjan articulation points and bridges on surviving undirected "
                   "graph; affected areas lose connectivity to all sources\",\"nodes\":[");
    for (int type = 0; type < 2; type++) {
        int k = 0, limit = type ? g->m : g->n;
        for (int i = 0; i < limit; i++)
            if (type ? v.bridge[i] : v.articulation[i]) {
                graph_reachable(g, type ? -1 : i, type ? i : -1, after);
                double mw = 0;
                json_printf(j, "%s{\"id\":", k++ ? "," : "");
                if (type) {
                    char id[32];
                    snprintf(id, sizeof(id), "E%d", i + 1);
                    json_string(j, id);
                } else
                    json_string(j, g->nodes[i].id);
                json_printf(j, ",\"areasAffected\":[");
                int a = 0;
                for (int c = 0; c < g->n; c++)
                    if (g->nodes[c].type == CONSUMER && before[c] && !after[c]) {
                        if (a++)
                            json_printf(j, ",");
                        json_string(j, g->nodes[c].id);
                        mw += g->nodes[c].demand;
                    }
                json_printf(j, "],\"affectedMW\":%.6f}", mw);
            }
        if (!type)
            json_printf(j, "],\"bridges\":[");
    }
    json_printf(j, "]}");
    free(before);
    free(after);
    tarjan_free(&v);
}
typedef struct { char id[64], type[8]; double supplied, lost; } Contingency;
static int contingency_cmp(const void *a, const void *b) {
    const Contingency *x = a, *y = b;
    return y->lost > x->lost ? 1 : y->lost < x->lost ? -1 : strcmp(x->id, y->id);
}
/* Each candidate gets an isolated graph copy. This is a real N-1 max-flow
   calculation, not an estimate; the bounded candidate count keeps the page
   responsive on benchmark-scale grids. */
static void contingencies(Simulation *s, Json *j) {
    Graph *g = &s->grid;
    int max = g->n + g->m <= 256 ? g->n + g->m : 128;
    Contingency *rows = gg_alloc(sizeof(*rows) * max);
    int *order = gg_alloc(sizeof(int) * g->n), count = rb_order(&s->consumers, order), n = 0;
    for (int pass = 0; pass < 2 && n < max; pass++) {
        int limit = pass ? g->m : g->n;
        for (int i = 0; i < limit && n < max; i++) {
            if (pass ? !graph_active(g, i) : (g->nodes[i].failed || g->nodes[i].type == CONSUMER))
                continue;
            Graph copy = *g;
            copy.nodes = gg_alloc(sizeof(Node) * g->n);
            copy.edges = gg_alloc(sizeof(Edge) * g->m);
            memcpy(copy.nodes, g->nodes, sizeof(Node) * g->n);
            memcpy(copy.edges, g->edges, sizeof(Edge) * g->m);
            if (pass) copy.edges[i].failed = 1; else copy.nodes[i].failed = 1;
            grid_allocate(&copy, order, count);
            double supplied = 0;
            for (int c = 0; c < copy.n; c++) if (copy.nodes[c].type == CONSUMER) supplied += copy.nodes[c].supplied;
            if (pass)
                snprintf(rows[n].id, sizeof(rows[n].id), "E%d", i + 1);
            else
                snprintf(rows[n].id, sizeof(rows[n].id), "%s", g->nodes[i].id);
            strcpy(rows[n].type, pass ? "edge" : "node");
            rows[n].supplied = supplied;
            rows[n++].lost = MAX(0, s->totalSupplied - supplied);
            free(copy.nodes); free(copy.edges);
        }
    }
    qsort(rows, n, sizeof(*rows), contingency_cmp);
    json_printf(j, "{\"basis\":\"N-1 contingency: independently fail one currently operational source/junction or line, then rerun priority Dinic allocation\",\"scope\":");
    if (g->n + g->m <= 256) json_printf(j, "\"all eligible assets\"");
    else json_printf(j, "\"first %d eligible assets (bounded for interactive benchmark grids)\"", max);
    json_printf(j, ",\"baselineSuppliedMW\":%.6f,\"ranked\":[", s->totalSupplied);
    for (int i = 0; i < n; i++)
        json_printf(j, "%s{\"id\":\"%s\",\"type\":\"%s\",\"suppliedMW\":%.6f,\"lostMW\":%.6f}",
                    i ? "," : "", rows[i].id, rows[i].type, rows[i].supplied, rows[i].lost);
    json_printf(j, "]}");
    free(order); free(rows);
}
static void rb_nodes(Simulation *s, RBNode *n, Json *j, int *count) {
    RBTree *t = &s->consumers;
    if (n == t->nil)
        return;
    if ((*count)++)
        json_printf(j, ",");
    json_printf(j, "{");
    keystr(j, "id", s->grid.nodes[n->id].id);
    json_printf(j, ",\"left\":");
    if (n->left == t->nil)
        json_printf(j, "null");
    else
        json_string(j, s->grid.nodes[n->left->id].id);
    json_printf(j, ",\"right\":");
    if (n->right == t->nil)
        json_printf(j, "null");
    else
        json_string(j, s->grid.nodes[n->right->id].id);
    json_printf(j, ",\"parent\":");
    if (n->parent == t->nil)
        json_printf(j, "null");
    else
        json_string(j, s->grid.nodes[n->parent->id].id);
    json_printf(j, ",\"color\":\"%s\",\"priority\":%d,\"demandMW\":%.6f}", n->red ? "RED" : "BLACK",
                n->priority, n->demand);
    rb_nodes(s, n->left, j, count);
    rb_nodes(s, n->right, j, count);
}
static void seg_nodes(SegmentTree *s, int k, int l, int r, Json *j, int *count) {
    if ((*count)++)
        json_printf(j, ",");
    json_printf(
        j, "{\"index\":%d,\"left\":%d,\"right\":%d,\"sumMW\":%.6f,\"maxMW\":%.6f,\"lazy\":%.6f}", k,
        l + 1, r + 1, s->sum[k], s->max[k], s->lazy[k]);
    if (l < r) {
        int m = (l + r) / 2;
        seg_nodes(s, k * 2, l, m, j, count);
        seg_nodes(s, k * 2 + 1, m + 1, r, j, count);
    }
}
static void fib_nodes(Simulation *s, FibNode *n, Json *j, int *count) {
    if (!n)
        return;
    FibNode *x = n;
    do {
        if ((*count)++)
            json_printf(j, ",");
        Event *e = &s->scheduled[x->value];
        json_printf(j, "{\"id\":%d,\"parent\":", x->value);
        if (x->parent)
            json_printf(j, "%d", x->parent->value);
        else
            json_printf(j, "null");
        json_printf(j, ",\"degree\":%d,\"marked\":%s,\"time\":%.3f,", x->degree,
                    x->marked ? "true" : "false", x->key);
        keystr(j, "kind", event_kind(e->kind));
        json_printf(j, ",\"target\":%d}", e->target);
        fib_nodes(s, x->child, j, count);
        x = x->right;
    } while (x != n);
}
static void structures(Simulation *s, Json *j) {
    json_printf(j, "{\"rbTree\":{\"root\":");
    if (s->consumers.root == s->consumers.nil)
        json_printf(j, "null");
    else
        json_string(j, s->grid.nodes[s->consumers.root->id].id);
    json_printf(j, ",\"nodes\":[");
    int count = 0;
    rb_nodes(s, s->consumers.root, j, &count);
    json_printf(j, "]},\"segmentTree\":{\"size\":%d,\"totalMW\":%.6f,\"maxMW\":%.6f,\"nodes\":[",
                s->demand.n, s->demand.sum[1], s->demand.max[1]);
    count = 0;
    if (s->demand.n)
        seg_nodes(&s->demand, 1, 0, s->demand.n - 1, j, &count);
    json_printf(j, "]},\"eventQueue\":{\"size\":%lu,\"nodes\":[", (unsigned long)s->events.size);
    count = 0;
    fib_nodes(s, s->events.min, j, &count);
    json_printf(j, "]},\"sheddingOrder\":[");
    int *order = gg_alloc(sizeof(int) * s->grid.n);
    count = rb_order(&s->consumers, order);
    for (int i = 0; i < count; i++) {
        if (i)
            json_printf(j, ",");
        json_string(j, s->grid.nodes[order[i]].id);
    }
    free(order);
    json_printf(j, "],\"overloaded\":[");
    SkipNode *x = s->overloaded.head->next[0];
    count = 0;
    while (x) {
        json_printf(j, "%s{", count++ ? "," : "");
        keystr(j, "id", s->grid.nodes[x->id].id);
        json_printf(j, ",\"deficitMW\":%.6f}", x->score);
        x = x->next[0];
    }
    json_printf(j, "],\"repairQueue\":");
    repairs(s, j);
    json_printf(
        j,
        ",\"complexity\":{\"rbTree\":\"insert/delete O(log C), ordered walk "
        "O(C)\",\"segmentTree\":\"range multiply/sum/max O(log C); demand materialization O(C log "
        "C)\",\"eventQueue\":\"insert/decrease O(1) amortized; extract O(log E) "
        "amortized\",\"dsu\":\"rebuilt O((V+E) alpha(V)) after each change\",\"maxFlow\":\"Dinic "
        "O(V^2 E) per run; one consumer sink is added in RB order\"}}");
}
static int error_json(Json *j, int code, const char *error) {
    json_printf(j, "{\"error\":");
    json_string(j, error);
    json_printf(j, "}");
    return code;
}
static int target(Simulation *s, int edge, const char *id) {
    if (!id)
        return -1;
    if (!edge)
        return hash_get(&s->grid.lookup, id);
    char *end;
    if (id[0] != 'E')
        return -1;
    long v = strtol(id + 1, &end, 10);
    return *end || v < 1 || v > s->grid.m ? -1 : (int)v - 1;
}
int api_handle(Simulation *s, const char *method, const char *path, const char *body, Json *j) {
    if (!strcmp(method, "GET")) {
        if (!strcmp(path, "/api/grid") || !strcmp(path, "/api/report")) {
            state_json(s, j);
            return 200;
        }
        if (!strcmp(path, "/api/status")) {
            json_printf(j, "{\"time\":%.3f,\"consumers\":", s->time);
            consumers(s, j);
            json_printf(j, ",\"summary\":");
            summary(s, j);
            json_printf(j, "}");
            return 200;
        }
        if (!strcmp(path, "/api/events")) {
            json_printf(j, "{\"events\":");
            logs(s, j);
            json_printf(j, ",\"repairs\":");
            repairs(s, j);
            json_printf(j, ",\"history\":");
            history(s, j);
            json_printf(j, "}");
            return 200;
        }
        if (!strcmp(path, "/api/vulnerabilities")) {
            vulnerabilities(s, j);
            return 200;
        }
        if (!strcmp(path, "/api/contingencies")) {
            contingencies(s, j);
            return 200;
        }
        if (!strcmp(path, "/api/structures")) {
            structures(s, j);
            return 200;
        }
        if (!strcmp(path, "/api/benchmark")) {
            benchmark_json(j);
            s->lastWall = monotonic_ms();
            return 200;
        }
        return error_json(j, 404, "Unknown endpoint");
    }
    if (strcmp(method, "POST"))
        return error_json(j, 405, "Use GET or POST");
    if (!strcmp(path, "/api/import")) {
        char *nodes, *edges;
        if (!json_csv_pair(body, &nodes, &edges))
            return error_json(j, 400, "Expected nodesCsv and edgesCsv strings");
        char error[512];
        int result = sim_import(s, nodes, edges, error, sizeof(error));
        free(nodes);
        free(edges);
        if (result != 200)
            return error_json(j, result, error);
        state_json(s, j);
        return 200;
    }
    JsonObject o;
    if (!json_parse(body, &o))
        return error_json(j, 400, "Expected a flat JSON object with valid scalar values");
    char error[512] = "Invalid request";
    int result = 200;
    if (!strcmp(path, "/api/fail") || !strcmp(path, "/api/repair")) {
        const char *type = json_text(&o, "type"), *id = json_text(&o, "id");
        if (!id || (!type && !strcmp(path, "/api/fail")) ||
            (type && strcmp(type, "node") && strcmp(type, "edge")))
            return error_json(j, 400, "Expected id and type node or edge");
        int edge = type ? !strcmp(type, "edge") : hash_get(&s->grid.lookup, id) < 0;
        int t = target(s, edge, id);
        if (t < 0)
            return error_json(j, 404, "Unknown target ID");
        if (!strcmp(path, "/api/fail")) { /* Capture only on accepted mutations. */
            if (edge ? s->grid.edges[t].failed : s->grid.nodes[t].failed)
                return error_json(j, 409, "Target already failed");
            sim_capture(s);
            result = sim_fail(s, edge, t, error, sizeof(error));
        } else
            result = sim_repair(s, edge, t, error, sizeof(error));
    } else if (!strcmp(path, "/api/spike")) {
        double a, b, p;
        if (!json_number(&o, "fromArea", &a) || !json_number(&o, "toArea", &b) ||
            !json_number(&o, "percent", &p) || a != floor(a) || b != floor(b) || a < 1 ||
            b > s->areaCount || a > b || p < 0 || p > 100)
            return error_json(j, 400, "Invalid area range or spike percentage");
        if (seg_max(&s->demand, (int)a - 1, (int)b - 1) * (1 + p / 100) > 1e9)
            return error_json(j, 400, "Demand limit exceeded");
        sim_capture(s);
        result = sim_spike(s, (int)a, (int)b, p, error, sizeof(error));
    } else if (!strcmp(path, "/api/step"))
        sim_step(s);
    else if (!strcmp(path, "/api/play")) {
        const JsonField *playing = json_field(&o, "playing");
        double speed = s->speed;
        if ((playing && playing->type != 3) ||
            (json_field(&o, "speed") && !json_number(&o, "speed", &speed)) ||
            (speed != 1 && speed != 2 && speed != 5))
            return error_json(j, 400, "playing must be boolean and speed must be 1, 2 or 5");
        s->speed = (int)speed;
        s->playing = playing ? (int)playing->number : 1;
        s->lastWall = monotonic_ms();
    } else if (!strcmp(path, "/api/reset")) {
        char dataset[32];
        strcpy(dataset, s->dataset);
        result = sim_load(s, dataset, error, sizeof(error));
    } else if (!strcmp(path, "/api/setup")) {
        const char *dataset = json_text(&o, "dataset");
        if (!dataset)
            return error_json(j, 400, "Expected dataset");
        result = sim_load(s, dataset, error, sizeof(error));
    } else if (!strcmp(path, "/api/demo"))
        result = sim_demo(s, error, sizeof(error));
    else if (!strcmp(path, "/api/cascade")) {
        const JsonField *enabled = json_field(&o, "enabled");
        double threshold = s->cascadeThreshold;
        if (!enabled || enabled->type != 3 ||
            (json_field(&o, "thresholdPercent") && !json_number(&o, "thresholdPercent", &threshold)))
            return error_json(j, 400, "enabled must be boolean; thresholdPercent must be numeric");
        result = sim_set_cascade(s, (int)enabled->number, threshold, error, sizeof(error));
    }
    else
        return error_json(j, 404, "Unknown endpoint");
    if (result != 200)
        return error_json(j, result, error);
    state_json(s, j);
    return 200;
}
