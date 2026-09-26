FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 \
    && rm -rf /var/lib/apt/lists/*

# docker CLI + compose plugin — trigger_customize.py shells out to
# `docker compose run osrm-customize-weights`/`osrm-datastore` on every
# disruption webhook, against the SAME docker-compose.yml the host uses to
# run osrm-routed. Copied as static binaries from the official docker:27-cli
# image (which already bundles the compose plugin) rather than
# `apt-get install docker.io`, so this container talks to the HOST'S Docker
# daemon via the mounted socket below instead of trying to run its own
# nested Docker.
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:27-cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY api ./api
COPY pipeline ./pipeline
# data/ is mounted at runtime (-v), not baked into the image — it's large
# and changes independently of code (see deploy_router.sh / edge_to_way.pkl)

EXPOSE 8000

CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
