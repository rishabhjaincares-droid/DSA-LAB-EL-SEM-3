#include "queue.h"
void queue_init(Queue *q) {
    memset(q, 0, sizeof(*q));
}
void queue_free(Queue *q) {
    free(q->data);
    memset(q, 0, sizeof(*q));
}
void queue_push(Queue *q, int v) {
    if (q->size == q->capacity) {
        int c = MAX(16, q->capacity * 2);
        int *b = gg_alloc(sizeof(int) * c);
        for (int i = 0; i < q->size; i++)
            b[i] = q->data[(q->head + i) % q->capacity];
        free(q->data);
        q->data = b;
        q->head = 0;
        q->capacity = c;
    }
    q->data[(q->head + q->size++) % q->capacity] = v;
}
int queue_pop(Queue *q, int *v) {
    if (!q->size)
        return 0;
    *v = q->data[q->head];
    q->head = (q->head + 1) % q->capacity;
    q->size--;
    return 1;
}
