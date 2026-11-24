#include "test.h"
#include "rbtree.h"
void test_rbtree(void) {
    RBTree t;
    rb_init(&t);
    RBNode *handles[600];
    int perm[600];
    srand(11);
    for (int i = 0; i < 600; i++) {
        handles[i] = rb_insert(&t, i, 1 + i % 3, (i * 137) % 97);
        perm[i] = i;
        CHECK(rb_validate(&t));
    }
    int out[600];
    CHECK(rb_insert(&t, 0, 1, 0) == handles[0]);
    CHECK(t.size == 600);
    CHECK(rb_order(&t, out) == 600);
    for (int i = 0; i < 599; i++) {
        RBNode *a = handles[out[i]], *b = handles[out[i + 1]];
        CHECK(a->priority < b->priority ||
              (a->priority == b->priority &&
               (a->demand < b->demand || (a->demand == b->demand && a->id < b->id))));
    }
    for (int i = 599; i > 0; i--) {
        int j = rand() % (i + 1), v = perm[i];
        perm[i] = perm[j];
        perm[j] = v;
    }
    for (int i = 0; i < 600; i++) {
        rb_delete(&t, handles[perm[i]]);
        CHECK(rb_validate(&t));
        CHECK(t.size == 599 - i);
    }
    CHECK(rb_order(&t, out) == 0);
    rb_free(&t);
}
