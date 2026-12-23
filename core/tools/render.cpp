// guitamp-render: la catena completa da riga di comando.
//   guitamp-render <cartella del repo> ingresso.wav uscita.wav [preset.guitamp] [parametro=valore ...]
//   guitamp-render <cartella del repo> --measure     correzioni di volume degli ampli
#include <cmath>
#include <cstdio>
#include <fstream>
#include <string>

#include "Library.h"
#include "dsp/NamAmp.h"
#include "guitamp/Controller.h"

using namespace guitamp;

namespace {

double rmsDb(const std::vector<float>& x, size_t from) {
  double s = 0;
  for (size_t i = from; i < x.size(); ++i) s += static_cast<double>(x[i]) * x[i];
  return 10 * std::log10(s / static_cast<double>(x.size() - from));
}

int run(int argc, char** argv) {
  if (argc < 3) {
    std::fprintf(stderr, "uso: guitamp-render <repo> ingresso.wav uscita.wav [preset.guitamp] [parametro=valore ...]\n");
    return 1;
  }
  const std::string repo = argv[1];
  const bool measure = std::string(argv[2]) == "--measure";
  if (!measure && argc < 4) return 1;

  Engine engine;
  Controller controller(engine);
  const Wav in = readWavFile(measure ? repo + "/assets/di-reference.wav" : argv[2]);
  engine.prepare(in.sampleRate);
  Library(repo).load(engine);

  const auto n = static_cast<int>(in.samples.size());
  std::vector<float> l(in.samples.size()), r(in.samples.size());
  if (measure) {
    // Solo ampli, senza cassa, gate e riverbero. Master a 7,5 compensa il resto: -2 dB, poi
    // -12,04 del bypass della cassa.
    for (const auto p : {ParamId::GateOn, ParamId::CabOn, ParamId::ReverbOn}) engine.setParameter(p, 0);
    engine.setParameter(ParamId::AmpMaster, 7.5f);
    std::printf("DI: %.2f dB RMS\n", rmsDb(in.samples, 24000));
    for (int amp = 0; amp < 3; ++amp)
      for (int light = 0; light < 2; ++light) {
        engine.setParameter(ParamId::AmpModel, static_cast<float>(amp));
        engine.setParameter(ParamId::SystemLight, static_cast<float>(light));
        engine.reset();
        // -40 dB in uscita: la protezione non interviene.
        engine.setParameter(ParamId::OutputLevel, -36);
        engine.process(in.samples.data(), l.data(), r.data(), n);
        const double raw = rmsDb(l, 24000) + 36 + 2 + 12.0412 - dsp::namTrimDb(amp, light != 0);
        std::printf("ampli %d %s: %.2f dB RMS, correzione %.2f\n", amp, light ? "leggera " : "completa", raw, -17 - raw);
      }
    return 0;
  }

  for (int i = 4; i < argc; ++i) {
    const std::string arg = argv[i];
    const auto eq = arg.find('=');
    if (eq == std::string::npos) {
      const auto text = readFile(arg);
      Preset p;
      const auto error = Preset::parse(asText(text), p);
      if (!error.empty()) {
        std::fprintf(stderr, "%s: %s\n", arg.c_str(), error.c_str());
        return 1;
      }
      controller.applyPreset(p);
      continue;
    }
    const auto id = findParam(arg.substr(0, eq));
    if (id == ParamId::Count) {
      std::fprintf(stderr, "parametro sconosciuto: %s\n", arg.c_str());
      return 1;
    }
    const std::string v = arg.substr(eq + 1);
    const int c = choiceValue(id, v);
    controller.setParameter(id, c >= 0 ? static_cast<float>(c) : std::strtof(v.c_str(), nullptr));
  }
  engine.process(in.samples.data(), l.data(), r.data(), n);
  const auto out = writeWav(l, r, static_cast<int>(in.sampleRate));
  std::ofstream(argv[3], std::ios::binary).write(reinterpret_cast<const char*>(out.data()), static_cast<std::streamsize>(out.size()));
  std::printf("%.1f s, %.1f dB RMS\n", n / in.sampleRate, rmsDb(l, 0));
  return 0;
}

}  // namespace

int main(int argc, char** argv) {
  try {
    return run(argc, argv);
  } catch (const std::exception& e) {
    std::fprintf(stderr, "%s\n", e.what());
    return 1;
  }
}
