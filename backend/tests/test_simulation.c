#include "test.h"
#include "simulation.h"
#include "api.h"
void test_simulation(void) {
    Simulation s;
    sim_init(&s, "data");
    char error[512];
    CHECK(sim_load(&s, "demo", error, sizeof(error)) == 200);
    NEAR(s.totalDemand, 207);
    NEAR(s.totalSupplied, 207);
    int h = hash_get(&s.grid.lookup, "H1"), ind = hash_get(&s.grid.lookup, "I1"),
        r4 = hash_get(&s.grid.lookup, "R4"), s4 = hash_get(&s.grid.lookup, "S4");
    CHECK(sim_fail(&s, 0, s4, error, sizeof(error)) == 200);
    NEAR(s.grid.nodes[h].supplied, 12);
    NEAR(s.grid.nodes[ind].supplied, 0);
    NEAR(s.grid.nodes[r4].supplied, 18);
    CHECK(s.islands == 2);
    CHECK(sim_repair(&s, 0, s4, error, sizeof(error)) == 409);
    sim_step(&s);
    CHECK(!s.grid.nodes[s4].failed);
    NEAR(s.totalSupplied, s.totalDemand);
    double old = s.totalDemand;
    CHECK(sim_spike(&s, 3, 6, 20, error, sizeof(error)) == 200);
    NEAR(s.totalDemand, old + 125 * .2);
    CHECK(sim_spike(&s, 0, 999, 20, error, sizeof(error)) == 400);
    CHECK(sim_load(&s, "invalid", error, sizeof(error)) == 404);
    CHECK(s.grid.n == 20);
    CHECK(sim_demo(&s, error, sizeof(error)) == 200);
    sim_step(&s);
    CHECK(s.grid.nodes[s4].failed);
    sim_step(&s);
    CHECK(s.totalDemand > 207);
    sim_step(&s);
    CHECK(!s.grid.nodes[s4].failed);
    CHECK(!s.demo);
    NEAR(s.totalSupplied, s.totalDemand);
    Json j;
    json_init(&j);
    CHECK(api_handle(&s, "POST", "/api/spike", "{\"fromArea\":1.2,\"toArea\":3,\"percent\":20}",
                     &j) == 400);
    json_free(&j);
    sim_free(&s);
}
