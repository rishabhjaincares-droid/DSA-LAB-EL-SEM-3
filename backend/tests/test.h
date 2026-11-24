#ifndef GG_TEST_H
#define GG_TEST_H
#include "common.h"
#define CHECK(x)                                                                                   \
    do {                                                                                           \
        if (!(x)) {                                                                                \
            fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #x);                           \
            exit(1);                                                                               \
        }                                                                                          \
    } while (0)
#define NEAR(a, b) CHECK(fabs((a) - (b)) < 1e-5)
void test_graph(void);
void test_hashtable(void);
void test_queue(void);
void test_dsu(void);
void test_maxflow(void);
void test_tarjan(void);
void test_fibheap(void);
void test_binaryheap(void);
void test_segtree(void);
void test_rbtree(void);
void test_skiplist(void);
void test_loader(void);
void test_simulation(void);
void test_json(void);
#endif
