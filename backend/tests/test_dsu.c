#include "test.h"
#include "dsu.h"
void test_dsu(void) {
    DSU d;
    dsu_init(&d, 5);
    dsu_union(&d, 0, 1);
    dsu_union(&d, 1, 2);
    CHECK(dsu_find(&d, 0) == dsu_find(&d, 2));
    CHECK(dsu_find(&d, 0) != dsu_find(&d, 3));
    dsu_free(&d);
    Graph g;
    graph_init(&g);
    for (int i = 0; i < 3; i++) {
        char id[4];
        snprintf(id, 4, "%d", i);
        graph_node(&g, id, id, JUNCTION, 0, 0);
    }
    graph_edge(&g, 0, 1, 1);
    graph_edge(&g, 1, 2, 1);
    CHECK(dsu_islands(&g) == 1);
    g.edges[0].failed = 1;
    CHECK(dsu_islands(&g) == 2);
    g.edges[0].failed = 0;
    CHECK(dsu_islands(&g) == 1);
    graph_free(&g);
}
