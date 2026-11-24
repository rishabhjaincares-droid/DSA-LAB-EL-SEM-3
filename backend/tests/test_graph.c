#include "test.h"
#include "graph.h"
void test_graph(void) {
    Graph g;
    graph_init(&g);
    CHECK(graph_node(&g, "P1", "Plant", SOURCE, 50, 0) == 0);
    CHECK(graph_node(&g, "A", "Area", CONSUMER, 20, 3) == 1);
    CHECK(graph_node(&g, "A", "Duplicate", JUNCTION, 0, 0) == -1);
    CHECK(graph_edge(&g, 0, 1, 20) == 0);
    CHECK(graph_edge(&g, 0, 0, 1) == -1);
    CHECK(graph_edge(&g, 0, 5, 1) == -1);
    CHECK(graph_active(&g, 0));
    g.nodes[1].failed = 1;
    CHECK(!graph_active(&g, 0));
    CHECK(hash_get(&g.lookup, "Plant") == 0);
    graph_free(&g);
}
