#include "dsu.h"
void dsu_init(DSU *d, int n) {
    d->n = n;
    d->parent = gg_alloc(sizeof(int) * n);
    d->size = gg_alloc(sizeof(int) * n);
    for (int i = 0; i < n; i++) {
        d->parent[i] = i;
        d->size[i] = 1;
    }
}
void dsu_free(DSU *d) {
    free(d->parent);
    free(d->size);
    memset(d, 0, sizeof(*d));
}
int dsu_find(DSU *d, int x) {
    int r = x;
    while (r != d->parent[r])
        r = d->parent[r];
    while (x != r) {
        int p = d->parent[x];
        d->parent[x] = r;
        x = p;
    }
    return r;
}
void dsu_union(DSU *d, int a, int b) {
    a = dsu_find(d, a);
    b = dsu_find(d, b);
    if (a == b)
        return;
    if (d->size[a] < d->size[b]) {
        int t = a;
        a = b;
        b = t;
    }
    d->parent[b] = a;
    d->size[a] += d->size[b];
}
int dsu_islands(Graph *g) {
    /* DSU cannot split an old union. Rebuild from active edges after every fault. */
    DSU d;
    dsu_init(&d, g->n);
    for (int i = 0; i < g->m; i++)
        if (graph_active(g, i))
            dsu_union(&d, g->edges[i].from, g->edges[i].to);
    int *labels = gg_alloc(sizeof(int) * g->n), count = 0;
    for (int i = 0; i < g->n; i++)
        labels[i] = -1;
    for (int i = 0; i < g->n; i++) {
        if (g->nodes[i].failed) {
            g->nodes[i].island = -1;
            continue;
        }
        int r = dsu_find(&d, i);
        if (labels[r] < 0)
            labels[r] = count++;
        g->nodes[i].island = labels[r];
    }
    free(labels);
    dsu_free(&d);
    return count;
}
