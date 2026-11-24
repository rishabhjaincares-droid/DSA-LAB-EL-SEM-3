#ifndef GG_GRAPH_H
#define GG_GRAPH_H
#include "hashtable.h"
enum { SOURCE, JUNCTION, CONSUMER };
typedef struct {
    char id[64], name[128];
    int type, priority, failed, island, area, energized;
    double base, demand, supplied;
} Node;
typedef struct {
    int from, to, failed;
    double capacity, flow;
} Edge;
typedef struct {
    int to, edge, next;
} Adjacency;
typedef struct {
    Node *nodes;
    Edge *edges;
    Adjacency *adj;
    int *head;
    int n, m, ncap, mcap;
    HashTable lookup;
} Graph;
void graph_init(Graph *g);
void graph_free(Graph *g);
int graph_node(Graph *g, const char *id, const char *name, int type, double value, int priority);
int graph_edge(Graph *g, int u, int v, double capacity);
int graph_active(const Graph *g, int e);
void graph_random(Graph *g, int n, unsigned seed);
const char *node_status(const Node *n);
#endif
