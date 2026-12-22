#!/bin/sh
# Compila il core in WebAssembly e aggiorna web/guitamp-core.wasm, il file usato dal browser.
# Serve Emscripten (https://emscripten.org) nel PATH.
set -e
cd "$(dirname "$0")"
emcmake cmake -S . -B build-web -DCMAKE_BUILD_TYPE=Release
cmake --build build-web
cp build-web/guitamp-core.wasm web/guitamp-core.wasm
ls -l web/guitamp-core.wasm
