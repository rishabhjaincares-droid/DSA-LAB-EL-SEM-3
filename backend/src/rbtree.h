#ifndef GG_RBTREE_H
#define GG_RBTREE_H
#include "common.h"
typedef struct RBNode {
    int id, priority, red;
    double demand;
    struct RBNode *left, *right, *parent;
} RBNode;
typedef struct {
    RBNode *root, *nil;
    int size;
} RBTree;
void rb_init(RBTree *t);
void rb_free(RBTree *t);
/* Lexicographic (priority, demand, id); exact duplicate keys reuse the node.
   Deletion frees the node; its handle must not be reused afterward. */
RBNode *rb_insert(RBTree *t, int id, int priority, double demand);
void rb_delete(RBTree *t, RBNode *z);
int rb_order(const RBTree *t, int *out);
int rb_validate(const RBTree *t);
#endif
