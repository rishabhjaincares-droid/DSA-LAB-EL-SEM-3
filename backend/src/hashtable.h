#ifndef GG_HASH_H
#define GG_HASH_H
#include "common.h"
typedef struct {
    char key[128];
    int value, state;
} HashEntry;
typedef struct {
    HashEntry *entries;
    int capacity, size;
} HashTable;
void hash_init(HashTable *h, int capacity);
void hash_free(HashTable *h);
int hash_put(HashTable *h, const char *key, int value);
int hash_get(const HashTable *h, const char *key);
int hash_remove(HashTable *h, const char *key);
#endif
