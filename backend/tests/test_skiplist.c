#include "test.h"
#include "skiplist.h"
void test_skiplist(void) {
    SkipList s;
    skip_init(&s);
    for (int i = 0; i < 500; i++)
        skip_insert(&s, i, i % 19);
    for (int i = 0; i < 500; i++)
        CHECK(skip_find(&s, i, i % 19));
    double prev = 1e30;
    int count = 0;
    for (SkipNode *x = s.head->next[0]; x; x = x->next[0]) {
        CHECK(x->score <= prev);
        prev = x->score;
        count++;
    }
    CHECK(count == 500);
    for (int i = 0; i < 500; i++) {
        CHECK(skip_remove(&s, i, i % 19));
        CHECK(!skip_find(&s, i, i % 19));
    }
    CHECK(!s.size);
    skip_free(&s);
}
