#include "test.h"
int main(void) {
#define RUN(x)                                                                                     \
    do {                                                                                           \
        x();                                                                                       \
        puts(#x " passed");                                                                        \
    } while (0)
    RUN(test_graph);
    RUN(test_hashtable);
    RUN(test_queue);
    RUN(test_dsu);
    RUN(test_maxflow);
    RUN(test_tarjan);
    RUN(test_fibheap);
    RUN(test_binaryheap);
    RUN(test_segtree);
    RUN(test_rbtree);
    RUN(test_skiplist);
    RUN(test_loader);
    RUN(test_simulation);
    RUN(test_json);
    puts("All tests passed; 100 random min-cut and 100 random bridge/articulation differential "
         "checks.");
    return 0;
}
