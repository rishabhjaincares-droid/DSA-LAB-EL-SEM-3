#include "rbtree.h"
void rb_init(RBTree *t) {
    t->nil = gg_alloc(sizeof(RBNode));
    t->nil->left = t->nil->right = t->nil->parent = t->nil;
    t->root = t->nil;
    t->size = 0;
}
static void release(RBTree *t, RBNode *n) {
    if (n == t->nil)
        return;
    release(t, n->left);
    release(t, n->right);
    free(n);
}
void rb_free(RBTree *t) {
    release(t, t->root);
    free(t->nil);
    memset(t, 0, sizeof(*t));
}
static int less(RBNode *a, RBNode *b) {
    return a->priority != b->priority ? a->priority < b->priority
           : a->demand != b->demand   ? a->demand < b->demand
                                      : a->id < b->id;
}
static void left(RBTree *t, RBNode *x) {
    RBNode *y = x->right;
    x->right = y->left;
    if (y->left != t->nil)
        y->left->parent = x;
    y->parent = x->parent;
    if (x->parent == t->nil)
        t->root = y;
    else if (x == x->parent->left)
        x->parent->left = y;
    else
        x->parent->right = y;
    y->left = x;
    x->parent = y;
}
static void right(RBTree *t, RBNode *x) {
    RBNode *y = x->left;
    x->left = y->right;
    if (y->right != t->nil)
        y->right->parent = x;
    y->parent = x->parent;
    if (x->parent == t->nil)
        t->root = y;
    else if (x == x->parent->right)
        x->parent->right = y;
    else
        x->parent->left = y;
    y->right = x;
    x->parent = y;
}
RBNode *rb_insert(RBTree *t, int id, int p, double d) {
    RBNode *z = gg_alloc(sizeof(*z));
    z->id = id;
    z->priority = p;
    z->demand = d;
    z->red = 1;
    z->left = z->right = t->nil;
    RBNode *y = t->nil, *x = t->root;
    while (x != t->nil) {
        if (x->id == id && x->priority == p && x->demand == d) {
            free(z);
            return x;
        }
        y = x;
        x = less(z, x) ? x->left : x->right;
    }
    z->parent = y;
    if (y == t->nil)
        t->root = z;
    else if (less(z, y))
        y->left = z;
    else
        y->right = z;
    RBNode *result = z;
    while (z->parent->red) {
        if (z->parent == z->parent->parent->left) {
            RBNode *u = z->parent->parent->right;
            if (u->red) {
                z->parent->red = 0;
                u->red = 0;
                z->parent->parent->red = 1;
                z = z->parent->parent;
            } else {
                if (z == z->parent->right) {
                    z = z->parent;
                    left(t, z);
                }
                z->parent->red = 0;
                z->parent->parent->red = 1;
                right(t, z->parent->parent);
            }
        } else {
            RBNode *u = z->parent->parent->left;
            if (u->red) {
                z->parent->red = 0;
                u->red = 0;
                z->parent->parent->red = 1;
                z = z->parent->parent;
            } else {
                if (z == z->parent->left) {
                    z = z->parent;
                    right(t, z);
                }
                z->parent->red = 0;
                z->parent->parent->red = 1;
                left(t, z->parent->parent);
            }
        }
    }
    t->root->red = 0;
    t->size++;
    return result;
}
static void transplant(RBTree *t, RBNode *u, RBNode *v) {
    if (u->parent == t->nil)
        t->root = v;
    else if (u == u->parent->left)
        u->parent->left = v;
    else
        u->parent->right = v;
    v->parent = u->parent;
}
static void fix_delete(RBTree *t, RBNode *x) {
    while (x != t->root && !x->red) {
        if (x == x->parent->left) {
            RBNode *w = x->parent->right;
            if (w->red) {
                w->red = 0;
                x->parent->red = 1;
                left(t, x->parent);
                w = x->parent->right;
            }
            if (!w->left->red && !w->right->red) {
                if (w != t->nil)
                    w->red = 1;
                x = x->parent;
            } else {
                if (!w->right->red) {
                    w->left->red = 0;
                    w->red = 1;
                    right(t, w);
                    w = x->parent->right;
                }
                w->red = x->parent->red;
                x->parent->red = 0;
                w->right->red = 0;
                left(t, x->parent);
                x = t->root;
            }
        } else {
            RBNode *w = x->parent->left;
            if (w->red) {
                w->red = 0;
                x->parent->red = 1;
                right(t, x->parent);
                w = x->parent->left;
            }
            if (!w->right->red && !w->left->red) {
                if (w != t->nil)
                    w->red = 1;
                x = x->parent;
            } else {
                if (!w->left->red) {
                    w->right->red = 0;
                    w->red = 1;
                    left(t, w);
                    w = x->parent->left;
                }
                w->red = x->parent->red;
                x->parent->red = 0;
                w->left->red = 0;
                right(t, x->parent);
                x = t->root;
            }
        }
    }
    x->red = 0;
}
void rb_delete(RBTree *t, RBNode *z) {
    if (!z || z == t->nil)
        return;
    RBNode *y = z, *x;
    int red = y->red;
    if (z->left == t->nil) {
        x = z->right;
        transplant(t, z, z->right);
    } else if (z->right == t->nil) {
        x = z->left;
        transplant(t, z, z->left);
    } else {
        y = z->right;
        while (y->left != t->nil)
            y = y->left;
        red = y->red;
        x = y->right;
        if (y->parent == z)
            x->parent = y;
        else {
            transplant(t, y, y->right);
            y->right = z->right;
            y->right->parent = y;
        }
        transplant(t, z, y);
        y->left = z->left;
        y->left->parent = y;
        y->red = z->red;
    }
    free(z);
    t->size--;
    if (!red)
        fix_delete(t, x);
}
static void walk(const RBTree *t, RBNode *n, int *out, int *k) {
    if (n == t->nil)
        return;
    walk(t, n->left, out, k);
    out[(*k)++] = n->id;
    walk(t, n->right, out, k);
}
int rb_order(const RBTree *t, int *out) {
    int k = 0;
    walk(t, t->root, out, &k);
    return k;
}
static int valid(const RBTree *t, RBNode *n, RBNode *lo, RBNode *hi) {
    if (n == t->nil)
        return 1;
    if ((lo && !less(lo, n)) || (hi && !less(n, hi)) || (n->red && (n->left->red || n->right->red)))
        return -1;
    if ((n->left != t->nil && n->left->parent != n) ||
        (n->right != t->nil && n->right->parent != n))
        return -1;
    int a = valid(t, n->left, lo, n), b = valid(t, n->right, n, hi);
    return a < 0 || b < 0 || a != b ? -1 : a + !n->red;
}
int rb_validate(const RBTree *t) {
    return !t->nil->red && !t->root->red && (t->root == t->nil || t->root->parent == t->nil) &&
           valid(t, t->root, NULL, NULL) > 0;
}
