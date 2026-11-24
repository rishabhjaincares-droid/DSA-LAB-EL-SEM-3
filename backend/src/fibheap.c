#include "fibheap.h"
#include <float.h>
void fib_init(FibHeap *h) {
    memset(h, 0, sizeof(*h));
}
static int less(const FibNode *a, const FibNode *b) {
    return a->key < b->key || (a->key == b->key && a->sequence < b->sequence);
}
static void unlink_node(FibNode *x) {
    x->left->right = x->right;
    x->right->left = x->left;
    x->left = x->right = x;
}
static void root(FibHeap *h, FibNode *x) {
    x->parent = NULL;
    x->marked = 0;
    if (!h->min) {
        x->left = x->right = x;
        h->min = x;
    } else {
        x->right = h->min->right;
        x->left = h->min;
        h->min->right->left = x;
        h->min->right = x;
        if (less(x, h->min))
            h->min = x;
    }
}
FibNode *fib_insert(FibHeap *h, double key, int value) {
    FibNode *x = gg_alloc(sizeof(*x));
    x->key = key;
    x->value = value;
    x->sequence = h->sequence++;
    root(h, x);
    h->size++;
    return x;
}
static void link_child(FibNode *x,
                       FibNode *y) { /* y becomes a child of x; both were detached roots */
    y->parent = x;
    y->marked = 0;
    if (!x->child) {
        x->child = y;
        y->left = y->right = y;
    } else {
        y->left = x->child;
        y->right = x->child->right;
        y->right->left = y;
        x->child->right = y;
    }
    x->degree++;
}
static void consolidate(FibHeap *h) {
    size_t count = 0;
    FibNode *x = h->min;
    do {
        count++;
        x = x->right;
    } while (x != h->min);
    FibNode **roots = gg_alloc(sizeof(*roots) * count);
    x = h->min;
    for (size_t i = 0; i < count; i++) {
        roots[i] = x;
        x = x->right;
    } /* A Fibonacci tree of degree d has >= F(d+2) nodes; 128 covers size_t. */
    FibNode *degree[128] = {0};
    h->min = NULL;
    for (size_t i = 0; i < count; i++) {
        x = roots[i];
        x->left = x->right = x;
        int d = x->degree;
        while (degree[d]) {
            FibNode *y = degree[d];
            if (less(y, x)) {
                FibNode *tmp = x;
                x = y;
                y = tmp;
            }
            degree[d] = NULL;
            link_child(x, y);
            d++;
            assert(d < 128);
        }
        degree[d] = x;
    }
    for (int d = 0; d < 128; d++)
        if (degree[d])
            root(h, degree[d]);
    free(roots);
}
FibNode *fib_pop(FibHeap *h) {
    FibNode *z = h->min;
    if (!z)
        return NULL; /* Promote children before removing z. */
    while (z->child) {
        FibNode *c = z->child;
        if (c->right == c)
            z->child = NULL;
        else
            z->child = c->right;
        unlink_node(c);
        root(h, c);
    }
    FibNode *next = z->right;
    int alone = next == z;
    unlink_node(z);
    h->size--;
    h->min = alone ? NULL : next;
    if (h->min)
        consolidate(h);
    z->child = z->parent = NULL;
    z->degree = z->marked = 0;
    return z;
}
static void cut(FibHeap *h, FibNode *x, FibNode *y) {
    if (x->right == x)
        y->child = NULL;
    else if (y->child == x)
        y->child = x->right;
    unlink_node(x);
    y->degree--;
    root(h, x);
}
static void cascading(FibHeap *h, FibNode *y) {
    FibNode *z = y->parent;
    if (z) {
        if (!y->marked)
            y->marked = 1;
        else {
            cut(h, y, z);
            cascading(h, z);
        }
    }
}
int fib_decrease(FibHeap *h, FibNode *x, double key) {
    if (!isfinite(key) || key > x->key)
        return 0;
    x->key = key;
    FibNode *y = x->parent;
    if (y && less(x, y)) {
        cut(h, x, y);
        cascading(h, y);
    }
    if (less(x, h->min))
        h->min = x;
    return 1;
}
void fib_delete(FibHeap *h, FibNode *x) {
    if (!x)
        return; /* Force the target minimum, even in a tie. */
    x->key = -DBL_MAX;
    if (x->parent) {
        FibNode *p = x->parent;
        cut(h, x, p);
        cascading(h, p);
    }
    h->min = x;
    free(fib_pop(h));
}
void fib_free(FibHeap *h) {
    FibNode *x;
    while ((x = fib_pop(h)))
        free(x);
    memset(h, 0, sizeof(*h));
}
static int validate_ring(const FibNode *n, const FibNode *parent, size_t *seen, size_t limit) {
    if (!n)
        return 1;
    const FibNode *x = n;
    do {
        if (++*seen > limit || x->right->left != x || x->left->right != x || x->parent != parent ||
            (parent && less(x, parent)))
            return 0;
        int children = 0;
        if (x->child) {
            const FibNode *c = x->child;
            do {
                children++;
                if (children > 128000)
                    return 0;
                c = c->right;
            } while (c != x->child);
        }
        if (children != x->degree || !validate_ring(x->child, x, seen, limit))
            return 0;
        x = x->right;
    } while (x != n);
    return 1;
}
int fib_validate(const FibHeap *h) {
    size_t seen = 0;
    if (!h->min)
        return h->size == 0;
    const FibNode *x = h->min;
    do {
        if (less(x, h->min))
            return 0;
        x = x->right;
    } while (x != h->min);
    return validate_ring(h->min, NULL, &seen, h->size) && seen == h->size;
}
