#include "graph.h"
void graph_init(Graph *g) {
    memset(g, 0, sizeof(*g));
    hash_init(&g->lookup, 32);
}
void graph_free(Graph *g) {
    free(g->nodes);
    free(g->edges);
    free(g->adj);
    free(g->head);
    hash_free(&g->lookup);
    memset(g, 0, sizeof(*g));
}
int graph_node(Graph *g, const char *id, const char *name, int t, double v, int p) {
    if (strlen(id) >= 64 || strlen(name) >= 128 || hash_get(&g->lookup, id) >= 0 || !isfinite(v) ||
        v < 0)
        return -1;
    if (g->n == g->ncap) {
        g->ncap = MAX(32, g->ncap * 2);
        g->nodes = gg_resize(g->nodes, sizeof(Node) * g->ncap);
        g->head = gg_resize(g->head, sizeof(int) * g->ncap);
    }
    int i = g->n++;
    Node *a = &g->nodes[i];
    memset(a, 0, sizeof(*a));
    strcpy(a->id, id);
    strcpy(a->name, name);
    a->type = t;
    a->base = v;
    a->demand = t == CONSUMER ? v : 0;
    a->priority = p;
    a->island = -1;
    g->head[i] = -1;
    hash_put(&g->lookup, id, i);
    hash_put(&g->lookup, name, i);
    return i;
}
int graph_edge(Graph *g, int u, int v, double c) {
    if (u < 0 || v < 0 || u >= g->n || v >= g->n || u == v || !isfinite(c) || c <= 0)
        return -1;
    if (g->m == g->mcap) {
        g->mcap = MAX(32, g->mcap * 2);
        g->edges = gg_resize(g->edges, sizeof(Edge) * g->mcap);
        g->adj = gg_resize(g->adj, sizeof(Adjacency) * 2 * g->mcap);
    }
    int e = g->m++;
    g->edges[e] = (Edge){u, v, 0, c, 0};
    g->adj[2 * e] = (Adjacency){v, e, g->head[u]};
    g->head[u] = 2 * e;
    g->adj[2 * e + 1] = (Adjacency){u, e, g->head[v]};
    g->head[v] = 2 * e + 1;
    return e;
}
int graph_active(const Graph *g, int e) {
    Edge a = g->edges[e];
    return !a.failed && !g->nodes[a.from].failed && !g->nodes[a.to].failed;
}
const char *node_status(const Node *n) {
    return n->failed || !n->energized ||
                   (n->type == CONSUMER && n->supplied < EPS && n->demand > EPS)
               ? "DISCONNECTED"
           : n->supplied + EPS < n->demand ? "LIMITED"
                                           : "RESTORED";
}
static unsigned rnd(unsigned *s) {
    *s = *s * 1664525u + 1013904223u;
    return *s;
}
void graph_random(Graph *g, int n, unsigned seed) {
    graph_init(g);
    for (int i = 0; i < n; i++) {
        char id[64];
        snprintf(id, sizeof(id), "N%d", i);
        graph_node(g, id, id,
                   i == 0       ? SOURCE
                   : i % 3 == 0 ? JUNCTION
                                : CONSUMER,
                   i == 0       ? n * 12.0
                   : i % 3 == 0 ? 0
                                : 5 + rnd(&seed) % 25,
                   1 + i % 3);
    }
    for (int i = 1; i < n; i++)
        graph_edge(g, (i - 1) / 2, i, 30 + rnd(&seed) % 180);
    for (int i = 0; i < n; i++) {
        int u = rnd(&seed) % n, v = rnd(&seed) % n;
        if (u != v)
            graph_edge(g, u, v, 30 + rnd(&seed) % 180);
    }
}
