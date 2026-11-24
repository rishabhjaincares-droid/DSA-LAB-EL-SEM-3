#include "test.h"
#include "binaryheap.h"
void test_binaryheap(void) {
    BinaryHeap h;
    binary_init(&h);
    BinaryItem x;
    CHECK(!binary_pop(&h, &x));
    for (int i = 999; i >= 0; i--)
        binary_insert(&h, i, i);
    for (int i = 0; i < 1000; i++) {
        CHECK(binary_pop(&h, &x));
        CHECK(x.key == i);
    }
    binary_insert(&h, 1, 7);
    binary_insert(&h, 1, 8);
    binary_pop(&h, &x);
    CHECK(x.value == 7);
    binary_pop(&h, &x);
    CHECK(x.value == 8);
    binary_free(&h);
}
