#!/bin/sh
set -e

echo "==> Configuring project..."
cmake -B build -S .

echo "==> Building project..."
cmake --build build --parallel

echo "==> Running unit tests..."
./build/EPIC_System_unittest

echo "==> Starting service..."
./build/EPIC_System --config /EPIC_System/configs/static_config.yaml
