FROM ghcr.io/userver-framework/ubuntu-22.04-userver-pg:latest

# Устанавливаем git (нужен для клонирования userver если нет кеша)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libmongoc-dev \
    libbson-dev \
    git \
    && rm -rf /var/lib/apt/lists/*

# Клонируем userver заранее, чтобы не зависеть от сети при сборке
RUN git clone --depth=1 --branch v2.8 \
    https://github.com/userver-framework/userver.git \
    /tmp/userver-src

WORKDIR /EPIC_System

COPY . .

# Создаём директорию third_party и кладём userver в ожидаемое место (TRY_DIR из CMakeLists)
RUN mkdir -p third_party && \
    cp -r /tmp/userver-src third_party/userver && \
    cmake -B build -S . \
        -DCMAKE_BUILD_TYPE=Release \
        -DUSERVER_SANITIZE="" && \
    cmake --build build --parallel

EXPOSE 8080

CMD ["./build/EPIC_System", "--config", "/EPIC_System/configs/static_config.yaml"]