#include "test.h"
#include "loader.h"
void test_loader(void) {
    Graph g;
    char error[512];
    CHECK(load_grid(&g, "data/demo", error, sizeof(error)));
    CHECK(g.n == 20);
    CHECK(hash_get(&g.lookup, "S4") >= 0);
    graph_free(&g);
    CHECK(!load_grid(&g, "data/does-not-exist", error, sizeof(error)));
    CHECK(load_grid(&g, "data/ieee14", error, sizeof(error)));
    CHECK(g.n == 30 && g.m == 36);
    graph_free(&g);
}
