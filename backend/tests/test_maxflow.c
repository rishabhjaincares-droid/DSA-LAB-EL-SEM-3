#include "test.h"
#include "maxflow.h"
void test_maxflow(void) {
    srand(42);
    for (int run = 0; run < 100; run++) {
        int n = 2 + rand() % 6;
        double cap[8][8] = {{0}};
        Flow f;
        flow_init(&f, n);
        for (int u = 0; u < n; u++)
            for (int v = u + 1; v < n; v++)
                if (rand() % 3) {
                    double a = rand() % 10, b = rand() % 10;
                    cap[u][v] += a;
                    cap[v][u] += b;
                    flow_add(&f, u, v, a, b);
                }
        double cut = 1e30;
        for (int mask = 0; mask < (1 << n); mask++)
            if ((mask & 1) && !(mask & (1 << (n - 1)))) {
                double sum = 0;
                for (int u = 0; u < n; u++)
                    for (int v = 0; v < n; v++)
                        if ((mask & (1 << u)) && !(mask & (1 << v)))
                            sum += cap[u][v];
                cut = MIN(cut, sum);
            }
        NEAR(flow_run(&f, 0, n - 1), cut);
        flow_free(&f);
    }
    Graph g;
    graph_init(&g);
    graph_node(&g, "P", "Plant", SOURCE, 10, 0);
    graph_node(&g, "H", "Hospital", CONSUMER, 8, 1);
    graph_node(&g, "R", "Residential", CONSUMER, 8, 3);
    graph_edge(&g, 0, 1, 10);
    graph_edge(&g, 0, 2, 10);
    int order[] = {1, 2};
    grid_allocate(&g, order, 2);
    NEAR(g.nodes[1].supplied, 8);
    NEAR(g.nodes[2].supplied, 2);
    graph_free(&g);
}
