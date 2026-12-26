# ── Stage 1: Build ─────────────────────────────────────────────────────────
FROM debian:12 AS builder

ARG DEBIAN_FRONTEND=noninteractive
# Git ref to build: a release tag (upstream tags carry no "v": 1.0.7) or a
# branch. The testnet compose overrides it with release-0.9.0-Positronic-Beta;
# mainnet does not build at all, it pulls neuraiproject/neurai-node from
# Docker Hub.
ARG BRANCH=1.0.7

RUN apt-get update && apt-get install -y --no-install-recommends \
    autoconf \
    automake \
    autotools-dev \
    binutils \
    bison \
    bsdmainutils \
    build-essential \
    ca-certificates \
    cmake \
    curl \
    git \
    gnupg \
    libffi-dev \
    libfontconfig1 \
    libfreetype6 \
    libssl-dev \
    libtool \
    libxcb-cursor0 \
    libxcb-icccm4 \
    libxcb-image0 \
    libxcb-keysyms1 \
    libxcb-randr0 \
    libxcb-render-util0 \
    libxcb-shape0 \
    libxcb-sync1 \
    libxcb-xfixes0 \
    libxcb-xkb1 \
    libxkbcommon0 \
    libxkbcommon-x11-0 \
    meson \
    ninja-build \
    pkg-config \
    python3 \
    unzip \
    wget \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /root

# ADD asks GitHub for the tip of BRANCH on every build, so new commits rebuild
# the node; a cached "git clone" layer would keep the old source.
ADD --keep-git-dir=true https://github.com/NeuraiProject/Neurai.git#${BRANCH} /root/Neurai

WORKDIR /root/Neurai/depends

# Mirror tried only when a package's upstream URL fails (samba.org, the ccache
# source, goes unreachable); depends checks every file against its sha256
# from either location.
ARG DEPENDS_FALLBACK=https://bitcoincore.org/depends-sources

RUN make HOST=x86_64-pc-linux-gnu NO_QT=1 \
      FALLBACK_DOWNLOAD_PATH=${DEPENDS_FALLBACK} -j$(nproc)

WORKDIR /root/Neurai

RUN contrib/install_db4.sh ../

ENV BDB_PREFIX=/root/db4

# Positronic sources carry the Seldon v1 verifier, a Rust library linked into
# neuraid: it adds getseldonstate, and a network that schedules Seldon needs it.
# The node's own script pins the toolchain version, which must be the one copied
# here. Older sources have no such script and are built without the verifier.
COPY --from=rust:1.97.0-slim /usr/local/cargo /usr/local/cargo
COPY --from=rust:1.97.0-slim /usr/local/rustup /usr/local/rustup
ENV CARGO_HOME=/usr/local/cargo \
    RUSTUP_HOME=/usr/local/rustup \
    PATH=/usr/local/cargo/bin:$PATH

RUN if [ -f doc/docker/create-bin/build-seldon.sh ]; then \
      JOBS=$(nproc) bash doc/docker/create-bin/build-seldon.sh linux > /root/seldon-archive; \
    else \
      echo no > /root/seldon-archive; \
    fi

RUN ./autogen.sh

RUN CONFIG_SITE=$PWD/depends/x86_64-pc-linux-gnu/share/config.site \
    ./configure \
      --with-seldon="$(cat /root/seldon-archive)" \
      --prefix=$PWD/depends/x86_64-pc-linux-gnu \
      --disable-shared \
      --disable-maintainer-mode \
      --disable-tests \
      --disable-bench \
      --without-gui \
      --with-pic \
      LDFLAGS="-L${BDB_PREFIX}/lib/" \
      CPPFLAGS="-I${BDB_PREFIX}/include/"

RUN make -j$(nproc)

FROM debian:12

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /root/Neurai/src/neuraid     /usr/local/bin/neuraid
COPY --from=builder /root/Neurai/src/neurai-cli  /usr/local/bin/neurai-cli
COPY entrypoint.sh /usr/local/bin/entrypoint.sh

RUN chmod +x /usr/local/bin/entrypoint.sh

VOLUME ["/data"]

EXPOSE 19100 19101 28332

ENTRYPOINT ["entrypoint.sh"]
