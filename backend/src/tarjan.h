#ifndef GG_TARJAN_H
#define GG_TARJAN_H
#include "graph.h"
typedef struct {
    int *articulation, *bridge;
} Vulnerability;
void tarjan(const Graph *g, Vulnerability *v);
void tarjan_free(Vulnerability *v);
int graph_components_without(const Graph *g, int node, int edge);
void graph_reachable(const Graph *g, int node, int edge, int *seen);
#endif
