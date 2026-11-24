#ifndef GG_SEGTREE_H
#define GG_SEGTREE_H
#include "common.h"
typedef struct {
    int n;
    double *sum, *max, *lazy;
} SegmentTree;
void seg_init(SegmentTree *s, const double *values, int n);
void seg_free(SegmentTree *s);
/* Inclusive zero-based ranges. Non-negative multipliers compose by product.
   Queries push lazy tags and therefore take a mutable tree. */
void seg_multiply(SegmentTree *s, int left, int right, double factor);
double seg_sum(SegmentTree *s, int left, int right);
double seg_max(SegmentTree *s, int left, int right);
#endif
