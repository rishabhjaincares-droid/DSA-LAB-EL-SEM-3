#ifndef GG_SKIPLIST_H
#define GG_SKIPLIST_H
#include "common.h"
#define SKIP_LEVELS 16
typedef struct SkipNode {
    int id, level;
    double score;
    struct SkipNode *next[SKIP_LEVELS];
} SkipNode;
typedef struct {
    SkipNode *head;
    unsigned random;
    int size;
} SkipList;
void skip_init(SkipList *s);
void skip_free(SkipList *s);
void skip_insert(SkipList *s, int id, double score);
int skip_remove(SkipList *s, int id, double score);
SkipNode *skip_find(SkipList *s, int id, double score);
#endif
