#include "test.h"
#include "hashtable.h"
void test_hashtable(void) {
    HashTable h;
    hash_init(&h, 8);
    char key[64];
    for (int i = 0; i < 3000; i++) {
        snprintf(key, 64, "key-%d", i);
        CHECK(hash_put(&h, key, i));
    }
    for (int i = 0; i < 3000; i++) {
        snprintf(key, 64, "key-%d", i);
        CHECK(hash_get(&h, key) == i);
    }
    CHECK(hash_get(&h, "missing") == -1);
    CHECK(hash_remove(&h, "key-0"));
    CHECK(hash_get(&h, "key-0") == -1);
    CHECK(hash_put(&h, "key-0", 42));
    CHECK(hash_get(&h, "key-0") == 42);
    CHECK(!hash_remove(&h, "missing"));
    hash_free(&h);
}
