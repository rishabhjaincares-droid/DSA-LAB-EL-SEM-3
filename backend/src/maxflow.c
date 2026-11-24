#include "maxflow.h"
#include "queue.h"
void flow_init(Flow *f, int n) {
    memset(f, 0, sizeof(*f));
    f->n = n;
    f->head = gg_alloc(sizeof(int) * n);
    f->level = gg_alloc(sizeof(int) * n);
    f->iter = gg_alloc(sizeof(int) * n);
    for (int i = 0; i < n; i++)
        f->head[i] = -1;
}
void flow_free(Flow *f) {
    free(f->head);
    free(f->level);
    free(f->iter);
    free(f->arcs);
    memset(f, 0, sizeof(*f));
}
int flow_add(Flow *f, int u, int v, double c, double r) {
    if (f->count + 2 > f->capacity) {
        f->capacity = MAX(32, f->capacity * 2);
        f->arcs = gg_resize(f->arcs, sizeof(FlowArc) * f->capacity);
    }
    int k = f->count;
    f->arcs[f->count++] = (FlowArc){v, f->head[u], c, c};
    f->head[u] = k;
    f->arcs[f->count++] = (FlowArc){u, f->head[v], r, r};
    f->head[v] = k + 1;
    return k;
}
static int bfs(Flow *f, int s, int t) {
    for (int i = 0; i < f->n; i++)
        f->level[i] = -1;
    Queue q;
    queue_init(&q);
    queue_push(&q, s);
    f->level[s] = 0;
    int u;
    while (queue_pop(&q, &u))
        for (int e = f->head[u]; e >= 0; e = f->arcs[e].next) {
            FlowArc a = f->arcs[e];
            if (a.cap > EPS && f->level[a.to] < 0) {
                f->level[a.to] = f->level[u] + 1;
                queue_push(&q, a.to);
            }
        }
    queue_free(&q);
    return f->level[t] >= 0;
}
static double dfs(Flow *f, int u, int t, double amount) {
    if (u == t)
        return amount;
    for (int *ep = &f->iter[u]; *ep >= 0; *ep = f->arcs[*ep].next) {
        int e = *ep;
        FlowArc a = f->arcs[e];
        if (a.cap > EPS && f->level[a.to] == f->level[u] + 1) {
            double x = dfs(f, a.to, t, MIN(amount, a.cap));
            if (x > EPS) {
                f->arcs[e].cap -= x;
                f->arcs[e ^ 1].cap += x;
                return x;
            }
        }
    }
    return 0;
}
double flow_run(Flow *f, int s, int t) {
    double total = 0, x;
    while (bfs(f, s, t)) {
        memcpy(f->iter, f->head, sizeof(int) * f->n);
        while ((x = dfs(f, s, t, 1e30)) > EPS)
            total += x;
    }
    return total;
}
void grid_allocate(Graph *g, const int *order, int count) {
    /* The RB-tree in-order walk groups hospitals before other tiers. Residual reverse
       arcs allow internal rerouting while previously served terminal flows stay fixed. */
    Flow f;
    flow_init(&f, g->n + 2);
    int source = g->n, sink = g->n + 1;
    int *links = gg_alloc(sizeof(int) * g->m);
    for (int i = 0; i < g->m; i++) {
        links[i] = -1;
        g->edges[i].flow = 0;
        if (graph_active(g, i)) {
            Edge e = g->edges[i]; /* Paired capacities model one undirected line with |net flow| <=
                                     capacity. */
            links[i] = flow_add(&f, e.from, e.to, e.capacity, e.capacity);
        }
    }
    for (int i = 0; i < g->n; i++) {
        g->nodes[i].supplied = 0;
        if (g->nodes[i].type == SOURCE && !g->nodes[i].failed)
            flow_add(&f, source, i, g->nodes[i].base, 0);
    } /* Keep the same residual network across tiers and consumers. Previous sink arcs remain
         saturated/fixed: sink is never an internal path node. */
    for (int k = 0; k < count; k++) {
        int i = order[k];
        Node *n = &g->nodes[i];
        if (n->failed)
            continue;
        int e = flow_add(&f, i, sink, n->demand, 0);
        flow_run(&f, source, sink);
        n->supplied = n->demand - f.arcs[e].cap;
    }
    for (int i = 0; i < g->m; i++)
        if (links[i] >= 0)
            g->edges[i].flow = g->edges[i].capacity - f.arcs[links[i]].cap;
    free(links);
    flow_free(&f);
}
