#include "skiplist.h"
void skip_init(SkipList *s) {
    s->head = gg_alloc(sizeof(SkipNode));
    s->random = 42;
    s->size = 0;
}
void skip_free(SkipList *s) {
    SkipNode *x = s->head;
    while (x) {
        SkipNode *n = x->next[0];
        free(x);
        x = n;
    }
    memset(s, 0, sizeof(*s));
}
static int before(SkipNode *a, int id, double score) {
    return a->score > score || (a->score == score && a->id < id);
}
static SkipNode *search(SkipList *s, int id, double score, SkipNode **update) {
    SkipNode *x = s->head;
    for (int i = SKIP_LEVELS - 1; i >= 0; i--) {
        while (x->next[i] && before(x->next[i], id, score))
            x = x->next[i];
        if (update)
            update[i] = x;
    }
    return x->next[0];
}
SkipNode *skip_find(SkipList *s, int id, double score) {
    SkipNode *x = search(s, id, score, NULL);
    return x && x->id == id && x->score == score ? x : NULL;
}
void skip_insert(SkipList *s, int id, double score) {
    SkipNode *u[SKIP_LEVELS], *x = search(s, id, score, u);
    if (x && x->id == id && x->score == score)
        return;
    x = gg_alloc(sizeof(*x));
    x->id = id;
    x->score = score;
    x->level = 1;
    while (x->level < SKIP_LEVELS) {
        s->random = s->random * 1664525u + 1013904223u;
        if (s->random & 0x80000000u)
            break;
        x->level++;
    }
    for (int i = 0; i < x->level; i++) {
        x->next[i] = u[i]->next[i];
        u[i]->next[i] = x;
    }
    s->size++;
}
int skip_remove(SkipList *s, int id, double score) {
    SkipNode *u[SKIP_LEVELS], *x = search(s, id, score, u);
    if (!x || x->id != id || x->score != score)
        return 0;
    for (int i = 0; i < x->level; i++)
        u[i]->next[i] = x->next[i];
    free(x);
    s->size--;
    return 1;
}
