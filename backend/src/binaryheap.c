#include "binaryheap.h"
static int less(BinaryItem a, BinaryItem b) {
    return a.key < b.key || (a.key == b.key && a.sequence < b.sequence);
}
void binary_init(BinaryHeap *h) {
    memset(h, 0, sizeof(*h));
}
void binary_free(BinaryHeap *h) {
    free(h->data);
    memset(h, 0, sizeof(*h));
}
void binary_insert(BinaryHeap *h, double key, int v) {
    if (h->size == h->capacity) {
        h->capacity = MAX(16, h->capacity * 2);
        h->data = gg_resize(h->data, sizeof(BinaryItem) * h->capacity);
    }
    BinaryItem x = {key, h->sequence++, v};
    int i = h->size++;
    while (i && less(x, h->data[(i - 1) / 2])) {
        h->data[i] = h->data[(i - 1) / 2];
        i = (i - 1) / 2;
    }
    h->data[i] = x;
}
int binary_pop(BinaryHeap *h, BinaryItem *out) {
    if (!h->size)
        return 0;
    *out = h->data[0];
    BinaryItem x = h->data[--h->size];
    if (!h->size)
        return 1;
    int i = 0;
    while (i * 2 + 1 < h->size) {
        int c = i * 2 + 1;
        if (c + 1 < h->size && less(h->data[c + 1], h->data[c]))
            c++;
        if (!less(h->data[c], x))
            break;
        h->data[i] = h->data[c];
        i = c;
    }
    h->data[i] = x;
    return 1;
}
