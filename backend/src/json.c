#include "json.h"
#include <ctype.h>
void json_init(Json *j) {
    memset(j, 0, sizeof(*j));
    j->capacity = 1024;
    j->data = gg_alloc(j->capacity);
}
void json_free(Json *j) {
    free(j->data);
    memset(j, 0, sizeof(*j));
}
void json_printf(Json *j, const char *fmt, ...) {
    va_list a, b;
    va_start(a, fmt);
    va_copy(b, a);
    int n = vsnprintf(NULL, 0, fmt, a);
    va_end(a);
    if (n < 0) {
        va_end(b);
        return;
    }
    size_t size = j->length + (size_t)n + 1;
    if (size > j->capacity) {
        j->capacity = MAX(size, j->capacity * 2);
        j->data = gg_resize(j->data, j->capacity);
    }
    vsnprintf(j->data + j->length, j->capacity - j->length, fmt, b);
    va_end(b);
    j->length += n;
}
void json_string(Json *j, const char *s) {
    json_printf(j, "\"");
    while (*s) {
        unsigned char c = (unsigned char)*s++;
        if (c == '"' || c == '\\')
            json_printf(j, "\\%c", c);
        else if (c < 32)
            json_printf(j, "\\u%04x", c);
        else
            json_printf(j, "%c", c);
    }
    json_printf(j, "\"");
}
static void ws(const char **p) {
    while (isspace((unsigned char)**p))
        (*p)++;
}
static int hex4(const char **p, unsigned *value) {
    *value = 0;
    for (int i = 0; i < 4; i++) {
        unsigned char c = (unsigned char)**p;
        unsigned digit;
        if (c >= '0' && c <= '9')
            digit = c - '0';
        else if (c >= 'a' && c <= 'f')
            digit = c - 'a' + 10;
        else if (c >= 'A' && c <= 'F')
            digit = c - 'A' + 10;
        else
            return 0;
        (*p)++;
        *value = *value * 16 + digit;
    }
    return 1;
}
static int string(const char **p, char *out, size_t size) {
    if (*(*p)++ != '"')
        return 0;
    size_t n = 0;
    while (**p && **p != '"') {
        unsigned char c = (unsigned char)*(*p)++;
        if (c == '\\') {
            c = (unsigned char)*(*p)++;
            if (c == 'n')
                c = '\n';
            else if (c == 'r')
                c = '\r';
            else if (c == 't')
                c = '\t';
            else if (c == 'b')
                c = '\b';
            else if (c == 'f')
                c = '\f';
            else if (c == 'u') {
                unsigned cp, low;
                if (!hex4(p, &cp) || cp == 0)
                    return 0;
                if (cp >= 0xd800 && cp <= 0xdbff) {
                    if (**p != '\\' || *(*p + 1) != 'u')
                        return 0;
                    *p += 2;
                    if (!hex4(p, &low) || low < 0xdc00 || low > 0xdfff)
                        return 0;
                    cp = 0x10000 + ((cp - 0xd800) << 10) + low - 0xdc00;
                } else if (cp >= 0xdc00 && cp <= 0xdfff)
                    return 0;
                unsigned char bytes[4];
                int count;
                if (cp < 0x80) {
                    bytes[0] = (unsigned char)cp;
                    count = 1;
                } else if (cp < 0x800) {
                    bytes[0] = 0xc0 | (cp >> 6);
                    bytes[1] = 0x80 | (cp & 63);
                    count = 2;
                } else if (cp < 0x10000) {
                    bytes[0] = 0xe0 | (cp >> 12);
                    bytes[1] = 0x80 | ((cp >> 6) & 63);
                    bytes[2] = 0x80 | (cp & 63);
                    count = 3;
                } else {
                    bytes[0] = 0xf0 | (cp >> 18);
                    bytes[1] = 0x80 | ((cp >> 12) & 63);
                    bytes[2] = 0x80 | ((cp >> 6) & 63);
                    bytes[3] = 0x80 | (cp & 63);
                    count = 4;
                }
                if (n + (size_t)count >= size)
                    return 0;
                for (int i = 0; i < count; i++)
                    out[n++] = (char)bytes[i];
                continue;
            } else if (c != '"' && c != '\\' && c != '/')
                return 0;
        } else if (c < 32)
            return 0;
        if (n + 1 >= size)
            return 0;
        out[n++] = (char)c;
    }
    if (**p != '"')
        return 0;
    (*p)++;
    out[n] = 0;
    return 1;
}
int json_parse(const char *p, JsonObject *o) {
    memset(o, 0, sizeof(*o));
    ws(&p);
    if (*p++ != '{')
        return 0;
    ws(&p);
    if (*p == '}') {
        p++;
        ws(&p);
        return !*p;
    }
    while (*p) {
        if (o->count >= 16)
            return 0;
        JsonField *f = &o->fields[o->count];
        if (!string(&p, f->key, sizeof(f->key)))
            return 0;
        for (int i = 0; i < o->count; i++)
            if (!strcmp(o->fields[i].key, f->key))
                return 0;
        ws(&p);
        if (*p++ != ':')
            return 0;
        ws(&p);
        if (*p == '"') {
            f->type = 1;
            if (!string(&p, f->text, sizeof(f->text)))
                return 0;
        } else if (!strncmp(p, "true", 4)) {
            f->type = 3;
            f->number = 1;
            p += 4;
        } else if (!strncmp(p, "false", 5)) {
            f->type = 3;
            f->number = 0;
            p += 5;
        } else { /* Strict JSON number grammar; strtod alone accepts NaN, hex, +1 and 01. */
            const char *start = p;
            if (*p == '-')
                p++;
            if (*p == '0')
                p++;
            else {
                if (*p < '1' || *p > '9')
                    return 0;
                while (isdigit((unsigned char)*p))
                    p++;
            }
            if (*p == '.') {
                p++;
                if (!isdigit((unsigned char)*p))
                    return 0;
                while (isdigit((unsigned char)*p))
                    p++;
            }
            if (*p == 'e' || *p == 'E') {
                p++;
                if (*p == '+' || *p == '-')
                    p++;
                if (!isdigit((unsigned char)*p))
                    return 0;
                while (isdigit((unsigned char)*p))
                    p++;
            }
            char *end;
            f->number = strtod(start, &end);
            if (end != p || !isfinite(f->number))
                return 0;
            f->type = 2;
        }
        o->count++;
        ws(&p);
        if (*p == '}') {
            p++;
            ws(&p);
            return !*p;
        }
        if (*p++ != ',')
            return 0;
        ws(&p);
    }
    return 0;
}
const JsonField *json_field(const JsonObject *o, const char *key) {
    for (int i = 0; i < o->count; i++)
        if (!strcmp(o->fields[i].key, key))
            return &o->fields[i];
    return NULL;
}
const char *json_text(const JsonObject *o, const char *key) {
    const JsonField *f = json_field(o, key);
    return f && f->type == 1 ? f->text : NULL;
}
int json_number(const JsonObject *o, const char *key, double *v) {
    const JsonField *f = json_field(o, key);
    if (!f || f->type != 2)
        return 0;
    *v = f->number;
    return 1;
}
int json_csv_pair(const char *p, char **nodes, char **edges) {
    *nodes = *edges = NULL;
    size_t size = strlen(p) + 1;
    ws(&p);
    if (*p++ != '{')
        return 0;
    for (int i = 0; i < 2; i++) {
        ws(&p);
        char key[64];
        if (!string(&p, key, sizeof(key)))
            goto invalid;
        ws(&p);
        if (*p++ != ':')
            goto invalid;
        ws(&p);
        char **slot = !strcmp(key, "nodesCsv") ? nodes : !strcmp(key, "edgesCsv") ? edges : NULL;
        if (!slot || *slot)
            goto invalid;
        *slot = gg_alloc(size);
        if (!string(&p, *slot, size))
            goto invalid;
        ws(&p);
        if (*p++ != (i == 0 ? ',' : '}'))
            goto invalid;
    }
    ws(&p);
    if (*p || !*nodes || !*edges)
        goto invalid;
    return 1;
invalid:
    free(*nodes);
    free(*edges);
    *nodes = *edges = NULL;
    return 0;
}
