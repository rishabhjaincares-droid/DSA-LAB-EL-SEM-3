#include "benchmark.h"
#include "fibheap.h"
#include "binaryheap.h"
#include "simulation.h"
#include "maxflow.h"
static unsigned next_random(unsigned *s) {
    *s = *s * 1664525u + 1013904223u;
    return *s;
}
static int compare_double(const void *a, const void *b) {
    double x = *(const double *)a, y = *(const double *)b;
    return (x > y) - (x < y);
}
void benchmark_json(Json *j) {
    const int counts[] = {1000, 10000, 50000};
    const int reps = 7;
    volatile double checksum = 0;
    json_printf(j, "{\"seed\":42,\"repetitions\":%d,\"environment\":", reps);
#ifdef _WIN32
    json_string(j, "Windows; C11 GCC " __VERSION__ "; monotonic wall-clock milliseconds; -O2");
#else
    json_string(j, "POSIX; C11 GCC " __VERSION__ "; monotonic wall-clock milliseconds; -O2");
#endif
    json_printf(j, ",\"heaps\":[");
    for (int k = 0; k < 3; k++) {
        int n = counts[k];
        double ft[7], bt[7];
        for (int r = 0; r < reps; r++) {
            unsigned seed = 42;
            FibHeap f;
            BinaryHeap b;
            fib_init(&f);
            binary_init(&b);
            double start = monotonic_ms();
            for (int i = 0; i < n; i++)
                fib_insert(&f, next_random(&seed) % 1000000, i);
            FibNode *x;
            while ((x = fib_pop(&f))) {
                checksum += x->key;
                free(x);
            }
            ft[r] = monotonic_ms() - start;
            fib_free(&f);
            seed = 42;
            start = monotonic_ms();
            for (int i = 0; i < n; i++)
                binary_insert(&b, next_random(&seed) % 1000000, i);
            BinaryItem y;
            while (binary_pop(&b, &y))
                checksum += y.key;
            bt[r] = monotonic_ms() - start;
            binary_free(&b);
        }
        qsort(ft, 7, sizeof(double), compare_double);
        qsort(bt, 7, sizeof(double), compare_double);
        json_printf(j, "%s{\"operations\":%d,\"fibMs\":%.6f,\"binaryMs\":%.6f}", k ? "," : "",
                    n * 2, ft[3], bt[3]);
    }
    json_printf(j, "],\"recompute\":[");
    int sizes[] = {100, 1000, 5000};
    for (int k = 0; k < 3; k++) {
        Simulation s;
        sim_init(&s, "data");
        graph_free(&s.grid);
        graph_random(&s.grid, sizes[k], 42);
        for (int i = 0; i < s.grid.n; i++)
            if (s.grid.nodes[i].type == CONSUMER)
                s.grid.nodes[i].area = ++s.areaCount;
        double *d = gg_alloc(sizeof(double) * s.areaCount);
        for (int i = 0; i < s.grid.n; i++)
            if (s.grid.nodes[i].type == CONSUMER)
                d[s.grid.nodes[i].area - 1] = s.grid.nodes[i].base;
        seg_init(&s.demand, d, s.areaCount);
        free(d);
        sim_recompute(&s);
        double times[7];
        for (int r = 0; r < reps; r++) {
            s.grid.nodes[s.grid.n / 2].failed = r % 2;
            sim_recompute(&s);
            times[r] = s.recomputeMs;
        }
        qsort(times, 7, sizeof(double), compare_double);
        json_printf(j, "%s{\"nodes\":%d,\"edges\":%d,\"medianMs\":%.6f,\"maxMs\":%.6f}",
                    k ? "," : "", s.grid.n, s.grid.m, times[3], times[6]);
        sim_free(&s);
    }
    json_printf(
        j,
        "],\"notes\":[\"Heap workload: seeded inserts followed by complete drain; allocation costs "
        "included. No decrease-key in this workload.\",\"Seven trials; medians shown. Recompute "
        "includes DSU/reachability, demand reads, RB rebuild, residual max-flow, skip-list ranking "
        "and "
        "history.\",\"Sparse synthetic graphs, seed 42. Timings depend on host and load; under 200 "
        "ms is a target, not a guarantee.\",\"Fibonacci heap is educational here; a binary heap "
        "often wins for this insert/pop workload.\"],\"checksum\":%.0f}",
        checksum);
}
