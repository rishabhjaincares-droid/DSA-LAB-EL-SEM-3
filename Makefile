CC = gcc
CFLAGS = -std=c11 -O2 -Wall -Wextra -Wpedantic -D_POSIX_C_SOURCE=200809L -Ibackend/src
CORE = backend/src/graph.c backend/src/hashtable.c backend/src/queue.c backend/src/dsu.c backend/src/maxflow.c backend/src/tarjan.c backend/src/fibheap.c backend/src/binaryheap.c backend/src/segtree.c backend/src/rbtree.c backend/src/skiplist.c backend/src/loader.c backend/src/simulation.c backend/src/json.c backend/src/benchmark.c backend/src/api.c
ifeq ($(OS),Windows_NT)
 EXE = .exe
 LIBS = -lws2_32 -lm
 MKDIR = if not exist build mkdir build
else
 EXE =
 LIBS = -lm
 MKDIR = mkdir -p build
endif
.PHONY: all test run data benchmark
all: build/gridguard$(EXE)
build:
	$(MKDIR)
build/gridguard$(EXE): $(CORE) backend/src/server.c backend/src/main.c $(wildcard backend/src/*.h) | build
	$(CC) $(CFLAGS) $(CORE) backend/src/server.c backend/src/main.c -o $@ $(LIBS)
build/tests$(EXE): $(CORE) $(wildcard backend/tests/*.c) $(wildcard backend/tests/*.h) $(wildcard backend/src/*.h) | build
	$(CC) $(CFLAGS) $(CORE) $(wildcard backend/tests/*.c) -o $@ $(LIBS)
test: build/tests$(EXE)
	./build/tests$(EXE)
run: all
	./build/gridguard$(EXE)
data:
	python scripts/generate_grids.py
benchmark: all
	./build/gridguard$(EXE) --benchmark
