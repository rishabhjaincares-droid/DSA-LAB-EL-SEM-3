#ifndef GG_SIMULATION_H
#define GG_SIMULATION_H
#include "graph.h"
#include "fibheap.h"
#include "segtree.h"
#include "rbtree.h"
#include "skiplist.h"
#include "queue.h"
enum { EV_PROFILE, EV_FAIL_NODE, EV_FAIL_EDGE, EV_SPIKE, EV_REPAIR };
typedef struct {
    int kind, target, a, b;
    double percent, time;
    int generation;
} Event;
typedef struct {
    double time;
    char kind[24], message[256];
} LogEntry;
typedef struct {
    int target, type;
    double start, due;
    int complete;
} Repair;
typedef struct {
    double time, demand, supplied;
} History;
typedef struct {
    Graph grid;
    FibHeap events;
    SegmentTree demand;
    RBTree consumers;
    SkipList overloaded;
    Queue crew;
    Event *scheduled;
    int scheduledCount, scheduledCap;
    LogEntry *log;
    int logCount, logCap;
    Repair *repairs;
    int repairCount, repairCap;
    int activeRepair;
    History *history;
    int historyCount, historyCap;
    double time, lastWall, recomputeMs;
    int playing, speed, islands, areaCount, demo;
    int cascadeEnabled;
    double cascadeThreshold;
    unsigned revision;
    double totalDemand, totalSupplied, sourceMW;
    char dataset[32], dataRoot[256];
    Node *beforeNodes;
    Edge *beforeEdges;
    double beforeTime, beforeDemand, beforeSupplied;
    int generation;
} Simulation;
void sim_init(Simulation *s, const char *root);
void sim_free(Simulation *s);
int sim_load(Simulation *s, const char *dataset, char *error, size_t size);
void sim_recompute(Simulation *s);
void sim_capture(Simulation *s);
int sim_fail(Simulation *s, int edge, int target, char *error, size_t size);
int sim_repair(Simulation *s, int edge, int target, char *error, size_t size);
int sim_spike(Simulation *s, int a, int b, double percent, char *error, size_t size);
void sim_schedule(Simulation *s, Event event);
int sim_step(Simulation *s);
void sim_tick(Simulation *s);
int sim_demo(Simulation *s, char *error, size_t size);
int sim_set_cascade(Simulation *s, int enabled, double threshold, char *error, size_t size);
int sim_import(Simulation *s, const char *nodes, const char *edges, char *error, size_t size);
void sim_clock(double time, char out[32]);
const char *event_kind(int kind);
double sim_demand_at(Simulation *s, double time);
#endif
