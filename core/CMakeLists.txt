cmake_minimum_required(VERSION 3.20)
project(guitamp-core VERSION 0.1.0 LANGUAGES C CXX)

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(NAM third_party/nam-a2-engine)

add_library(guitamp-core STATIC
  src/Controller.cpp src/Engine.cpp src/Json.cpp src/Midi.cpp src/Params.cpp src/Preset.cpp
  src/Sha256.cpp src/Wav.cpp src/capi.cpp
  src/dsp/Convolver.cpp src/dsp/Drives.cpp src/dsp/Effects.cpp src/dsp/Fft.cpp src/dsp/NamAmp.cpp
  src/dsp/PitchShifter.cpp src/dsp/Resampler.cpp src/dsp/Tuner.cpp
  ${NAM}/a2full/nam_a2full.c ${NAM}/a2lite/nam_a2lite.c)
target_include_directories(guitamp-core PUBLIC include PRIVATE src)
target_include_directories(guitamp-core SYSTEM PUBLIC ${NAM}/a2full ${NAM}/a2lite)
set_target_properties(guitamp-core PROPERTIES POSITION_INDEPENDENT_CODE ON)

if(MSVC)
  target_compile_options(guitamp-core PRIVATE $<$<COMPILE_LANGUAGE:CXX>:/W4 /utf-8>)
else()
  target_compile_options(guitamp-core PRIVATE $<$<COMPILE_LANGUAGE:CXX>:-Wall -Wextra -Wconversion>
    $<$<CONFIG:Release>:-O3>)
endif()

if(EMSCRIPTEN)
  target_compile_options(guitamp-core PRIVATE -msimd128)
  add_executable(guitamp-wasm src/capi.cpp)
  target_link_libraries(guitamp-wasm PRIVATE guitamp-core)
  target_include_directories(guitamp-wasm PRIVATE src)
  set_target_properties(guitamp-wasm PROPERTIES OUTPUT_NAME guitamp-core SUFFIX .wasm)
  target_link_options(guitamp-wasm PRIVATE -O3 --no-entry -sSTANDALONE_WASM -sALLOW_MEMORY_GROWTH
    -sINITIAL_MEMORY=33554432 -sEXPORTED_FUNCTIONS=_malloc,_free)
  return()
endif()

add_executable(guitamp-render tools/render.cpp)
target_link_libraries(guitamp-render PRIVATE guitamp-core)
target_include_directories(guitamp-render PRIVATE src)
add_executable(guitamp-bench tools/bench.cpp)
target_link_libraries(guitamp-bench PRIVATE guitamp-core)
target_include_directories(guitamp-bench PRIVATE src)

enable_testing()
add_executable(guitamp-tests tests/tests.cpp)
target_link_libraries(guitamp-tests PRIVATE guitamp-core)
target_include_directories(guitamp-tests PRIVATE src tools)
foreach(group drives amps cab pitch gate effects engine limiter params presets midi load)
  add_test(NAME ${group} COMMAND guitamp-tests ${group} ${CMAKE_CURRENT_SOURCE_DIR}/..)
endforeach()
