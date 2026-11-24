#ifndef GG_FIBHEAP_H
#define GG_FIBHEAP_H
#include "common.h"
typedef struct FibNode {
    double key;
    uint64_t sequence;
    int value, degree, marked;
    struct FibNode *parent, *child, *left, *right;
} FibNode;
typedef struct {
    FibNode *min;
    size_t size;
    uint64_t sequence;
} FibHeap;
void fib_init(FibHeap *h);
void fib_free(FibHeap *h);
FibNode *fib_insert(FibHeap *h, double key, int value);
/* Extract transfers ownership to the caller, which must free the returned node.
   Insert/decrease/delete handles must belong to this heap and still be live. */
FibNode *fib_pop(FibHeap *h);
int fib_decrease(FibHeap *h, FibNode *x, double key);
void fib_delete(FibHeap *h, FibNode *x);
int fib_validate(const FibHeap *h);
#endif
