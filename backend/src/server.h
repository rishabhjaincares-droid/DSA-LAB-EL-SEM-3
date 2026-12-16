#ifndef GG_SERVER_H
#define GG_SERVER_H
#include "simulation.h"
/* host is a dotted IPv4 address: 127.0.0.1 (default, local only) or 0.0.0.0 (hosted). */
int server_run(Simulation *s, const char *host, int port, const char *frontend);
#endif
