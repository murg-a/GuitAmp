// Genera i riferimenti degli ampli con NeuralAmpModelerCore, il motore NAM ufficiale.
// Non fa parte della compilazione: si usa solo per rifare i file amp-*.f32.
//   c++ -std=c++20 -O2 -I<core> -I<core>/Dependencies/eigen -I<core>/Dependencies/nlohmann
//       nam_reference.cpp <core>/NAM/*.cpp <core>/NAM/*/*.cpp -o nam_reference
//   ./nam_reference <cartella del repo>
// Riferimenti attuali: commit 98e6836.
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>
#include <vector>

#include "NAM/dsp.h"
#include "NAM/get_dsp.h"
#include "NAM/slimmable.h"

int main(int, char** argv) {
  const std::string repo = argv[1];
  std::ifstream f(repo + "/assets/di-reference.wav", std::ios::binary);
  const std::vector<char> b{std::istreambuf_iterator<char>(f), {}};
  constexpr int kFrom = 48000, kFrames = 12032, kBlock = 64;
  const char* names[] = {"deluxe-a2", "jcm", "5153"};
  for (int amp = 0; amp < 3; ++amp)
    for (int light = 0; light < 2; ++light) {
      auto dsp = nam::get_dsp(std::filesystem::path(repo + "/assets/nam/" + names[amp] + ".nam"));
      dynamic_cast<nam::SlimmableModel*>(dsp.get())->SetSlimmableSize(light ? 0.25 : 1.0);
      dsp->Reset(48000, kBlock);
      dsp->prewarm();
      std::vector<float> out;
      for (int i = 0; i < kFrames; i += kBlock) {
        NAM_SAMPLE in[kBlock], o[kBlock];
        for (int k = 0; k < kBlock; ++k) {
          const char* p = &b[static_cast<size_t>(44 + 2 * (kFrom + i + k))];
          in[k] = static_cast<short>(static_cast<unsigned char>(p[0]) | static_cast<unsigned char>(p[1]) << 8) / 32768.0;
        }
        NAM_SAMPLE *pi[1] = {in}, *po[1] = {o};
        dsp->process(pi, po, kBlock);
        for (const auto v : o) out.push_back(static_cast<float>(v));
      }
      const std::string path = repo + "/core/tests/golden/amp-" + std::to_string(amp) + (light ? "-light" : "-full") + ".f32";
      std::ofstream(path, std::ios::binary).write(reinterpret_cast<const char*>(out.data()), static_cast<std::streamsize>(out.size() * 4));
    }
}
