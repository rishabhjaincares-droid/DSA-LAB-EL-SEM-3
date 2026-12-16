# GridGuard: one C binary that serves the frontend and the JSON API.
# Build stage compiles with the repository Makefile; the runtime image holds only
# the binary, the static frontend and the bundled datasets.

FROM debian:bookworm-slim AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc libc6-dev make \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY Makefile ./
COPY backend ./backend
COPY data ./data
RUN make build/gridguard build/tests && ./build/tests

FROM debian:bookworm-slim
WORKDIR /app
# Unprivileged user; it owns data/ so CSV imports (data/custom) can be written.
RUN useradd --system --home /app gridguard
COPY --from=build /src/build/gridguard ./build/gridguard
COPY frontend ./frontend
COPY --chown=gridguard:gridguard data ./data
USER gridguard

# Render (and most hosts) inject PORT; 0.0.0.0 makes the server reachable from outside
# the container. Local runs without these variables stay on 127.0.0.1:8080.
ENV HOST=0.0.0.0 \
    PORT=10000
EXPOSE 10000
CMD ["./build/gridguard"]
