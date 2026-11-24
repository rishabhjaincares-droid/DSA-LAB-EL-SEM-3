#include "tarjan.h"
#include "queue.h"
static void visit(const Graph *g, int u, int pe, int *disc, int *low, int *tick, Vulnerability *v) {
    disc[u] = low[u] = ++*tick;
    int children = 0;
    for (int a = g->head[u]; a >= 0; a = g->adj[a].next) {
        int e = g->adj[a].edge, w = g->adj[a].to;
        if (e == pe || !graph_active(g, e))
            continue;
        if (!disc[w]) {
            children++;
            visit(g, w, e, disc, low, tick, v);
            low[u] = MIN(low[u], low[w]);
            if (pe >= 0 && low[w] >= disc[u])
                v->articulation[u] = 1;
            if (low[w] > disc[u])
                v->bridge[e] = 1;
        } else
            low[u] = MIN(low[u], disc[w]);
    }
    if (pe < 0 && children > 1)
        v->articulation[u] = 1;
}
void tarjan(const Graph *g, Vulnerability *v) {
    v->articulation = gg_alloc(sizeof(int) * g->n);
    v->bridge = gg_alloc(sizeof(int) * g->m);
    int *d = gg_alloc(sizeof(int) * g->n), *l = gg_alloc(sizeof(int) * g->n), t = 0;
    for (int i = 0; i < g->n; i++)
        if (!d[i] && !g->nodes[i].failed)
            visit(g, i, -1, d, l, &t, v);
    free(d);
    free(l);
}
void tarjan_free(Vulnerability *v) {
    free(v->articulation);
    free(v->bridge);
}
static void flood(const Graph *g, Queue *q, int skip, int edge, int *seen) {
    int u;
    while (queue_pop(q, &u))
        for (int a = g->head[u]; a >= 0; a = g->adj[a].next) {
            int e = g->adj[a].edge, w = g->adj[a].to;
            if (e != edge && w != skip && graph_active(g, e) && !seen[w]) {
                seen[w] = 1;
                queue_push(q, w);
            }
        }
}
void graph_reachable(const Graph *g, int node, int edge, int *seen) {
    memset(seen, 0, sizeof(int) * g->n);
    Queue q;
    queue_init(&q);
    for (int i = 0; i < g->n; i++)
        if (i != node && !g->nodes[i].failed && g->nodes[i].type == SOURCE) {
            seen[i] = 1;
            queue_push(&q, i);
        }
    flood(g, &q, node, edge, seen);
    queue_free(&q);
}
int graph_components_without(const Graph *g, int node, int edge) {
    int *seen = gg_alloc(sizeof(int) * g->n), c = 0;
    Queue q;
    queue_init(&q);
    for (int i = 0; i < g->n; i++)
        if (i != node && !g->nodes[i].failed && !seen[i]) {
            c++;
            seen[i] = 1;
            queue_push(&q, i);
            flood(g, &q, node, edge, seen);
        }
    queue_free(&q);
    free(seen);
    return c;
}
