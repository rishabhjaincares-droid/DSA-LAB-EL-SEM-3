#ifndef GG_API_H
#define GG_API_H
#include "simulation.h"
#include "json.h"
void state_json(Simulation *s, Json *j);
int api_handle(Simulation *s, const char *method, const char *path, const char *body, Json *j);
#endif
