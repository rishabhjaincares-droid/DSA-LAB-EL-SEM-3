#ifndef GG_COMMON_H
#define GG_COMMON_H
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <time.h>
#include <stdarg.h>
#include <assert.h>
#define EPS 1e-7
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
static inline void *gg_alloc(size_t n) {
    void *p = calloc(1, n ? n : 1);
    if (!p) {
        fputs("Out of memory\n", stderr);
        exit(1);
    }
    return p;
}
static inline void *gg_resize(void *p, size_t n) {
    void *q = realloc(p, n ? n : 1);
    if (!q) {
        fputs("Out of memory\n", stderr);
        exit(1);
    }
    return q;
}
double monotonic_ms(void);
#endif
