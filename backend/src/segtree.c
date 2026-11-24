#include "segtree.h"
static void build(SegmentTree *s, const double *v, int k, int l, int r) {
    s->lazy[k] = 1;
    if (l == r) {
        s->sum[k] = s->max[k] = v[l];
        return;
    }
    int m = (l + r) / 2;
    build(s, v, k * 2, l, m);
    build(s, v, k * 2 + 1, m + 1, r);
    s->sum[k] = s->sum[k * 2] + s->sum[k * 2 + 1];
    s->max[k] = MAX(s->max[k * 2], s->max[k * 2 + 1]);
}
void seg_init(SegmentTree *s, const double *v, int n) {
    s->n = n;
    size_t z = sizeof(double) * MAX(4 * n, 4);
    s->sum = gg_alloc(z);
    s->max = gg_alloc(z);
    s->lazy = gg_alloc(z);
    if (n)
        build(s, v, 1, 0, n - 1);
}
void seg_free(SegmentTree *s) {
    free(s->sum);
    free(s->max);
    free(s->lazy);
    memset(s, 0, sizeof(*s));
}
static void apply(SegmentTree *s, int k, double x) {
    s->sum[k] *= x;
    s->max[k] *= x;
    s->lazy[k] *= x;
}
static void push(SegmentTree *s, int k) {
    if (s->lazy[k] != 1) {
        apply(s, k * 2, s->lazy[k]);
        apply(s, k * 2 + 1, s->lazy[k]);
        s->lazy[k] = 1;
    }
}
static void update(SegmentTree *s, int k, int l, int r, int a, int b, double x) {
    if (a <= l && r <= b) {
        apply(s, k, x);
        return;
    }
    push(s, k);
    int m = (l + r) / 2;
    if (a <= m)
        update(s, k * 2, l, m, a, b, x);
    if (b > m)
        update(s, k * 2 + 1, m + 1, r, a, b, x);
    s->sum[k] = s->sum[k * 2] + s->sum[k * 2 + 1];
    s->max[k] = MAX(s->max[k * 2], s->max[k * 2 + 1]);
}
void seg_multiply(SegmentTree *s, int a, int b, double x) {
    if (s->n && a >= 0 && b < s->n && a <= b && isfinite(x) && x >= 0)
        update(s, 1, 0, s->n - 1, a, b, x);
}
static double query(SegmentTree *s, int k, int l, int r, int a, int b, int maximum) {
    if (a <= l && r <= b)
        return maximum ? s->max[k] : s->sum[k];
    push(s, k);
    int m = (l + r) / 2;
    double x = 0, y = 0;
    if (a <= m)
        x = query(s, k * 2, l, m, a, b, maximum);
    if (b > m)
        y = query(s, k * 2 + 1, m + 1, r, a, b, maximum);
    return maximum ? MAX(x, y) : x + y;
}
double seg_sum(SegmentTree *s, int a, int b) {
    return s->n && a >= 0 && a <= b && b < s->n ? query(s, 1, 0, s->n - 1, a, b, 0) : 0;
}
double seg_max(SegmentTree *s, int a, int b) {
    return s->n && a >= 0 && a <= b && b < s->n ? query(s, 1, 0, s->n - 1, a, b, 1) : 0;
}
