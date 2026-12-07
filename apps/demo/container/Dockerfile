# One scan's Nyx for demo.getnyx.io: the released nyx binary running `nyx serve`
# behind nginx. The scan itself ran in GitHub Actions; at start this container
# downloads the same commit and Nyx's packed state through the demo worker
# (demo.nyx.internal) and has no other network access.
FROM ubuntu:24.04

# Same build as the benchmark's stable channel and the demo-scan workflow.
ARG NYX_VERSION=v0.9.0
ARG NYX_SHA256=92c7c4f694db3a52aa9f5d817b20f6502d7bab68298fa4c50ad685bdb0371ce8

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl nginx unzip \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL --proto '=https' -o /tmp/nyx.zip \
      "https://github.com/getnyx/nyx/releases/download/${NYX_VERSION}/nyx-x86_64-unknown-linux-gnu.zip" \
 && echo "${NYX_SHA256}  /tmp/nyx.zip" | sha256sum -c - \
 && unzip -q -j /tmp/nyx.zip target/x86_64-unknown-linux-gnu/release/nyx -d /usr/local/bin \
 && rm /tmp/nyx.zip \
 && nyx --version \
 && useradd --system --create-home --home-dir /home/nyx nyx

COPY nginx.conf /etc/nyx-demo/nginx.conf
COPY entrypoint.sh /usr/local/bin/nyx-demo
RUN chmod 0755 /usr/local/bin/nyx-demo

USER nyx
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/nyx-demo"]
