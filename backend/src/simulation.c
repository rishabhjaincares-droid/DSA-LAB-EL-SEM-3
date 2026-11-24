#include "simulation.h"
#include "loader.h"
#include "maxflow.h"
#include "dsu.h"
#include "tarjan.h"
#include <sys/stat.h>
#ifdef _WIN32
#include <windows.h>
#include <direct.h>
#else
#include <sys/time.h>
#endif
double monotonic_ms(void) {
#ifdef _WIN32
    LARGE_INTEGER f, c;
    QueryPerformanceFrequency(&f);
    QueryPerformanceCounter(&c);
    return (double)c.QuadPart * 1000.0 / (double)f.QuadPart;
#else
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000.0 + t.tv_nsec / 1e6;
#endif
}
void sim_clock(double t, char out[32]) {
    long x = (long)t;
    snprintf(out, 32, "%02ld:%02ld:%02ld", x / 3600, (x / 60) % 60, x % 60);
}
const char *event_kind(int k) {
    return k == EV_PROFILE     ? "PROFILE"
           : k == EV_FAIL_NODE ? "NODE_FAULT"
           : k == EV_FAIL_EDGE ? "LINE_FAULT"
           : k == EV_SPIKE     ? "DEMAND_SPIKE"
                               : "REPAIR_COMPLETE";
}
static void log_event(Simulation *s, const char *kind, const char *fmt, ...) {
    if (s->logCount == s->logCap) {
        s->logCap = MAX(32, s->logCap * 2);
        s->log = gg_resize(s->log, sizeof(LogEntry) * s->logCap);
    }
    LogEntry *l = &s->log[s->logCount++];
    l->time = s->time;
    snprintf(l->kind, sizeof(l->kind), "%s", kind);
    va_list a;
    va_start(a, fmt);
    vsnprintf(l->message, sizeof(l->message), fmt, a);
    va_end(a);
}
void sim_init(Simulation *s, const char *root) {
    memset(s, 0, sizeof(*s));
    snprintf(s->dataRoot, sizeof(s->dataRoot), "%s", root);
    s->speed = 1;
    s->cascadeThreshold = 95;
    s->activeRepair = -1;
    s->time = 28800;
    s->lastWall = monotonic_ms();
    graph_init(&s->grid);
    fib_init(&s->events);
    rb_init(&s->consumers);
    skip_init(&s->overloaded);
    queue_init(&s->crew);
}
void sim_free(Simulation *s) {
    graph_free(&s->grid);
    fib_free(&s->events);
    seg_free(&s->demand);
    rb_free(&s->consumers);
    skip_free(&s->overloaded);
    queue_free(&s->crew);
    free(s->scheduled);
    free(s->log);
    free(s->repairs);
    free(s->history);
    free(s->beforeNodes);
    free(s->beforeEdges);
    memset(s, 0, sizeof(*s));
}
void sim_capture(Simulation *s) {
    free(s->beforeNodes);
    s->beforeNodes = gg_alloc(sizeof(Node) * s->grid.n);
    memcpy(s->beforeNodes, s->grid.nodes, sizeof(Node) * s->grid.n);
    free(s->beforeEdges);
    s->beforeEdges = gg_alloc(sizeof(Edge) * s->grid.m);
    memcpy(s->beforeEdges, s->grid.edges, sizeof(Edge) * s->grid.m);
    s->beforeTime = s->time;
    s->beforeDemand = s->totalDemand;
    s->beforeSupplied = s->totalSupplied;
}
void sim_schedule(Simulation *s, Event e) {
    if (s->scheduledCount == s->scheduledCap) {
        s->scheduledCap = MAX(32, s->scheduledCap * 2);
        s->scheduled = gg_resize(s->scheduled, sizeof(Event) * s->scheduledCap);
    }
    int i = s->scheduledCount++;
    s->scheduled[i] = e;
    fib_insert(&s->events, e.time, i);
}
static double profile(int priority, int h) {
    static const double residential[24] = {.62,  .58,  .55, .53,  .55,  .62,  .75, .88,
                                           1,    .86,  .8,  .8,   .85,  .86,  .88, .92,
                                           1.05, 1.22, 1.4, 1.48, 1.38, 1.18, .94, .75};
    if (priority == 1)
        return 1;
    if (priority == 2)
        return h >= 8 && h < 18 ? 1 : h >= 6 && h < 22 ? .72 : .45;
    return residential[h % 24];
}
double sim_demand_at(Simulation *s, double time) {
    double total = 0;
    int hour = ((int)(time / 3600)) % 24;
    for (int i = 0; i < s->grid.n; i++) {
        Node *n = &s->grid.nodes[i];
        if (n->type == CONSUMER) {
            unsigned noise = (unsigned)(i * 1103515245u + (unsigned)(time / 3600) * 12345u);
            double factor = hour == 8 ? 1 : 1 + ((int)(noise % 201) - 100) / 10000.0;
            total +=
                seg_sum(&s->demand, n->area - 1, n->area - 1) * profile(n->priority, hour) * factor;
        }
    }
    return total;
}
void sim_recompute(Simulation *s) {
    double start = monotonic_ms();
    Graph *g = &s->grid;
    rb_free(&s->consumers);
    rb_init(&s->consumers);
    skip_free(&s->overloaded);
    skip_init(&s->overloaded);
    s->totalDemand = s->sourceMW = 0;
    int hour = ((int)(s->time / 3600)) % 24;
    for (int i = 0; i < g->n; i++) {
        Node *n = &g->nodes[i];
        if (n->type == SOURCE && !n->failed)
            s->sourceMW += n->base;
        if (n->type ==
            CONSUMER) { /* Deterministic small hourly noise, exactly 1.0 at initial demo hour. */
            unsigned noise = (unsigned)(i * 1103515245u + (unsigned)(s->time / 3600) * 12345u);
            double factor = hour == 8 ? 1 : 1 + ((int)(noise % 201) - 100) / 10000.0;
            n->demand =
                seg_sum(&s->demand, n->area - 1, n->area - 1) * profile(n->priority, hour) * factor;
            s->totalDemand += n->demand;
            rb_insert(&s->consumers, i, n->priority, n->demand);
        }
    }
    int *order = gg_alloc(sizeof(int) * g->n);
    int count = rb_order(&s->consumers, order);
    s->islands = dsu_islands(g);
    grid_allocate(g, order, count);
    int *reachable = gg_alloc(sizeof(int) * g->n);
    graph_reachable(g, -1, -1, reachable);
    for (int i = 0; i < g->n; i++)
        g->nodes[i].energized = reachable[i];
    free(reachable);
    s->totalSupplied = 0;
    for (int k = 0; k < count; k++) {
        Node *n = &g->nodes[order[k]];
        s->totalSupplied += n->supplied;
        if (n->demand - n->supplied > EPS)
            skip_insert(&s->overloaded, order[k], n->demand - n->supplied);
    }
    free(order);
    s->revision++;
    if (s->historyCount && s->history[s->historyCount - 1].time == s->time)
        s->historyCount--;
    if (s->historyCount == s->historyCap) {
        s->historyCap = MAX(32, s->historyCap * 2);
        s->history = gg_resize(s->history, sizeof(History) * s->historyCap);
    }
    s->history[s->historyCount++] = (History){s->time, s->totalDemand, s->totalSupplied};
    s->recomputeMs = monotonic_ms() - start;
}
int sim_load(Simulation *s, const char *dataset, char *error, size_t size) {
    const char *allowed[] = {"demo", "ieee14", "random100", "random1000", "random5000", "custom"};
    int valid = 0;
    for (int i = 0; i < 6; i++)
        if (!strcmp(dataset, allowed[i]))
            valid = 1;
    if (!valid) {
        snprintf(error, size, "Unknown dataset");
        return 404;
    }
    char dir[512], root[256], name[32];
    snprintf(dir, sizeof(dir), "%s/%s", s->dataRoot, dataset);
    Graph g;
    if (!load_grid(&g, dir, error, size))
        return 400;
    strcpy(root, s->dataRoot);
    snprintf(name, sizeof(name), "%s", dataset);
    unsigned revision = s->revision;
    sim_free(s);
    sim_init(s, root);
    s->revision = revision;
    graph_free(&s->grid);
    s->grid = g;
    strcpy(s->dataset, name);
    for (int i = 0; i < g.n; i++)
        if (g.nodes[i].type == CONSUMER)
            s->areaCount++;
    double *values = gg_alloc(sizeof(double) * s->areaCount);
    for (int i = 0; i < g.n; i++)
        if (g.nodes[i].type == CONSUMER)
            values[g.nodes[i].area - 1] = g.nodes[i].base;
    seg_init(&s->demand, values, s->areaCount);
    free(values);
    sim_recompute(s);
    sim_capture(s);
    log_event(s, "GRID_LOADED", "Loaded %s: %d nodes, %d lines; %.2f MW demand", name, g.n, g.m,
              s->totalDemand);
    sim_schedule(s, (Event){EV_PROFILE, 0, 0, 0, 0, 32400, 0});
    return 200;
}
static void target_name(Simulation *s, int edge, int id, char out[128]) {
    if (edge)
        snprintf(out, 128, "E%d (%s - %s)", id + 1, s->grid.nodes[s->grid.edges[id].from].id,
                 s->grid.nodes[s->grid.edges[id].to].id);
    else
        snprintf(out, 128, "%s", s->grid.nodes[id].id);
}
static void start_crew(Simulation *s) {
    if (s->activeRepair >= 0)
        return;
    int i;
    if (queue_pop(&s->crew, &i)) {
        s->activeRepair = i;
        Repair *r = &s->repairs[i];
        r->start = s->time;
        r->due = s->time + (r->type ? 180 : 300);
        sim_schedule(s, (Event){EV_REPAIR, i, 0, 0, 0, r->due, 0});
        char name[128];
        target_name(s, r->type, r->target, name);
        log_event(s, "REPAIR_STARTED", "Crew dispatched to %s", name);
    }
}
int sim_repair(Simulation *s, int edge, int target, char *error, size_t size) {
    if (target < 0 || target >= (edge ? s->grid.m : s->grid.n)) {
        snprintf(error, size, "Unknown repair target");
        return 404;
    }
    if (!(edge ? s->grid.edges[target].failed : s->grid.nodes[target].failed)) {
        snprintf(error, size, "Target is operational");
        return 409;
    }
    for (int i = 0; i < s->repairCount; i++)
        if (!s->repairs[i].complete && s->repairs[i].target == target &&
            s->repairs[i].type == edge) {
            snprintf(error, size, "Repair already queued");
            return 409;
        }
    if (s->repairCount == s->repairCap) {
        s->repairCap = MAX(16, s->repairCap * 2);
        s->repairs = gg_resize(s->repairs, sizeof(Repair) * s->repairCap);
    }
    int i = s->repairCount++;
    s->repairs[i] = (Repair){target, edge, -1, -1, 0};
    queue_push(&s->crew, i);
    start_crew(s);
    return 200;
}
/* A cascade is intentionally opt-in: ordinary line capacity is a hard max-flow
   bound, while this teaching mode trips a line once its utilization reaches a
   user-selected thermal protection threshold. */
static void apply_cascades(Simulation *s) {
    if (!s->cascadeEnabled)
        return;
    for (int step = 0; step < s->grid.m; step++) {
        int target = -1;
        double worst = s->cascadeThreshold;
        for (int i = 0; i < s->grid.m; i++) {
            Edge *e = &s->grid.edges[i];
            if (!graph_active(&s->grid, i))
                continue;
            double use = 100.0 * fabs(e->flow) / e->capacity;
            if (use + EPS >= s->cascadeThreshold && (target < 0 || use > worst)) {
                target = i;
                worst = use;
            }
        }
        if (target < 0)
            return;
        s->grid.edges[target].failed = 1;
        sim_recompute(s);
        char name[128], error[128];
        target_name(s, 1, target, name);
        log_event(s, "CASCADE_TRIP", "%s tripped at %.1f%% utilization (threshold %.1f%%)",
                  name, worst, s->cascadeThreshold);
        sim_repair(s, 1, target, error, sizeof(error));
    }
}
int sim_set_cascade(Simulation *s, int enabled, double threshold, char *error, size_t size) {
    if (!isfinite(threshold) || threshold < 50 || threshold > 100) {
        snprintf(error, size, "Cascade threshold must be from 50 to 100 percent");
        return 400;
    }
    s->cascadeEnabled = enabled;
    s->cascadeThreshold = threshold;
    log_event(s, "CASCADE_MODE", "Cascading protection %s at %.1f%% utilization",
              enabled ? "enabled" : "disabled", threshold);
    return 200;
}
int sim_fail(Simulation *s, int edge, int target, char *error, size_t size) {
    if (target < 0 || target >= (edge ? s->grid.m : s->grid.n)) {
        snprintf(error, size, "Unknown fault target");
        return 404;
    }
    int *failed = edge ? &s->grid.edges[target].failed : &s->grid.nodes[target].failed;
    if (*failed) {
        snprintf(error, size, "Target already failed");
        return 409;
    }
    *failed = 1;
    char name[128];
    target_name(s, edge, target, name);
    sim_recompute(s);
    log_event(s, edge ? "LINE_FAULT" : "NODE_FAULT",
              "%s failed; %.2f / %.2f MW served across %d islands", name, s->totalSupplied,
              s->totalDemand, s->islands);
    int result = sim_repair(s, edge, target, error, size);
    if (result == 200)
        apply_cascades(s);
    return result;
}
int sim_spike(Simulation *s, int a, int b, double percent, char *error, size_t size) {
    if (a < 1 || b < a || b > s->areaCount || !isfinite(percent) || percent < 0 || percent > 100) {
        snprintf(error, size, "Area range must be within 1..%d; percent 0..100", s->areaCount);
        return 400;
    }
    double current = seg_max(&s->demand, a - 1, b - 1);
    if (current * (1 + percent / 100) > 1e9) {
        snprintf(error, size, "Demand limit exceeded");
        return 400;
    }
    seg_multiply(&s->demand, a - 1, b - 1, 1 + percent / 100);
    sim_recompute(s);
    log_event(s, "DEMAND_SPIKE", "Areas %d-%d demand increased by %.1f%%; %.2f MW unmet", a, b,
              percent, s->totalDemand - s->totalSupplied);
    return 200;
}
static int process(Simulation *s) {
    FibNode *n = fib_pop(&s->events);
    if (!n)
        return 0;
    Event e = s->scheduled[n->value];
    free(n);
    s->time = e.time;
    char error[256];
    if (e.kind == EV_PROFILE) {
        sim_recompute(s);
        log_event(s, "PROFILE", "Hourly demand profile updated; %.2f MW demanded", s->totalDemand);
        e.time += 3600;
        sim_schedule(s, e);
    } else if (e.kind == EV_FAIL_NODE || e.kind == EV_FAIL_EDGE)
        sim_fail(s, e.kind == EV_FAIL_EDGE, e.target, error, sizeof(error));
    else if (e.kind == EV_SPIKE)
        sim_spike(s, e.a, e.b, e.percent, error, sizeof(error));
    else {
        Repair *r = &s->repairs[e.target];
        if (r->type)
            s->grid.edges[r->target].failed = 0;
        else
            s->grid.nodes[r->target].failed = 0;
        r->complete = 1;
        s->activeRepair = -1;
        sim_recompute(s);
        char name[128];
        target_name(s, r->type, r->target, name);
        log_event(s, "REPAIR_COMPLETE", "%s restored; %.2f MW now served", name, s->totalSupplied);
        start_crew(s);
        if (s->demo && s->activeRepair < 0 && !s->crew.size) {
            s->playing = 0;
            s->demo = 0;
            log_event(s, "DEMO_COMPLETE",
                      "Failure, spike, priority allocation and repair sequence complete");
        }
    }
    return 1;
}
int sim_step(Simulation *s) {
    s->playing = 0;
    return process(s);
}
void sim_tick(Simulation *s) {
    double wall = monotonic_ms(), elapsed = MAX(0, wall - s->lastWall);
    s->lastWall = wall;
    if (!s->playing)
        return;
    double until = s->time + elapsed * .06 * s->speed;
    while (s->events.min && s->events.min->key <= until) {
        process(s);
        if (!s->playing)
            return;
    }
    s->time = until;
}
int sim_demo(Simulation *s, char *error, size_t size) {
    int r = sim_load(s, "demo", error, size);
    if (r != 200)
        return r;
    sim_schedule(s,
                 (Event){EV_FAIL_NODE, hash_get(&s->grid.lookup, "S4"), 0, 0, 0, s->time + 15, 0});
    sim_schedule(s, (Event){EV_SPIKE, 0, 3, MIN(7, s->areaCount), 20, s->time + 30, 0});
    s->playing = 1;
    s->speed = 2;
    s->demo = 1;
    log_event(s, "DEMO_STARTED", "Scheduled S4 failure, demand spike, and crew restoration");
    return 200;
}
int sim_import(Simulation *s, const char *nodes, const char *edges, char *error, size_t size) {
    char directory[512], path[600];
    snprintf(directory, sizeof(directory), "%s/custom", s->dataRoot);
#ifdef _WIN32
    mkdir(directory);
#else
    mkdir(directory, 0755);
#endif
    /* Validate in a staging directory before replacing the reusable custom dataset. */
    char staging[512];
    snprintf(staging, sizeof(staging), "%s/import-staging", s->dataRoot);
#ifdef _WIN32
    mkdir(staging);
#else
    mkdir(staging, 0755);
#endif
    const char *names[] = {"nodes.csv", "edges.csv"}, *contents[] = {nodes, edges};
    for (int i = 0; i < 2; i++) {
        snprintf(path, sizeof(path), "%s/%s", staging, names[i]);
        FILE *fp = fopen(path, "wb");
        if (!fp) {
            snprintf(error, size, "Cannot stage CSV import");
            return 500;
        }
        size_t length = strlen(contents[i]);
        int ok = fwrite(contents[i], 1, length, fp) == length;
        int closed = fclose(fp);
        if (!ok || closed) {
            snprintf(error, size, "Cannot write CSV import");
            return 500;
        }
    }
    Graph candidate;
    if (!load_grid(&candidate, staging, error, size))
        return 400;
    graph_free(&candidate); /* Validated input; static filenames prevent arbitrary path writes. */
    for (int i = 0; i < 2; i++) {
        snprintf(path, sizeof(path), "%s/%s", directory, names[i]);
        FILE *fp = fopen(path, "wb");
        if (!fp) {
            snprintf(error, size, "Cannot save imported CSV");
            return 500;
        }
        size_t length = strlen(contents[i]);
        int ok = fwrite(contents[i], 1, length, fp) == length;
        int closed = fclose(fp);
        if (!ok || closed) {
            snprintf(error, size, "Cannot save imported CSV");
            return 500;
        }
    }
    return sim_load(s, "custom", error, size);
}
