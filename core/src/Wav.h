// Lettura di file .wav (PCM a 16, 24, 32 bit e virgola mobile). Tiene solo il primo canale.
#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>

namespace guitamp {

struct Wav {
  double sampleRate = 0;
  std::vector<float> samples;
};
bool readWav(const std::uint8_t* data, std::size_t size, Wav& out);
std::vector<std::uint8_t> writeWav(const std::vector<float>& left, const std::vector<float>& right, int sampleRate);

}  // namespace guitamp
