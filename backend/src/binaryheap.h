#ifndef GG_BINARYHEAP_H
#define GG_BINARYHEAP_H
#include "common.h"
typedef struct {
    double key;
    uint64_t sequence;
    int value;
} BinaryItem;
typedef struct {
    BinaryItem *data;
    int size, capacity;
    uint64_t sequence;
} BinaryHeap;
void binary_init(BinaryHeap *h);
void binary_free(BinaryHeap *h);
void binary_insert(BinaryHeap *h, double key, int value);
int binary_pop(BinaryHeap *h, BinaryItem *out);
#endif
