#include "loader.h"
#include <ctype.h>
/* RFC4180-style quoted fields, doubled quotes, CRLF. Embedded newlines unsupported. */
static int fields(char *line, char out[][160], int max) {
    int k = 0;
    char *p = line;
    while (k < max) {
        int j = 0, quoted = *p == '"';
        if (quoted)
            p++;
        while (*p) {
            if (quoted && *p == '"') {
                p++;
                if (*p == '"') {
                    if (j >= 159)
                        return -1;
                    out[k][j++] = '"';
                    p++;
                    continue;
                }
                quoted = 0;
                if (*p && *p != ',' && *p != '\r' && *p != '\n')
                    return -1;
                break;
            }
            if (!quoted && (*p == ',' || *p == '\r' || *p == '\n'))
                break;
            if (j >= 159)
                return -1;
            out[k][j++] = *p++;
        }
        if (quoted)
            return -1;
        out[k++][j] = 0;
        if (*p != ',')
            break;
        p++;
    }
    return *p == ',' ? -1 : k;
}
static int number(const char *s, double *x) {
    char *end;
    *x = strtod(s, &end);
    return s != end && !*end && isfinite(*x) && *x >= 0 && *x <= 1e9;
}
int load_grid(Graph *out, const char *dir, char *err, size_t z) {
    Graph g;
    graph_init(&g);
    char path[512], line[2048], f[6][160];
    FILE *fp = NULL;
    int row = 1, ok = 0, sources = 0, consumers = 0;
    snprintf(path, sizeof(path), "%s/nodes.csv", dir);
    fp = fopen(path, "r");
    if (!fp) {
        snprintf(err, z, "Cannot open %s", path);
        goto done;
    }
    if (!fgets(line, sizeof(line), fp) ||
        (line[strcspn(line, "\r\n")] = 0, strcmp(line, "id,name,type,value_MW,priority"))) {
        snprintf(err, z, "Invalid nodes.csv header");
        goto done;
    }
    while (fgets(line, sizeof(line), fp)) {
        row++;
        if (line[0] == '\n' || line[0] == '\r')
            continue;
        double v, p;
        if (fields(line, f, 6) != 5 || !number(f[3], &v) || !number(f[4], &p) || p != floor(p) ||
            p > 3 || !f[0][0] || !f[1][0]) {
            snprintf(err, z, "Invalid node row %d", row);
            goto done;
        }
        int t = !strcmp(f[2], "SOURCE")     ? SOURCE
                : !strcmp(f[2], "JUNCTION") ? JUNCTION
                : !strcmp(f[2], "CONSUMER") ? CONSUMER
                                            : -1;
        if (t < 0 || (t == CONSUMER && (p < 1 || v <= 0)) || hash_get(&g.lookup, f[0]) >= 0 ||
            hash_get(&g.lookup, f[1]) >= 0 || g.n >= 10000) {
            snprintf(err, z, "Invalid type, duplicate node, or node limit at row %d", row);
            goto done;
        }
        int i = graph_node(&g, f[0], f[1], t, v, (int)p);
        if (i < 0) {
            snprintf(err, z, "Invalid node at row %d", row);
            goto done;
        }
        if (t == SOURCE && v > 0)
            sources++;
        if (t == CONSUMER)
            g.nodes[i].area = ++consumers;
    }
    fclose(fp);
    fp = NULL;
    if (!sources || !consumers) {
        snprintf(err, z, "Grid needs positive supply and consumer demand");
        goto done;
    }
    snprintf(path, sizeof(path), "%s/edges.csv", dir);
    fp = fopen(path, "r");
    if (!fp) {
        snprintf(err, z, "Cannot open %s", path);
        goto done;
    }
    if (!fgets(line, sizeof(line), fp) ||
        (line[strcspn(line, "\r\n")] = 0, strcmp(line, "from,to,capacity_MW"))) {
        snprintf(err, z, "Invalid edges.csv header");
        goto done;
    }
    row = 1;
    while (fgets(line, sizeof(line), fp)) {
        row++;
        if (line[0] == '\n' || line[0] == '\r')
            continue;
        double c;
        if (fields(line, f, 6) != 3 || !number(f[2], &c) || c <= 0 || g.m >= 100000 ||
            graph_edge(&g, hash_get(&g.lookup, f[0]), hash_get(&g.lookup, f[1]), c) < 0) {
            snprintf(err, z, "Invalid edge row %d", row);
            goto done;
        }
    }
    *out = g;
    ok = 1;
done:
    if (fp)
        fclose(fp);
    if (!ok)
        graph_free(&g);
    return ok;
}
