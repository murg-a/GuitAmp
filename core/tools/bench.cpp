// guitamp-bench: quanto lavora il processore, blocco per blocco.
//   guitamp-bench <cartella del repo> [campioni per blocco] [frequenza]
// La media dice quanto processore serve. Il blocco peggiore dice se l'audio può crepitare: deve
// stare dentro il tempo di un blocco (64 campioni a 48 kHz = 1,33 ms).
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <functional>
#include <iterator>
#include <string>
#include <vector>

#include "Wav.h"
#include "guitamp/Controller.h"

using namespace guitamp;
using P = ParamId;

namespace {

std::string repo;
std::vector<std::uint8_t> readFile(const std::string& path) {
  std::ifstream f(repo + "/assets/" + path, std::ios::binary);
  if (!f) {
    std::fprintf(stderr, "non riesco a leggere %s\n", path.c_str());
    std::exit(1);
  }
  return {std::istreambuf_iterator<char>(f), {}};
}

struct Scenario {
  const char* name;
  std::vector<std::pair<P, float>> set;
  // Un comando mosso durante l'ascolto, quattro volte al secondo.
  std::function<void(Controller&, int)> move = {};
};

}  // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    std::fprintf(stderr, "uso: guitamp-bench <repo> [campioni per blocco] [frequenza]\n");
    return 1;
  }
  repo = argv[1];
  const int block = argc > 2 ? std::max(1, std::atoi(argv[2])) : 64;
  const double rate = argc > 3 ? std::atof(argv[3]) : 48000;

  Wav di;
  const auto bytes = readFile("di-reference.wav");
  if (!readWav(bytes.data(), bytes.size(), di)) return 1;

  const std::vector<std::pair<P, float>> bare = {
      {P::GateOn, 0}, {P::AmpOn, 0}, {P::CabOn, 0}, {P::EqOn, 0}, {P::ChorusOn, 0}, {P::DelayOn, 0}, {P::ReverbOn, 0}};
  const auto plus = [&](std::vector<std::pair<P, float>> more) {
    auto v = bare;
    v.insert(v.end(), more.begin(), more.end());
    return v;
  };
  const std::vector<std::pair<P, float>> all = {
      {P::BendOn, 1},     {P::BendPosition, 40}, {P::DropOn, 1},   {P::DropSemitones, 4}, {P::GreenOn, 1},
      {P::BlueOn, 1},     {P::ChainsawOn, 1},    {P::WizardOn, 1}, {P::GateOn, 1},        {P::AmpModel, 2},
      {P::CabCondOn, 1},  {P::EqOn, 1},          {P::ChorusOn, 1}, {P::DelayOn, 1},       {P::ReverbOn, 1}};
  auto light = all;
  light.push_back({P::SystemLight, 1});
  const std::vector<Scenario> scenarios = {
      {"niente acceso", bare},
      {"ampli, completa", plus({{P::AmpOn, 1}})},
      {"ampli, leggera", plus({{P::AmpOn, 1}, {P::SystemLight, 1}})},
      {"cassa", plus({{P::CabOn, 1}})},
      {"drop tune, 4 semitoni", plus({{P::DropOn, 1}, {P::DropSemitones, 4}})},
      {"drop tune, 12 semitoni", plus({{P::DropOn, 1}, {P::DropSemitones, 12}})},
      {"pitch, +5 semitoni", plus({{P::BendOn, 1}, {P::BendPosition, 40}})},
      {"quattro distorsioni", plus({{P::GreenOn, 1}, {P::BlueOn, 1}, {P::ChainsawOn, 1}, {P::WizardOn, 1}})},
      {"eq", plus({{P::EqOn, 1}})},
      {"chorus, delay, riverbero", plus({{P::ChorusOn, 1}, {P::DelayOn, 1}, {P::ReverbOn, 1}})},
      {"accordatore", plus({{P::TunerOn, 1}})},
      {"tutto, completa", all},
      {"tutto, leggera", light},
      {"tutto, cambio ampli", all, [](Controller& c, int i) { c.setParameter(P::AmpModel, static_cast<float>(i % 3)); }},
      {"tutto, giro manopole", all,
       [](Controller& c, int i) {
         for (const P p : {P::AmpGain, P::AmpBass, P::ChainsawTight, P::Eq640, P::ReverbDecay, P::CabDynPosition})
           c.setParameter(p, static_cast<float>(i % 7) * paramInfo(p).max / 7);
       }},
  };

  const double budget = block / rate * 1e6;
  std::printf("blocchi da %d campioni a %.0f Hz: %.0f us ciascuno\n", block, rate, budget);
  std::printf("%-26s %8s %10s %12s\n", "", "media", "99,9%", "peggiore");
  for (const auto& s : scenarios) {
    Engine engine;
    Controller controller(engine);
    engine.prepare(rate);
    static const char* kNams[] = {"nam/deluxe-a2.nam", "nam/jcm.nam", "nam/5153.nam"};
    static const char* kIrs[] = {"ir/eminence.wav", "ir/celestion.wav", "ir/mesa.wav"};
    for (int i = 0; i < 3; ++i) {
      const auto nam = readFile(kNams[i]);
      engine.loadAmp(static_cast<Amp>(i), {reinterpret_cast<const char*>(nam.data()), nam.size()});
      Wav ir;
      const auto wav = readFile(kIrs[i]);
      readWav(wav.data(), wav.size(), ir);
      engine.loadCab(static_cast<Cab>(i), ir.samples, ir.sampleRate);
    }
    for (const auto& [p, v] : s.set) controller.setParameter(p, v);

    const auto n = static_cast<int>(di.samples.size());
    std::vector<float> l(static_cast<size_t>(block)), r(l.size());
    // Tre ascolti: di ogni blocco si tiene il tempo migliore, così le pause decise dal sistema
    // operativo non contano come lavoro del motore.
    std::vector<double> best(static_cast<size_t>(n / block), 1e9);
    for (int pass = 0; pass < 3; ++pass) {
      engine.reset();
      if (s.move) s.move(controller, 0);
      int moves = 0;
      for (int b = 0; b < n / block; ++b) {
        const int at = b * block;
        if (s.move && at / static_cast<int>(rate / 4) > moves) s.move(controller, ++moves);
        const auto t0 = std::chrono::steady_clock::now();
        engine.process(di.samples.data() + at, l.data(), r.data(), block);
        const double us = std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - t0).count();
        best[static_cast<size_t>(b)] = std::min(best[static_cast<size_t>(b)], us);
      }
    }
    best.erase(best.begin());  // il primo blocco prepara i modelli: suona solo all'accensione
    double sum = 0;
    for (const double v : best) sum += v;
    std::sort(best.begin(), best.end());
    std::printf("%-26s %7.1f%% %9.1f%% %11.1f%%\n", s.name, 100 * sum / static_cast<double>(best.size()) / budget,
                100 * best[best.size() * 999 / 1000] / budget, 100 * best.back() / budget);
  }
  return 0;
}
