#include "test.h"
#include "segtree.h"
void test_segtree(void) {
    double values[37];
    for (int i = 0; i < 37; i++)
        values[i] = i + 1;
    SegmentTree s;
    seg_init(&s, values, 37);
    srand(61);
    for (int step = 0; step < 1000; step++) {
        int a = rand() % 37, b = rand() % 37;
        if (a > b) {
            int t = a;
            a = b;
            b = t;
        }
        if (step % 3 == 0) {
            double factor = .9 + (rand() % 20) / 100.0;
            seg_multiply(&s, a, b, factor);
            for (int i = a; i <= b; i++)
                values[i] *= factor;
        } else {
            double sum = 0, max = 0;
            for (int i = a; i <= b; i++) {
                sum += values[i];
                max = MAX(max, values[i]);
            }
            NEAR(seg_sum(&s, a, b), sum);
            NEAR(seg_max(&s, a, b), max);
        }
    }
    seg_free(&s);
    seg_init(&s, NULL, 0);
    NEAR(seg_sum(&s, 0, 0), 0);
    seg_free(&s);
}
