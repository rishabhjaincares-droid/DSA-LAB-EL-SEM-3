#ifndef GG_QUEUE_H
#define GG_QUEUE_H
#include "common.h"
typedef struct {
    int *data, head, size, capacity;
} Queue;
void queue_init(Queue *q);
void queue_free(Queue *q);
void queue_push(Queue *q, int value);
int queue_pop(Queue *q, int *value);
#endif
