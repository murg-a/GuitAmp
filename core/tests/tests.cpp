// Controlli automatici del core. Uso: guitamp-tests <gruppo> <cartella del repo>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iterator>
#include <map>
#include <memory>
#include <random>
#include <string>

#include "Json.h"
#include "Sha256.h"
#include "Wav.h"
#include "dsp/Convolver.h"
#include "dsp/Drives.h"
#include "dsp/Effects.h"
#include "dsp/Gate.h"
#include "dsp/NamAmp.h"
#include "dsp/PitchShifter.h"
#include "dsp/Resampler.h"
#include "dsp/Tuner.h"
#include "Library.h"
#include "guitamp/Controller.h"

using namespace guitamp;
using Audio = std::vector<float>;
using P = ParamId;

namespace {

std::string repo;
int failures = 0;

void check(bool ok, const char* what, int line) {
  if (ok) return;
  ++failures;
  std::printf("  FALLITO (riga %d): %s\n", line, what);
}
#define CHECK(x) check((x), #x, __LINE__)
#define CHECK_BELOW(value, limit)                                                        \
  do {                                                                                   \
    const double v_ = (value);                                                           \
    std::printf("  %-52s %10.3f  (limite %g)\n", #value, v_, static_cast<double>(limit)); \
    check(v_ < (limit), #value " < " #limit, __LINE__);                                  \
  } while (0)

std::vector<std::uint8_t> file(const std::string& path) {
  std::ifstream f(repo + "/" + path, std::ios::binary);
  if (!f) std::printf("  manca %s\n", path.c_str()), ++failures;
  return {std::istreambuf_iterator<char>(f), {}};
}
Wav wav(const std::string& path) {
  const auto b = file(path);
  Wav w;
  CHECK(readWav(b.data(), b.size(), w));
  return w;
}
Audio golden(const std::string& name) {
  const auto b = file("core/tests/golden/" + name + ".f32");
  Audio x(b.size() / 4);
  if (!x.empty()) std::memcpy(x.data(), b.data(), x.size() * 4);
  return x;
}
Audio di(size_t from, size_t n) {
  const auto w = wav("assets/di-reference.wav");
  return {w.samples.begin() + static_cast<long>(from), w.samples.begin() + static_cast<long>(from + n)};
}
double rms(const Audio& x, size_t from = 0) {
  double s = 0;
  for (size_t i = from; i < x.size(); ++i) s += static_cast<double>(x[i]) * x[i];
  return std::sqrt(s / static_cast<double>(x.size() - from));
}
double db(double x) { return 20 * std::log10(std::max(x, 1e-15)); }
// Differenza tra due segnali rispetto al livello del secondo, in dB.
double errorDb(const Audio& a, const Audio& b) {
  CHECK(!b.empty() && a.size() == b.size());
  if (a.size() != b.size()) return 0;
  Audio d(a.size());
  for (size_t i = 0; i < a.size(); ++i) d[i] = a[i] - b[i];
  return db(rms(d) / rms(b));
}
Audio sine(double f, double fs, size_t n, double amp = 0.1) {
  Audio x(n);
  for (size_t i = 0; i < n; ++i) x[i] = static_cast<float>(amp * std::sin(2 * dsp::kPi * f * static_cast<double>(i) / fs));
  return x;
}
// Ampiezza di una frequenza, con finestra di Hann.
double tone(const Audio& x, double f, double fs, size_t from) {
  double re = 0, im = 0, sum = 0;
  const size_t n = x.size() - from;
  for (size_t i = 0; i < n; ++i) {
    const double w = 0.5 - 0.5 * std::cos(2 * dsp::kPi * static_cast<double>(i) / static_cast<double>(n));
    const double p = 2 * dsp::kPi * f * static_cast<double>(i) / fs;
    re += w * x[from + i] * std::cos(p);
    im += w * x[from + i] * std::sin(p);
    sum += w;
  }
  return 2 * std::hypot(re, im) / sum;
}

struct Rig {
  Engine engine;
  Controller controller{engine};
  explicit Rig(double fs = 48000) {
    engine.prepare(fs);
    Library(repo).load(engine);
  }
  std::pair<Audio, Audio> run(const Audio& x, int block = 64) {
    Audio l(x.size()), r(x.size());
    for (size_t i = 0; i < x.size(); i += static_cast<size_t>(block))
      engine.process(&x[i], &l[i], &r[i], static_cast<int>(std::min<size_t>(static_cast<size_t>(block), x.size() - i)));
    return {l, r};
  }
};

std::vector<std::pair<std::string, Preset>> factory() {
  std::vector<std::pair<std::string, Preset>> all;
  for (const auto& e : std::filesystem::directory_iterator(repo + "/presets")) {
    if (e.path().extension() != ".tale") continue;
    const auto name = e.path().filename().string();
    const auto b = file("presets/" + name);
    Preset p;
    const auto error = Preset::parse({reinterpret_cast<const char*>(b.data()), b.size()}, p);
    if (!error.empty()) std::printf("  %s: %s\n", name.c_str(), error.c_str()), ++failures;
    all.emplace_back(name, p);
  }
  std::sort(all.begin(), all.end(), [](auto& a, auto& b) { return a.first < b.first; });
  return all;
}

// ---------- Gruppi ----------

// Le distorsioni suonano come nel prototipo.
void drives() {
  const auto x = di(48000, 12032);
  const auto error = [&](const std::string& name, dsp::Drives::Settings s) {
    dsp::Drives d;
    d.prepare(48000);
    d.set(s);
    auto y = x;
    for (size_t i = 0; i < y.size(); i += 32) d.process(&y[i], 32);
    const double e = errorDb(y, golden("drive-" + name));
    std::printf("  %-10s", name.c_str());
    return e;
  };
  dsp::Drives::Settings s{{false, false, false, false}, {5, 5, 5}, {4, 5, 5}, {6, 5, 5}, {7, 7, 6, 0, 5}};
  auto a = s;
  a.on[0] = true, a.green = {7, 6, 6};
  CHECK_BELOW(error("green", a), -80);
  a = s, a.on[1] = true, a.blue = {6, 4, 5};
  CHECK_BELOW(error("blue", a), -80);
  a = s, a.on[2] = true, a.chainsaw = {10, 8, 8, 0, 5};
  CHECK_BELOW(error("chainsaw", a), -80);
  a.chainsaw = {8, 3, 6, 6, 4};
  CHECK_BELOW(error("tight", a), -80);
  a = s, a.on[3] = true, a.wizard = {8, 4, 5};
  CHECK_BELOW(error("wizard", a), -80);
}

// Gli ampli suonano come nel motore NAM ufficiale, e le tre frequenze danno lo stesso suono.
void amps() {
  const auto x = di(48000, 12032);
  const auto amp = std::make_unique<dsp::NamAmp>();
  const Library library(repo);
  for (int i = 0; i < 3; ++i) {
    const auto n = readFile(library.amp(i));
    Json j;
    CHECK(Json::parse({reinterpret_cast<const char*>(n.data()), n.size()}, j));
    std::vector<float> w[2];
    for (size_t k = 0; k < 2; ++k)
      for (const auto& v : j["config"]["submodels"].items().at(k)["model"]["weights"].items())
        w[k].push_back(static_cast<float>(v.number()));
    CHECK(amp->setWeights(i, w[1], w[0]));
  }
  const auto run = [&](int which, bool light, const Audio& in) {
    amp->reset();
    amp->select(which, light);
    Audio y(in.size());
    for (size_t k = 0; k + 32 <= in.size(); k += 32) amp->process(&in[k], &y[k], 32);
    return y;
  };
  for (int i = 0; i < 3; ++i)
    for (const bool light : {false, true}) {
      amp->prepare(48000);
      auto y = run(i, light, x);
      const auto g = static_cast<float>(dsp::dbToGain(-dsp::namTrimDb(i, light)));
      for (auto& v : y) v *= g;
      std::printf("  ampli %d %s", i, light ? "leggera " : "completa");
      CHECK_BELOW(errorDb(y, golden("amp-" + std::to_string(i) + (light ? "-light" : "-full"))), -100);
    }
  // 44,1 e 96 kHz: si converte, si suona, si riporta a 48 e si confronta togliendo il ritardo.
  const auto longer = di(48000, 48000);
  amp->prepare(48000);
  const auto ref = run(1, false, longer);
  for (const double fs : {44100.0, 96000.0}) {
    amp->prepare(fs);
    const double latency = amp->latencySamples() / fs * 48000;
    auto in = dsp::Resampler::offline(longer, 48000, fs);
    in.resize(in.size() / 32 * 32);
    const auto back = dsp::Resampler::offline(run(1, false, in), fs, 48000);
    double best = 0;
    // Il ritardo dichiarato deve essere giusto entro un campione.
    for (double d = latency - 1; d <= latency + 1; d += 0.05) {
      double e = 0, s = 0;
      for (size_t i = 4000; i + 4000 < back.size(); ++i) {
        const double t = static_cast<double>(i) + d;
        const auto k = static_cast<size_t>(t);
        const double f = t - static_cast<double>(k);
        const double p0 = back[k - 1], p1 = back[k], p2 = back[k + 1], p3 = back[k + 2];
        const double v = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
        e += (v - ref[i]) * (v - ref[i]);
        s += static_cast<double>(ref[i]) * ref[i];
      }
      best = std::min(best, 10 * std::log10(e / s));
    }
    std::printf("  %g Hz, ritardo %.2f ms", fs, latency / 48);
    CHECK_BELOW(best, -30);
  }
}

// La convoluzione a blocchi dà lo stesso risultato di quella diretta, senza ritardo.
void cab() {
  std::mt19937 g(7);
  std::normal_distribution<float> noise(0, 0.1f);
  Audio ir(5000), other(700), x(9000);
  for (auto& v : ir) v = noise(g);
  for (auto& v : other) v = noise(g);
  for (auto& v : x) v = noise(g);
  const auto direct = [&](const Audio& h, size_t i) {
    double s = 0;
    for (size_t k = 0; k < h.size() && k <= i; ++k) s += static_cast<double>(h[k]) * x[i - k];
    return static_cast<float>(s);
  };
  Audio want(x.size());
  const dsp::ImpulseResponse a(ir), b(other);
  dsp::Convolver c;
  c.prepare(48000);
  c.setIr(&a, 0);
  Audio got(x.size());
  size_t i = 0;
  // Blocchi irregolari, e un cambio di IR a metà: dopo la dissolvenza deve suonare solo la nuova.
  for (const int n : {1, 31, 64, 500, 3, 1024, 2377}) c.process(&x[i], &got[i], n), i += static_cast<size_t>(n);
  const size_t change = i;
  c.setIr(&b, 100);
  c.process(&x[i], &got[i], static_cast<int>(x.size() - i));
  for (size_t k = 0; k < x.size(); ++k) {
    want[k] = direct(k < change + 100 ? ir : other, k);
    if (k >= change && k < change + 100) {
      const float m = static_cast<float>(100 - (k - change)) / 100;
      want[k] = m * want[k] + (1 - m) * direct(other, k);
    }
  }
  CHECK_BELOW(errorDb(got, want), -100);

  // Sommando i due microfoni il suono non si deve svuotare.
  dsp::Mic dyn(false), cond(true);
  dyn.prepare(48000), cond.prepare(48000);
  dyn.set(4.5f, 4), cond.set(0.5f, 18);
  const auto src = di(24000, 96000);
  Audio d(src.size()), e(src.size()), sum(src.size());
  dyn.process(src.data(), d.data(), static_cast<int>(src.size()));
  cond.process(src.data(), e.data(), static_cast<int>(src.size()));
  for (size_t k = 0; k < src.size(); ++k) sum[k] = 0.65f * d[k] + 0.35f * e[k];
  for (const double f : {100., 200., 400., 800., 1600., 3200.}) {
    const double mixed = tone(sum, f, 48000, 0), apart = 0.65 * tone(d, f, 48000, 0) + 0.35 * tone(e, f, 48000, 0);
    CHECK(db(mixed / apart) > -1.5);
  }
}

void pitch() {
  const double fs = 48000;
  // Intonazione, su tutta la corsa: la nota giusta deve dominare su quelle vicine.
  for (const int st : {-12, -7, -5, -2, -1, 3, 7, 12}) {
    dsp::PitchShifter p;
    p.prepare(fs);
    const double r = std::pow(2.0, st / 12.0);
    p.setRatio(r);
    const auto x = sine(196, fs, 96000);
    Audio y(x.size());
    p.process(x.data(), y.data(), static_cast<int>(x.size()));
    const double right = tone(y, 196 * r, fs, 24000);
    CHECK(db(right / 0.1) > -0.5);
    CHECK(tone(y, 196 * r * 1.03, fs, 24000) < right / 3 && tone(y, 196 * r / 1.03, fs, 24000) < right / 3);
  }
  // Ritardo del Drop Tune: medio sulla chitarra vera, e su una pennata dopo il silenzio.
  dsp::PitchShifter p;
  p.prepare(fs);
  const auto x = di(0, 192000);
  for (const int st : {1, 2, 5, 12}) {
    p.reset();
    p.setRatio(std::pow(2.0, -st / 12.0));
    Audio y(x.size());
    double mean = 0, worst = 0;
    for (size_t i = 0; i < x.size(); i += 32) {
      p.process(&x[i], &y[i], 32);
      mean += p.delay() / fs * 1000;
      worst = std::max(worst, p.delay() / fs * 1000);
    }
    mean /= static_cast<double>(x.size() / 32);
    std::printf("  -%d semitoni:\n", st);
    CHECK_BELOW(mean, st <= 2 ? 15 : 22);
    CHECK_BELOW(worst, st <= 2 ? 30 : 45);
    CHECK(std::abs(db(rms(y) / rms(x))) < 1);  // il volume non cambia
  }
  p.reset();
  p.setRatio(std::pow(2.0, -2 / 12.0));
  Audio note(48000, 0.f);
  const auto s = sine(110, fs, 24000);
  std::copy(s.begin(), s.end(), note.begin() + 24000);
  for (size_t i = 0; i < 12000; ++i) note[i] = s[i] * (1 - static_cast<float>(i) / 12000);
  Audio y(note.size());
  p.process(note.data(), y.data(), static_cast<int>(note.size()));
  size_t onset = 24000;
  while (onset < y.size() && std::abs(y[onset]) < 0.02f) ++onset;
  size_t source = 24000;
  while (std::abs(note[source]) < 0.02f) ++source;
  const double attackMs = (static_cast<double>(onset) - static_cast<double>(source)) / 48;
  CHECK_BELOW(attackMs, 3);

  // Una pennata mentre la nota di prima suona ancora: il volume non sale, ma il colpo di
  // plettro deve uscire intero e subito, in qualunque punto si trovi la testina.
  for (const int st : {1, 2, 5, 7, 12}) {
    double latest = 0, weakest = 100;
    for (int k = 0; k < 20; ++k) {
      Audio ring = sine(110, fs, 36000);
      const size_t pick = 24000 + static_cast<size_t>(k) * 331;
      double before = 0;
      for (size_t i = 0; i < 96; ++i) {
        const double w = 0.5 - 0.5 * std::cos(2 * dsp::kPi * static_cast<double>(i) / 96);
        const double click = 0.05 * w * std::sin(2 * dsp::kPi * 3500 * static_cast<double>(i) / fs);
        ring[pick + i] += static_cast<float>(click);
        before += click * click;
      }
      p.reset();
      p.setRatio(std::pow(2.0, -st / 12.0));
      Audio z(ring.size());
      p.process(ring.data(), z.data(), static_cast<int>(ring.size()));
      // La nota a 110 Hz sparisce con quattro differenze; resta il colpo.
      double energy = 0, centre = 0;
      for (size_t i = pick; i < pick + 1200; ++i) {
        const double h = z[i] - 4.0 * z[i - 2] + 6.0 * z[i - 4] - 4.0 * z[i - 6] + z[i - 8];
        energy += h * h;
        centre += h * h * (static_cast<double>(i - pick) - 4);
      }
      const double ratio = std::pow(2.0, -st / 12.0);
      const double gain = std::pow(2 * std::sin(2 * dsp::kPi * 3500 * ratio / fs), 4);
      latest = std::max(latest, centre / energy / 48 - 1 / ratio);
      weakest = std::min(weakest, 10 * std::log10(energy / (before / ratio * gain * gain)));
    }
    std::printf("  pennata su una nota che suona, -%d semitoni:\n", st);
    // Scendendo tutto si allunga: il ritardo si conta nel tempo della chitarra in ingresso.
    CHECK_BELOW(latest * std::pow(2.0, -st / 12.0), 6);
    CHECK_BELOW(-weakest, 2);
  }

  // Un secondo colpo subito dopo una pennata non riporta la testina al presente: a ogni ritorno
  // la nota si spezza, e i falsi allarmi rovinano il suono.
  Audio twice = sine(45, fs, 36000);  // troppo grave per i salti normali
  for (const size_t at : {size_t{24000}, size_t{27000}})
    for (size_t i = 0; i < 96; ++i) twice[at + i] += 0.05f * static_cast<float>(std::sin(dsp::kPi * static_cast<double>(i) / 96) * std::sin(2 * dsp::kPi * 3500 * static_cast<double>(i) / fs));
  p.reset();
  p.setRatio(std::pow(2.0, -2 / 12.0));
  Audio out(twice.size());
  p.process(twice.data(), out.data(), 24480);
  const double afterFirst = p.delay();
  p.process(&twice[24480], &out[24480], 3000);
  CHECK_BELOW(afterFirst, 0.0045 * fs);
  CHECK(p.delay() > afterFirst + 200);
}

void gate() {
  const double fs = 48000;
  const auto run = [&](const Audio& key, double threshold) {
    dsp::Gate g;
    g.prepare(fs);
    g.set(true, threshold);
    Audio gain(key.size(), 1.f);
    g.process(key.data(), gain.data(), static_cast<int>(key.size()));
    return gain;
  };
  std::mt19937 random(5);
  std::normal_distribution<float> hiss(0, 1e-4f);

  // Corde fermate di colpo, con il fruscio che resta: il gate chiude subito.
  for (const double threshold : {-60.0, -68.0}) {
    const size_t stop = 48000;
    Audio x = di(0, 96000);
    for (size_t i = stop; i < x.size(); ++i) x[i] *= static_cast<float>(std::exp(-static_cast<double>(i - stop) / (0.012 * fs)));
    for (auto& v : x) v += hiss(random);
    const auto g = run(x, threshold);
    size_t closed = stop;
    while (closed < g.size() && g[closed] > 0.001f) ++closed;
    const double closedMs = static_cast<double>(closed - stop) / 48;
    CHECK_BELOW(closedMs, 160);
    CHECK(*std::min_element(g.begin() + 4800, g.begin() + stop) > 0.999f);  // mentre si suona resta aperto
  }

  // Una nota lunga che si spegne da sola: una chiusura sola, dolce, quando è già sotto soglia.
  const auto string = sine(82.4, fs, 480000, 0.25);
  Audio ring(string.size());
  for (size_t i = 0; i < ring.size(); ++i) ring[i] = string[i] * static_cast<float>(std::exp(-static_cast<double>(i) / (1.2 * fs)));
  const auto g = run(ring, -60);
  size_t from = 4800;
  while (from < g.size() && g[from] > 0.99f) ++from;
  size_t to = from;
  while (to < g.size() && g[to] > 0.03f) ++to;
  CHECK(to < g.size());
  const double levelAtClose = db(0.25 * std::exp(-static_cast<double>(from) / (1.2 * fs)));
  const double fadeMs = static_cast<double>(to - from) / 48;
  CHECK_BELOW(levelAtClose, -60);
  CHECK_BELOW(-fadeMs, -200);
  bool falling = true;
  for (size_t i = from + 1; i < g.size(); ++i) falling &= g[i] <= g[i - 1];
  CHECK(falling);  // non sfarfalla
}

void effects() {
  // Il volume del riverbero e la durata seguono i comandi.
  for (const float decay : {0.6f, 1.8f, 5.f}) {
    dsp::Plate p;
    p.prepare(48000);
    p.set(decay, 5, 1);
    std::vector<double> e;
    for (int i = 0; i < 48000 * 8; i += 480) {
      Audio l(480, 0.f), r(480, 0.f);
      if (i == 0) l[0] = r[0] = 1;
      p.process(l.data(), r.data(), 480);
      double s = 0;
      for (const float v : r) s += static_cast<double>(v) * v;
      e.push_back(i == 0 ? 0 : s);
    }
    for (size_t i = e.size() - 1; i-- > 0;) e[i] += e[i + 1];
    size_t a = 0, b = 0;
    while (e[a] > e[0] * 0.316) ++a;
    while (e[b] > e[0] * 3.16e-4) ++b;
    const double rt60 = static_cast<double>(b - a) * 0.02;
    std::printf("  Decay %.1f s", static_cast<double>(decay));
    CHECK_BELOW(std::abs(rt60 / static_cast<double>(decay) - 1), 0.35);
  }
  // Il delay ripete al tempo giusto e si attenua.
  dsp::Delay d;
  d.prepare(48000);
  d.set(100, 0.5f, 1);
  Audio l(15000, 0.f), r(15000, 0.f);
  for (size_t i = 0; i < 40; ++i) l[i] = r[i] = 1;
  d.process(l.data(), r.data(), 15000);
  const auto peak = [&](size_t from, size_t to) {
    size_t m = from;
    for (size_t i = from; i < to; ++i)
      if (std::abs(l[i]) > std::abs(l[m])) m = i;
    return m;
  };
  CHECK(std::abs(static_cast<int>(peak(1000, 7000)) - 4830) < 60);
  CHECK(std::abs(static_cast<int>(peak(7000, 12000)) - 9640) < 80);
  CHECK(std::abs(l[peak(7000, 12000)]) < 0.6f * std::abs(l[peak(1000, 7000)]));
  // EQ: ogni banda agisce sulla sua frequenza.
  dsp::GraphicEq eq;
  eq.prepare(48000);
  eq.set({0, 0, 0, 12, 0, 0, 0, -12});
  for (const auto& [f, want] : std::map<double, double>{{640, 12}, {10000, -12}, {80, 0}}) {
    auto x = sine(f, 48000, 48000);
    eq.process(x.data(), 48000);
    CHECK(std::abs(db(tone(x, f, 48000, 24000) / 0.1) - want) < 0.5);
  }
  // Accordatore: entro un centesimo di semitono, dal Si basso al Mi acuto.
  for (const double fs : {44100.0, 48000.0, 96000.0})
    for (const double f : {30.87, 41.2, 82.41, 110.0, 146.83, 196.0, 246.94, 329.63, 659.26}) {
      dsp::Tuner t;
      t.prepare(fs);
      Audio x(static_cast<size_t>(fs));
      for (size_t i = 0; i < x.size(); ++i)
        for (int h = 1; h <= 6; ++h)
          x[i] += static_cast<float>(0.03 / h * std::sin(2 * dsp::kPi * f * h * static_cast<double>(i) / fs + h));
      t.process(x.data(), static_cast<int>(x.size()));
      const double cents = t.frequency() > 0 ? 1200 * std::log2(t.frequency() / f) : 9999;
      if (std::abs(cents) > 1) std::printf("  %g Hz a %g: %.2f centesimi\n", f, fs, cents);
      CHECK(std::abs(cents) <= 1);
    }
}

void engine() {
  const auto x = di(0, 96000);
  Rig rig;
  // La dimensione dei blocchi non cambia il suono, nemmeno muovendo una manopola.
  Audio first;
  for (const int block : {64, 17, 480}) {
    rig.engine.reset();
    rig.engine.setParameter(P::AmpGain, 5);
    rig.engine.reset();
    Audio l(x.size()), r(x.size());
    const auto feed = [&](size_t from, size_t to) {
      for (size_t i = from; i < to; i += static_cast<size_t>(block))
        rig.engine.process(&x[i], &l[i], &r[i], static_cast<int>(std::min<size_t>(static_cast<size_t>(block), to - i)));
    };
    feed(0, 48000);
    rig.engine.setParameter(P::AmpGain, 8);
    feed(48000, x.size());
    if (first.empty()) first = l;
    else CHECK_BELOW(errorDb(l, first), -100);
  }
  // Ritardo: con tutto acceso tranne il pitch, un impulso esce subito.
  for (const double fs : {44100.0, 48000.0, 96000.0}) {
    Rig quick(fs);
    for (const auto p : {P::GreenOn, P::EqOn, P::ChorusOn, P::DelayOn}) quick.engine.setParameter(p, 1);
    quick.engine.setParameter(P::GateOn, 0);
    const auto quiet = quick.run(Audio(4800, 0.f)).first;
    quick.engine.reset();
    Audio pulse(4800, 0.f);
    pulse[960] = 0.5f;
    const auto y = quick.run(pulse).first;
    double top = 0;
    for (size_t i = 960; i < 2400; ++i) top = std::max(top, static_cast<double>(std::abs(y[i] - quiet[i])));
    size_t t = 0;
    while (std::abs(y[t] - quiet[t]) < 0.1 * top) ++t;
    const double latencyMs = (static_cast<double>(t) - 960) / fs * 1000;
    std::printf("  a %g Hz:", fs);
    CHECK_BELOW(latencyMs, fs == 48000 ? 1 : 2);
  }
  // Interruttori e cambi: nessun click. Il salto tra due campioni non deve superare quello
  // che c'è già nel suono.
  const auto jump = [](const Audio& y, size_t a, size_t b) {
    float m = 0;
    for (size_t i = std::max<size_t>(a, 2); i < b; ++i) m = std::max(m, std::abs(y[i] - 2 * y[i - 1] + y[i - 2]));
    return m;
  };
  rig.engine.setParameter(P::DelayTime, 60);
  const auto tonal = sine(110, 48000, 96000, 0.05);
  for (const auto& [id, to] : std::vector<std::pair<P, float>>{{P::AmpOn, 0}, {P::CabOn, 0}, {P::GreenOn, 1}, {P::EqOn, 1},
           {P::ChorusOn, 1}, {P::DelayOn, 1}, {P::ReverbOn, 1}, {P::ReverbOn, 0}, {P::DropOn, 1}, {P::BendOn, 1}, {P::SystemBypass, 1},
           {P::SystemLight, 1}, {P::AmpModel, 2}, {P::AmpModel, 0}, {P::CabModel, 0}, {P::CabCondOn, 1}, {P::OutputLevel, -44}}) {
    const float old = rig.engine.parameter(id);
    if (id == P::ReverbOn) rig.engine.setParameter(id, 1 - to);
    rig.engine.reset();
    Audio y(tonal.size()), r(tonal.size());
    rig.engine.process(tonal.data(), y.data(), r.data(), 48000);
    rig.engine.setParameter(id, to);
    rig.engine.process(&tonal[48000], &y[48000], &r[48000], 48000);
    const float steady = std::max(jump(y, 24000, 47990), jump(y, 72000, 96000));
    const float at = jump(y, 47990, 52000);
    if (at > 1.6f * steady + 1e-3f) std::printf("  %s: salto %.4f, normale %.4f\n", std::string(paramInfo(id).id).c_str(), static_cast<double>(at), static_cast<double>(steady));
    CHECK(at <= 1.6f * steady + 1e-3f);
    rig.engine.setParameter(id, old);
  }
  // Il gate chiude il silenzio, l'uscita non supera mai 0 dBFS e non escono valori strani.
  rig.engine.setParameter(P::ReverbOn, 0);
  rig.engine.setParameter(P::GateThreshold, -60);
  rig.engine.reset();
  Audio hiss(192000);
  std::mt19937 g(3);
  std::normal_distribution<float> noise(0, 1e-4f);
  for (auto& v : hiss) v = noise(g);
  const auto silent = rig.run(hiss).first;
  CHECK_BELOW(db(rms(silent, 144000)), -90);
  rig.engine.setParameter(P::InputLevel, 24);
  rig.engine.setParameter(P::AmpMaster, 10);
  for (int i = 0; i < kParamCount; ++i)
    if (paramInfo(static_cast<P>(i)).type == ParamType::Bool && paramInfo(static_cast<P>(i)).inPreset) rig.engine.setParameter(static_cast<P>(i), 1);
  const auto loud = rig.run(x);
  bool sane = true;
  for (const auto& c : {loud.first, loud.second})
    for (const float v : c) sane &= std::isfinite(v) && std::abs(v) <= 0.8913f;
  CHECK(sane);
  // Senza IR dell'utente suona la cassa consigliata; caricandola mentre suona, cambia.
  Rig user;
  user.engine.setParameter(P::ReverbOn, 0);
  const auto with = user.run(x).first;
  user.engine.setParameter(P::CabModel, 3);
  user.engine.reset();
  CHECK_BELOW(errorDb(user.run(x).first, with), -100);
  user.engine.loadCab(Cab::User, {1.f}, 48000);
  for (int i = 0; i < 20; ++i) {
    user.run(di(0, 512));
    user.engine.loadCab(Cab::User, {1.f, 0.5f}, 48000);
  }
  CHECK(user.engine.hasCab(Cab::User));
}

void params() {
  for (int i = 0; i < kParamCount; ++i) {
    const auto id = static_cast<P>(i);
    const auto& p = paramInfo(id);
    CHECK(findParam(p.id) == id);
    CHECK(sanitize(id, p.def) == p.def);
    CHECK(sanitize(id, 1e9f) == p.max && sanitize(id, -1e9f) == p.min);
    CHECK(sanitize(id, NAN) == p.def);
    if (p.type != ParamType::Choice) CHECK(std::abs(fromNormalized(id, toNormalized(id, p.def)) - p.def) < 1e-3f * (p.max - p.min));
  }
  CHECK(findParam("amp.boh") == P::Count);
  CHECK(choiceName(P::AmpModel, 2) == "eclipse" && choiceValue(P::CabModel, "user") == 3 && choiceValue(P::CabModel, "x") == -1);

  // Link tra ampli e cassa.
  Engine e;
  Controller c(e);
  c.setParameter(P::AmpModel, 2);
  CHECK(c.parameter(P::CabModel) == 2 && c.parameter(P::CabCondOn) == 1 && c.parameter(P::CabDynOn) == 0);
  c.setParameter(P::CabDynPosition, 8);  // modifica a mano: resta con Eclipse
  c.setParameter(P::AmpModel, 0);
  CHECK(c.parameter(P::CabModel) == 0 && c.parameter(P::CabDynDistance) == 10);
  c.setParameter(P::AmpModel, 2);
  CHECK(c.parameter(P::CabDynPosition) == 8);
  const auto saved = c.saveSettings();
  Controller again(e);
  CHECK(again.loadSettings(saved) && !again.loadSettings("{}"));
  CHECK(again.loadSettings(R"({"format":"guitamp-settings","version":1})")); // il primo nome del progetto
  CHECK(again.loadSettings(saved));
  again.setParameter(P::AmpModel, 0);
  again.setParameter(P::AmpModel, 2);
  CHECK(again.parameter(P::CabDynPosition) == 8);
  // Un preset riparte da zero, ma se la sua cassa è diversa la si ritrova tornando al suo ampli.
  Preset plain, own;
  plain.set(P::AmpModel, 2);
  c.setParameter(P::CabDynPosition, 8);
  c.applyPreset(plain);
  c.setParameter(P::AmpModel, 0);
  c.setParameter(P::AmpModel, 2);
  CHECK(c.parameter(P::CabModel) == plain.value(P::CabModel) && c.parameter(P::CabDynPosition) == plain.value(P::CabDynPosition));
  own.set(P::AmpModel, 0);
  own.set(P::CabModel, 2);
  c.applyPreset(own);
  c.setParameter(P::AmpModel, 2);
  CHECK(c.parameter(P::CabCondOn) == 1);
  c.setParameter(P::AmpModel, 0);
  CHECK(c.parameter(P::CabModel) == 2);
  c.setParameter(P::AmpModel, 2);
  c.setParameter(P::CabLink, 0);
  c.setParameter(P::AmpModel, 1);
  CHECK(c.parameter(P::CabModel) == 2);
  c.setParameter(P::CabCondOn, 0);  // l'ultimo microfono acceso non si può togliere
  CHECK(c.parameter(P::CabDynOn) == 1);
}

double top(const Audio& x) {
  float p = 0;
  for (const float v : x) p = std::max(p, std::abs(v));
  return p;
}

// La protezione finale abbassa il volume, non distorce: 9 dB oltre il tetto, un tono resta un tono.
void limiter() {
  for (const double f : {41.2, 110., 1000.}) {
    Rig rig;
    for (const P p : {P::GateOn, P::AmpOn, P::CabOn, P::EqOn, P::ReverbOn}) rig.engine.setParameter(p, 0);
    rig.engine.setParameter(P::InputLevel, 24);
    rig.engine.reset();
    const auto y = rig.run(sine(f, 48000, 96000, 0.9)).first;
    CHECK(top(y) <= 0.8913f && top(y) > 0.88f);
    // Quanto resta togliendo il tono, dopo il primo mezzo secondo.
    double s = 0, c = 0, e = 0;
    const size_t from = 24000, n = 72000;
    for (size_t i = from; i < from + n; ++i) {
      const double a = 2 * 3.14159265358979323846 * f * static_cast<double>(i) / 48000;
      s += y[i] * std::sin(a) * 2 / static_cast<double>(n);
      c += y[i] * std::cos(a) * 2 / static_cast<double>(n);
    }
    for (size_t i = from; i < from + n; ++i) {
      const double a = 2 * 3.14159265358979323846 * f * static_cast<double>(i) / 48000;
      const double d = y[i] - s * std::sin(a) - c * std::cos(a);
      e += d * d / static_cast<double>(n);
    }
    CHECK_BELOW(10 * std::log10(e / ((s * s + c * c) / 2)), -50);
  }
}

void presets() {
  const auto all = factory();
  CHECK(all.size() == 14);
  Rig rig;
  const auto x = di(0, 96000);
  for (const auto& [name, p] : all) {
    CHECK(!p.name.empty() && p.unknown.empty());
    rig.controller.applyPreset(p);
    // Salva, ricarica, confronta: valori identici.
    Preset back;
    CHECK(Preset::parse(rig.controller.currentPreset(p.name).dump(), back).empty());
    CHECK(back.values == p.values);
    // I volumi restano vicini: niente salti cambiando preset.
    rig.engine.reset();
    const double level = db(rms(rig.run(x).first, 24000));
    std::printf("  %-28s %.1f dB RMS\n", p.name.c_str(), level);
    CHECK(level > -26 && level < -14);
    // Con una chitarra che entra forte (-6 dBFS) resta margine prima della protezione finale.
    auto hot = x;
    for (float& v : hot) v *= 2;
    rig.engine.reset();
    const auto [l, r] = rig.run(hot);
    CHECK_BELOW(db(std::max(top(l), top(r))), -4);
  }
  // Mancanti, sconosciuti, fuori intervallo, del tipo sbagliato.
  Preset p;
  CHECK(Preset::parse(R"({"format":"tale-preset","version":1,"name":"Prova \u00e8 \"si\"","params":
      {"amp.gain":99,"amp.bass":"alto","amp.model":"eclipse","futuro.x":{"a":[1,2.5]},"system.light":true}})", p).empty());
  CHECK(p.value(P::AmpGain) == 10 && p.value(P::AmpBass) == 5 && p.value(P::AmpModel) == 2 && p.value(P::SystemLight) == 0);
  Preset q;
  CHECK(Preset::parse(p.dump(), q).empty());
  CHECK(q.name == p.name && q.unknown.size() == 1 && q.unknown == p.unknown);
  for (const char* bad : {"", "{", "[]", "{\"format\":\"altro\"}", "{\"format\":\"tale-preset\"}",
                          "{\"format\":\"tale-preset\",\"version\":2}", "{\"format\":\"tale-preset\",\"version\":1,}"})
    CHECK(!Preset::parse(bad, q).empty());
  // I file di quando il progetto si chiamava GuitAmp si aprono, e si salvano con il nome nuovo.
  Preset old;
  CHECK(Preset::parse(R"({"format":"guitamp-preset","version":1,"name":"Vecchio","params":{"amp.gain":7}})", old).empty());
  CHECK(old.name == "Vecchio" && old.value(P::AmpGain) == 7 && old.dump().find("\"tale-preset\"") != std::string::npos);
  // Un preset batte il link.
  p.set(P::CabModel, 0);
  rig.controller.applyPreset(p);
  CHECK(rig.controller.parameter(P::CabModel) == 0);
  // IR dell'utente: il preset la riconosce dall'impronta, e la segnala se manca.
  const auto ir = file("assets/ir/mesa.wav");
  CHECK(sha256(ir.data(), ir.size()) == "50656f74a3f67aed28ff01912d0eb8bb66f3b8b769f7b56f6fbce04dd2096182");
  CHECK(rig.controller.loadUserIr("mia.wav", ir.data(), ir.size(), true).empty());
  const auto mine = rig.controller.currentPreset("Con la mia IR");
  Rig other;
  CHECK(other.controller.applyPreset(mine) == mine.irSha256 && other.controller.parameter(P::CabModel) == 2);
  CHECK(!other.controller.loadUserIr("rotto.wav", ir.data(), 20, false).empty());
  CHECK(other.controller.loadUserIr("mia.wav", ir.data(), ir.size(), false).empty());
  CHECK(other.controller.missingIr().empty() && other.controller.parameter(P::CabModel) == 3);
}

void midi() {
  Engine e;
  Controller c(e);
  double now = 0;
  const auto cc = [&](int n, int v, int ch = 0) {
    const std::uint8_t m[] = {static_cast<std::uint8_t>(0xB0 | ch), static_cast<std::uint8_t>(n), static_cast<std::uint8_t>(v)};
    c.midi(m, 3, now);
  };
  cc(104, 127, 5);
  CHECK(c.parameter(P::GreenOn) == 1);
  cc(104, 0);
  CHECK(c.parameter(P::GreenOn) == 0);
  for (const auto& [v, amp] : std::map<int, int>{{0, 0}, {42, 0}, {43, 1}, {85, 1}, {86, 2}, {127, 2}}) {
    cc(14, v);
    CHECK(c.parameter(P::AmpModel) == static_cast<float>(amp));
  }
  CHECK(c.parameter(P::CabModel) == 2);  // il link vale anche via MIDI
  cc(11, 127);
  CHECK(c.parameter(P::BendPosition) == 100);
  // La manopola fisica non fa saltare il valore: lo riprende quando lo raggiunge.
  cc(20, 10);
  CHECK(c.parameter(P::AmpGain) == 5);
  cc(20, 40);
  CHECK(c.parameter(P::AmpGain) == 5);
  cc(20, 70);
  CHECK(std::abs(c.parameter(P::AmpGain) - 5.51f) < 0.01f);
  c.setParameter(P::AmpGain, 1);
  cc(20, 72);
  CHECK(c.parameter(P::AmpGain) == 1);
  cc(20, 5);
  CHECK(c.parameter(P::AmpGain) < 0.5f);
  // Tap tempo, preset, assegnazione.
  for (const double t : {1000., 1500., 2000.}) {
    now = t;
    cc(113, 127);
    cc(113, 0);
  }
  CHECK(std::abs(c.parameter(P::DelayTime) - 500) < 0.01f);
  std::vector<Preset> list(3);
  list[1].set(P::AmpGain, 9);
  c.setPresetList(list);
  const std::uint8_t pc[] = {0xC3, 1};
  c.midi(pc, 2, 0);
  CHECK(c.presetIndex() == 1 && c.parameter(P::AmpGain) == 9);
  cc(116, 127), cc(116, 0), cc(116, 127);
  CHECK(c.presetIndex() == 0);
  cc(115, 0), cc(115, 127);
  CHECK(c.presetIndex() == 2);
  CHECK(c.learn("wizard.on") && !c.learn("non.esiste"));
  cc(104, 127, 2);
  CHECK(c.parameter(P::WizardOn) == 1 && c.parameter(P::GreenOn) == 0 && c.learning().empty());
  auto map = c.midiMap();
  map.back().mode = MidiMode::Toggle;
  map.push_back({50, -1, "amp.bass", MidiMode::Relative, 0, 1});
  map.push_back({51, -1, "amp.treble", MidiMode::Direct, 1, 0});
  c.setMidiMap(map);
  Controller d(e);
  CHECK(d.loadSettings(c.saveSettings()) && d.midiMap().size() == map.size());
  cc(104, 127, 2), cc(104, 0, 2);
  CHECK(c.parameter(P::WizardOn) == 0);
  cc(50, 127), cc(50, 127), cc(50, 1);
  CHECK(std::abs(c.parameter(P::AmpBass) - (5 - 10 / 127.f)) < 0.001f);
  cc(51, 127);
  CHECK(c.parameter(P::AmpTreble) == 0);
  // Messaggi rotti: nessun effetto.
  const std::uint8_t bad[] = {0xB0, 200, 255};
  c.midi(bad, 3, 0), c.midi(bad, 1, 0), c.midi(pc, 1, 0);
}

// Tempo di calcolo della catena completa, a blocchi da 64.
void load() {
  Rig rig;
  const auto x = di(0, 192000);
  for (int i = 0; i < kParamCount; ++i)
    if (paramInfo(static_cast<P>(i)).type == ParamType::Bool && paramInfo(static_cast<P>(i)).inPreset) rig.engine.setParameter(static_cast<P>(i), 1);
  rig.engine.setParameter(P::BendPosition, 40);
  for (const bool light : {false, true}) {
    rig.engine.setParameter(P::SystemLight, light ? 1.f : 0.f);
    // Le macchine dei test automatici sono lente e condivise: il limite è largo e, se un altro lavoro ruba
    // tempo, si misura di nuovo. Un motore davvero lento resta sopra il limite tutte le volte.
    double percent = 1e9;
    for (int tries = 0; tries < 5 && percent >= 60; ++tries) {
      rig.engine.reset();
      const auto t0 = std::chrono::steady_clock::now();
      rig.run(x);
      percent = std::min(percent, std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() / 4 * 100);
    }
    std::printf("  qualità %s, tutto acceso:", light ? "leggera" : "completa");
    CHECK_BELOW(percent, 60);
  }
}

}  // namespace

int main(int argc, char** argv) {
  const std::map<std::string, std::function<void()>> groups = {
      {"drives", drives}, {"amps", amps},     {"cab", cab},         {"pitch", pitch}, {"gate", gate}, {"effects", effects},
      {"engine", engine}, {"limiter", limiter}, {"params", params}, {"presets", presets}, {"midi", midi},   {"load", load}};
  if (argc < 3 || !groups.count(argv[1])) return 2;
  repo = argv[2];
  groups.at(argv[1])();
  std::printf(failures ? "%d controlli falliti\n" : "tutto a posto\n", failures);
  return failures ? 1 : 0;
}
