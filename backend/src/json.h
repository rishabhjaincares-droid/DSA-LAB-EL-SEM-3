#ifndef GG_JSON_H
#define GG_JSON_H
#include "common.h"
typedef struct {
    char *data;
    size_t length, capacity;
} Json;
void json_init(Json *j);
void json_free(Json *j);
void json_printf(Json *j, const char *fmt, ...);
void json_string(Json *j, const char *text);
typedef struct {
    char key[64], text[256];
    double number;
    int type;
} JsonField;
typedef struct {
    JsonField fields[16];
    int count;
} JsonObject;
int json_parse(const char *body, JsonObject *o);
const JsonField *json_field(const JsonObject *o, const char *key);
const char *json_text(const JsonObject *o, const char *key);
int json_number(const JsonObject *o, const char *key, double *value);
int json_csv_pair(const char *body, char **nodes, char **edges);
#endif
