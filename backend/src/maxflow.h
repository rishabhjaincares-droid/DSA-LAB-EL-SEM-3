#ifndef GG_MAXFLOW_H
#define GG_MAXFLOW_H
#include "graph.h"
typedef struct {
    int to, next;
    double cap, initial;
} FlowArc;
typedef struct {
    int n, count, capacity;
    int *head, *level, *iter;
    FlowArc *arcs;
} Flow;
void flow_init(Flow *f, int n);
void flow_free(Flow *f);
int flow_add(Flow *f, int u, int v, double cap, double reverse);
double flow_run(Flow *f, int source, int sink);
void grid_allocate(Graph *g, const int *order, int count);
#endif
