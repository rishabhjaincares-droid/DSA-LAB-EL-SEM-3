#include "server.h"
#include "benchmark.h"
#include "json.h"
int main(int argc, char **argv) {
    if (argc == 2 && !strcmp(argv[1], "--benchmark")) {
        Json j;
        json_init(&j);
        benchmark_json(&j);
        puts(j.data);
        json_free(&j);
        return 0;
    }
    /* Local runs stay on loopback. Hosts such as Render set PORT and HOST=0.0.0.0
       (see Dockerfile); command-line flags win over the environment. */
    const char *dataset = getenv("GRIDGUARD_DATASET") ? getenv("GRIDGUARD_DATASET") : "demo";
    const char *host = getenv("HOST") ? getenv("HOST") : "127.0.0.1";
    int port = getenv("PORT") ? atoi(getenv("PORT")) : 8080;
    if (port < 1 || port > 65535)
        port = 8080;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--dataset") && i + 1 < argc)
            dataset = argv[++i];
        else if (!strcmp(argv[i], "--host") && i + 1 < argc)
            host = argv[++i];
        else if (!strcmp(argv[i], "--port") && i + 1 < argc) {
            port = atoi(argv[++i]);
            if (port < 1 || port > 65535)
                return 1;
        } else {
            fprintf(stderr,
                    "Usage: %s [--dataset demo|ieee14|random100|random1000|random5000] [--host "
                    "127.0.0.1|0.0.0.0] [--port 8080] | --benchmark\n",
                    argv[0]);
            return 1;
        }
    }
    Simulation s;
    sim_init(&s, "data");
    char error[512];
    if (sim_load(&s, dataset, error, sizeof(error)) != 200) {
        fprintf(stderr, "%s\nRun from the repository root.\n", error);
        sim_free(&s);
        return 1;
    }
    int code = server_run(&s, host, port, "frontend");
    sim_free(&s);
    return code;
}
