#include "server.h"
#include "api.h"
#include <ctype.h>
#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
typedef SOCKET Socket;
#define CLOSE closesocket
#else
#include <sys/socket.h>
#include <sys/select.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <signal.h>
#ifndef INADDR_LOOPBACK
#define INADDR_LOOPBACK 0x7f000001u
#endif
#include <unistd.h>
typedef int Socket;
#define INVALID_SOCKET (-1)
#define SOCKET_ERROR (-1)
#define CLOSE close
#endif
static int send_all(Socket c, const char *p, size_t size) {
    while (size) {
        int n = send(c, p, (int)MIN(size, 65536), 0);
        if (n <= 0)
            return 0;
        p += n;
        size -= n;
    }
    return 1;
}
static void respond(Socket c, int code, const char *type, const char *data, size_t size,
                    int attachment) {
    char h[1024];
    const char *reason = code == 200   ? "OK"
                         : code == 400 ? "Bad Request"
                         : code == 404 ? "Not Found"
                         : code == 409 ? "Conflict"
                         : code == 413 ? "Payload Too Large"
                         : code == 405 ? "Method Not Allowed"
                                       : "Internal Server Error";
    int n = snprintf(
        h, sizeof(h),
        "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %lu\r\nConnection: "
        "close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n%s\r\n",
        code, reason, type, (unsigned long)size,
        attachment ? "Content-Disposition: attachment; filename=gridguard-report.json\r\n" : "");
    if (send_all(c, h, n))
        send_all(c, data, size);
}
static int equal_header(const char *a, const char *b, size_t n) {
    for (size_t i = 0; i < n; i++)
        if (tolower((unsigned char)a[i]) != tolower((unsigned char)b[i]))
            return 0;
    return 1;
}
static void request_impl(Socket c, char *buffer, size_t bufferSize, Simulation *s,
                         const char *frontend) {
    size_t used = 0, header = 0, content = 0;
    int parsed = 0;
#ifdef _WIN32
    DWORD timeout = 2000;
    setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, (const char *)&timeout, sizeof(timeout));
#else
    struct timeval timeout = {2, 0};
    setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
#endif
    while (used < bufferSize - 1) {
        int n = recv(c, buffer + used, (int)(bufferSize - 1 - used), 0);
        if (n <= 0)
            return;
        used += n;
        buffer[used] = 0;
        if (!parsed) {
            char *end = strstr(buffer, "\r\n\r\n");
            if (end) {
                header = (size_t)(end - buffer) + 4;
                parsed = 1;
                char *p = strstr(buffer, "\r\n");
                int lengthSeen = 0;
                while (p && p < end) {
                    p += 2;
                    char *next = strstr(p, "\r\n");
                    if (!next)
                        break;
                    size_t len = (size_t)(next - p);
                    if (len >= 15 && equal_header(p, "Content-Length:", 15)) {
                        if (lengthSeen++) {
                            const char *err = "{\"error\":\"Duplicate Content-Length\"}";
                            respond(c, 400, "application/json", err, strlen(err), 0);
                            return;
                        }
                        char *value = p + 15;
                        while (value < next && *value == ' ')
                            value++;
                        char *tail;
                        unsigned long x = strtoul(value, &tail, 10);
                        if (value == tail || tail != next || x > 2097152) {
                            const char *err = "{\"error\":\"Invalid or oversized body\"}";
                            respond(c, x > 2097152 ? 413 : 400, "application/json", err,
                                    strlen(err), 0);
                            return;
                        }
                        content = x;
                    }
                    if (len >= 18 && equal_header(p, "Transfer-Encoding:", 18)) {
                        const char *err = "{\"error\":\"Chunked encoding unsupported\"}";
                        respond(c, 400, "application/json", err, strlen(err), 0);
                        return;
                    }
                    p = next;
                }
                if (header > 16384 || header + content >= bufferSize) {
                    const char *err = "{\"error\":\"Request too large\"}";
                    respond(c, 413, "application/json", err, strlen(err), 0);
                    return;
                }
            }
        }
        if (parsed && used >= header + content)
            break;
    }
    if (!parsed || used < header + content)
        return;
    buffer[header + content] = 0;
    char method[16], path[1024], version[32];
    if (sscanf(buffer, "%15s %1023s %31s", method, path, version) != 3)
        return;
    sim_tick(s);
    if (!strncmp(path, "/api/", 5)) {
        Json j;
        json_init(&j);
        int code = api_handle(s, method, path, content ? buffer + header : "{}", &j);
        respond(c, code, "application/json; charset=utf-8", j.data, j.length,
                !strcmp(path, "/api/report"));
        json_free(&j);
        return;
    }
    if (strcmp(method, "GET")) {
        respond(c, 405, "text/plain", "Use GET", 7, 0);
        return;
    }
    /* "/" is the landing page; the simulator lives at /app (and /index.html). */
    const char *file = !strcmp(path, "/") || !strcmp(path, "/landing.html") ? "landing.html"
                       : !strcmp(path, "/app") || !strcmp(path, "/index.html") ? "index.html"
                       : !strcmp(path, "/landing.css")                    ? "landing.css"
                       : !strcmp(path, "/landing.js")                     ? "landing.js"
                       : !strcmp(path, "/app.js")                         ? "app.js"
                       : !strcmp(path, "/city.js")                        ? "city.js"
                       : !strcmp(path, "/gooey-nav.js")                   ? "gooey-nav.js"
                       : !strcmp(path, "/bits.js")                        ? "bits.js"
                       : !strcmp(path, "/style.css")                      ? "style.css"
                                                                          : NULL;
    /* Bundled static assets (three.js, fonts): /assets/ + [A-Za-z0-9._-/], no "..". */
    if (!file && !strncmp(path, "/assets/", 8) && !strstr(path, "..") && !strstr(path, "//")) {
        int ok = 1;
        for (const char *p = path + 8; *p; p++)
            if (!isalnum((unsigned char)*p) && *p != '.' && *p != '_' && *p != '-' && *p != '/')
                ok = 0;
        if (ok && path[8])
            file = path + 1;
    }
    if (!file) {
        respond(c, 404, "text/plain", "Not found", 9, 0);
        return;
    }
    char full[512];
    snprintf(full, sizeof(full), "%s/%s", frontend, file);
    FILE *fp = fopen(full, "rb");
    if (!fp) {
        respond(c, 404, "text/plain", "Frontend file missing", 21, 0);
        return;
    }
    fseek(fp, 0, SEEK_END);
    long length = ftell(fp);
    rewind(fp);
    if (length < 0 || length > 4000000) {
        fclose(fp);
        return;
    }
    char *data = gg_alloc((size_t)length + 1);
    size_t size = fread(data, 1, length, fp);
    fclose(fp);
    const char *ext = strrchr(file, '.');
    respond(c, 200,
            !ext                       ? "application/octet-stream"
            : !strcmp(ext, ".js")      ? "text/javascript; charset=utf-8"
            : !strcmp(ext, ".css")     ? "text/css; charset=utf-8"
            : !strcmp(ext, ".woff2")   ? "font/woff2"
            : !strcmp(ext, ".html")    ? "text/html; charset=utf-8"
            : !strcmp(ext, ".jpg")     ? "image/jpeg"
            : !strcmp(ext, ".png")     ? "image/png"
                                       : "application/octet-stream",
            data, size, 0);
    free(data);
}
static void request(Socket c, Simulation *s, const char *frontend) {
    size_t size = 2097152 + 16385;
    char *buffer = gg_alloc(size);
    request_impl(c, buffer, size, s, frontend);
    free(buffer);
}
int server_run(Simulation *s, const char *host, int port, const char *frontend) {
#ifdef _WIN32
    WSADATA w;
    if (WSAStartup(MAKEWORD(2, 2), &w))
        return 1;
#else
    /* A visitor closing the tab mid-response must not kill the whole server. */
    signal(SIGPIPE, SIG_IGN);
#endif
    Socket listener = socket(AF_INET, SOCK_STREAM, 0);
    if (listener == INVALID_SOCKET)
        return 1;
    int yes = 1;
    setsockopt(listener, SOL_SOCKET, SO_REUSEADDR, (const char *)&yes, sizeof(yes));
    struct sockaddr_in address;
    memset(&address, 0, sizeof(address));
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = inet_addr(host);
    if (address.sin_addr.s_addr == INADDR_NONE && strcmp(host, "255.255.255.255")) {
        fprintf(stderr, "Invalid --host %s (use 127.0.0.1 or 0.0.0.0)\n", host);
        CLOSE(listener);
        return 1;
    }
    address.sin_port = htons((unsigned short)port);
    if (bind(listener, (struct sockaddr *)&address, sizeof(address)) == SOCKET_ERROR ||
        listen(listener, 16) == SOCKET_ERROR) {
        fprintf(stderr, "Cannot bind %s:%d\n", host, port);
        CLOSE(listener);
        return 1;
    }
    if (!strcmp(host, "0.0.0.0"))
        printf("GridGuard: listening on all interfaces, port %d\n", port);
    else
        printf("GridGuard: http://%s:%d\n", host, port);
    fflush(stdout);
    for (;;) {
        fd_set reads;
        FD_ZERO(&reads);
        FD_SET(listener, &reads);
        struct timeval wait = {0, 50000};
        int ready = select((int)listener + 1, &reads, NULL, NULL, &wait);
        sim_tick(s);
        if (ready > 0) {
            Socket c = accept(listener, NULL, NULL);
            if (c != INVALID_SOCKET) {
                request(c, s, frontend);
                CLOSE(c);
            }
        } else if (ready < 0)
            break;
    }
    CLOSE(listener);
    return 0;
}
