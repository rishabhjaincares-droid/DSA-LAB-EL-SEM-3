#include "test.h"
#include "queue.h"
void test_queue(void) {
    Queue q;
    queue_init(&q);
    int v;
    CHECK(!queue_pop(&q, &v));
    for (int i = 0; i < 2000; i++)
        queue_push(&q, i);
    for (int i = 0; i < 1000; i++) {
        CHECK(queue_pop(&q, &v));
        CHECK(v == i);
    }
    for (int i = 2000; i < 5000; i++)
        queue_push(&q, i);
    for (int i = 1000; i < 5000; i++) {
        CHECK(queue_pop(&q, &v));
        CHECK(v == i);
    }
    CHECK(!queue_pop(&q, &v));
    queue_free(&q);
}
