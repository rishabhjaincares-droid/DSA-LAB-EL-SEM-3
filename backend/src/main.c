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
    const char *dataset = "demo";
    int port = 8080;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--dataset") && i + 1 < argc)
            dataset = argv[++i];
        else if (!strcmp(argv[i], "--port") && i + 1 < argc) {
            port = atoi(argv[++i]);
            if (port < 1 || port > 65535)
                return 1;
        } else {
            fprintf(stderr,
                    "Usage: %s [--dataset demo|ieee14|random100|random1000|random5000] [--port "
                    "8080] | --benchmark\n",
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
    int code = server_run(&s, port, "frontend");
    sim_free(&s);
    return code;
}
