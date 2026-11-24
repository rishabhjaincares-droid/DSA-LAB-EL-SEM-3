#include "test.h"
#include "fibheap.h"
void test_fibheap(void) {
    FibHeap h;
    fib_init(&h);
    CHECK(!fib_pop(&h));
    FibNode *handles[1000];
    for (int i = 0; i < 1000; i++)
        handles[i] = fib_insert(&h, 1000 + i, i);
    CHECK(fib_validate(&h));
    FibNode *x = fib_pop(&h);
    CHECK(x->value == 0);
    free(x);
    CHECK(fib_validate(&h));
    for (int i = 1; i < 1000; i += 3) {
        CHECK(fib_decrease(&h, handles[i], (double)i));
        CHECK(fib_validate(&h));
    }
    for (int i = 2; i < 1000; i += 7) {
        fib_delete(&h, handles[i]);
        handles[i] = NULL;
        CHECK(fib_validate(&h));
    }
    double last = -1;
    int count = 0;
    while ((x = fib_pop(&h))) {
        CHECK(x->key >= last);
        last = x->key;
        free(x);
        count++;
        CHECK(fib_validate(&h));
    }
    CHECK(count == 856);
    for (int i = 0; i < 100; i++)
        fib_insert(&h, 1, i);
    for (int i = 0; i < 100; i++) {
        x = fib_pop(&h);
        CHECK(x->value == i);
        free(x);
    }
    fib_free(&h);
}
