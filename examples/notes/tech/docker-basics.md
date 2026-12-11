---
title: Docker basics
tags: [tech, docker, containers]
---

# Docker basics

Containers package an app with its dependencies. An **image** is the template, a **container** is a running instance.

## Common commands

| Command | Purpose |
|---|---|
| `docker build -t app .` | build an image from the Dockerfile |
| `docker run -p 8080:80 app` | run it and map port 8080 to 80 |
| `docker ps` | list running containers |
| `docker logs -f <id>` | follow the logs |
| `docker compose up -d` | start all services in the background |

## Volumes

Data inside a container is lost when it is removed. Use a **named volume** (`-v data:/var/lib/data`) for databases.

## Tips

- Keep images small: use `alpine` or `distroless` bases and multi-stage builds.
- Never bake secrets into an image; pass them as environment variables at runtime.
