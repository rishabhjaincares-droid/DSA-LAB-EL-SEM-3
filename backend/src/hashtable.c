#include "hashtable.h"
static unsigned hash_code(const char *s) {
    unsigned x = 2166136261u;
    while (*s) {
        x ^= (unsigned char)*s++;
        x *= 16777619u;
    }
    return x;
}
void hash_init(HashTable *h, int c) {
    h->capacity = MAX(c, 8);
    h->size = 0;
    h->entries = gg_alloc(sizeof(HashEntry) * h->capacity);
}
void hash_free(HashTable *h) {
    free(h->entries);
    memset(h, 0, sizeof(*h));
}
int hash_get(const HashTable *h, const char *k) {
    unsigned j = hash_code(k) % h->capacity;
    for (int i = 0; i < h->capacity; i++, j = (j + 1) % h->capacity) {
        HashEntry *e = &h->entries[j];
        if (!e->state)
            return -1;
        if (e->state == 1 && !strcmp(e->key, k))
            return e->value;
    }
    return -1;
}
int hash_put(HashTable *h, const char *k, int v) {
    if (strlen(k) >= sizeof(h->entries[0].key))
        return 0;
    if ((h->size + 1) * 2 >= h->capacity) {
        HashTable b;
        hash_init(&b, h->capacity * 2);
        for (int i = 0; i < h->capacity; i++)
            if (h->entries[i].state == 1)
                hash_put(&b, h->entries[i].key, h->entries[i].value);
        hash_free(h);
        *h = b;
    }
    unsigned j = hash_code(k) % h->capacity;
    int slot = -1;
    for (int i = 0; i < h->capacity; i++, j = (j + 1) % h->capacity) {
        HashEntry *e = &h->entries[j];
        if (e->state == 1 && !strcmp(e->key, k)) {
            e->value = v;
            return 1;
        }
        if (e->state == 2 && slot < 0)
            slot = (int)j;
        if (!e->state) {
            if (slot < 0)
                slot = (int)j;
            break;
        }
    }
    if (slot < 0)
        return 0;
    strcpy(h->entries[slot].key, k);
    h->entries[slot].value = v;
    h->entries[slot].state = 1;
    h->size++;
    return 1;
}
int hash_remove(HashTable *h, const char *k) {
    unsigned j = hash_code(k) % h->capacity;
    for (int i = 0; i < h->capacity; i++, j = (j + 1) % h->capacity) {
        HashEntry *e = &h->entries[j];
        if (!e->state)
            return 0;
        if (e->state == 1 && !strcmp(e->key, k)) {
            e->state = 2;
            h->size--;
            return 1;
        }
    }
    return 0;
}
