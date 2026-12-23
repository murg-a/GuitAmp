// Gli ampli e le casse di GuitAmp per i programmi da riga di comando e i test. Quale file va con
// quale ampli lo dice assets/library.json, lo stesso elenco usato dal browser e dall'app.
#pragma once
#include <cstdint>
#include <fstream>
#include <iterator>
#include <stdexcept>
#include <string>
#include <vector>

#include "Json.h"
#include "Wav.h"
#include "guitamp/Engine.h"

namespace guitamp {

inline std::vector<std::uint8_t> readFile(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  if (!f) throw std::runtime_error("non riesco a leggere " + path);
  return {std::istreambuf_iterator<char>(f), {}};
}
inline Wav readWavFile(const std::string& path) {
  const auto bytes = readFile(path);
  Wav w;
  if (!readWav(bytes.data(), bytes.size(), w)) throw std::runtime_error(path + " non è un .wav leggibile");
  return w;
}
inline std::string_view asText(const std::vector<std::uint8_t>& b) { return {reinterpret_cast<const char*>(b.data()), b.size()}; }

class Library {
public:
  explicit Library(const std::string& repo) : assets_(repo + "/assets/") {
    if (!Json::parse(asText(readFile(assets_ + "library.json")), list_)) throw std::runtime_error("library.json non è valido");
  }
  std::string amp(int i) const { return path("amps", ParamId::AmpModel, i); }
  std::string cab(int i) const { return path("cabs", ParamId::CabModel, i); }

  void load(Engine& engine) const {
    for (int i = 0; i < static_cast<int>(Amp::Count); ++i) {
      const auto error = engine.loadAmp(static_cast<Amp>(i), asText(readFile(amp(i))));
      if (!error.empty()) throw std::runtime_error(amp(i) + ": " + error);
    }
    for (int i = 0; i < static_cast<int>(Cab::User); ++i) {
      const Wav ir = readWavFile(cab(i));
      engine.loadCab(static_cast<Cab>(i), ir.samples, ir.sampleRate);
    }
  }

private:
  std::string path(const char* kind, ParamId id, int i) const {
    const std::string name(choiceName(id, i));
    const auto& file = list_[kind][name];
    if (!file.isString()) throw std::runtime_error("in library.json manca " + name);
    return assets_ + file.string();
  }

  std::string assets_;
  Json list_;
};

}  // namespace guitamp
