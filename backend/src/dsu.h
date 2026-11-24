#ifndef GG_DSU_H
#define GG_DSU_H
#include "graph.h"
typedef struct {
    int *parent, *size, n;
} DSU;
void dsu_init(DSU *d, int n);
void dsu_free(DSU *d);
int dsu_find(DSU *d, int x);
void dsu_union(DSU *d, int a, int b);
int dsu_islands(Graph *g);
#endif
