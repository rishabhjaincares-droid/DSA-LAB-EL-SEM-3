#include "test.h"
#include "tarjan.h"
void test_tarjan(void) {
    srand(19);
    for (int run = 0; run < 100; run++) {
        Graph g;
        graph_init(&g);
        int n = 2 + rand() % 7;
        for (int i = 0; i < n; i++) {
            char id[8];
            snprintf(id, 8, "N%d", i);
            graph_node(&g, id, id, JUNCTION, 0, 0);
        }
        for (int i = 0; i < n * n; i++)
            if (rand() % 3 == 0) {
                int u = rand() % n, v = rand() % n;
                if (u != v)
                    graph_edge(&g, u, v, 1);
            } /* Parallel edges exercise parent-edge IDs rather than parent vertices. */
        if (g.m && run % 2)
            graph_edge(&g, g.edges[0].from, g.edges[0].to, 2);
        if (run % 4 == 0)
            g.nodes[rand() % n].failed = 1;
        Vulnerability v;
        tarjan(&g, &v);
        int base = graph_components_without(&g, -1, -1);
        for (int e = 0; e < g.m; e++)
            CHECK(v.bridge[e] == (graph_components_without(&g, -1, e) > base));
        for (int i = 0; i < n; i++)
            if (!g.nodes[i].failed)
                CHECK(v.articulation[i] == (graph_components_without(&g, i, -1) > base));
        tarjan_free(&v);
        graph_free(&g);
    }
}
