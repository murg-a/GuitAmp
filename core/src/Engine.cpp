#include "guitamp/Engine.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>

#include "Json.h"
#include "dsp/Convolver.h"
#include "dsp/Drives.h"
#include "dsp/Effects.h"
#include "dsp/Gate.h"
#include "dsp/NamAmp.h"
#include "dsp/PitchShifter.h"
#include "dsp/Resampler.h"
#include "dsp/Tuner.h"

#if defined(__SSE2__) || defined(_M_X64)
#include <immintrin.h>
#endif

namespace guitamp {
namespace {

using P = ParamId;
using dsp::dbToGain;

// Il motore lavora sempre a blocchi di 32 campioni allineati al proprio contatore. Così il
// suono non cambia con la dimensione dei blocchi della scheda audio.
constexpr int kBlock = dsp::NamAmp::kMaxBlock;
constexpr double kSmoothing = 0.006;  // s: un valore nuovo arriva in circa 15–20 ms
constexpr double kSwitch = 0.015;     // s: dissolvenza degli interruttori
constexpr int kCabs = static_cast<int>(Cab::Count);

// Volume senza ampli: porta la DI di prova allo stesso livello che ha con l'ampli e Master a 5.
constexpr double kAmpBypassDb = -3.5;
// Senza cassa il suono è molto più forte e aspro: stessa correzione del prototipo.
constexpr double kCabBypassGain = 0.25;
// L'ultima protezione. Quando il segnale supera il tetto abbassa il volume di tutti e due i
// canali e lo riporta su con calma: chi esagera con Master o Output sente un suono che non cresce
// più, non un'altra distorsione. Agisce all'istante, quindi non aggiunge ritardo.
class Limiter {
public:
  static constexpr float kCeiling = 0.89125094f;  // -1 dBFS
  void prepare(double fs) {
    hold_ = static_cast<int>(0.030 * fs);  // più di un periodo del Mi basso: il volume non trema
    release_ = static_cast<float>(1 - std::exp(-1 / (0.150 * fs)));
    level_ = kCeiling;
    left_ = 0;
  }
  float gain(float l, float r) {
    const float peak = std::max(std::abs(l), std::abs(r));
    if (peak >= level_) {
      level_ = peak;
      left_ = hold_;
    } else if (peak > 0.97f * level_) {
      left_ = hold_;  // quasi alla stessa altezza: è la stessa nota, il volume resta fermo
    } else if (left_ > 0) {
      --left_;
    } else {
      level_ += release_ * (std::max(peak, kCeiling) - level_);
    }
    return level_ > kCeiling ? kCeiling / level_ : 1;
  }

private:
  float level_ = kCeiling, release_ = 1;
  int hold_ = 0, left_ = 0;
};

// I numeri denormali rallentano molto il processore durante il silenzio.
class FlushDenormals {
public:
#if defined(__SSE2__) || defined(_M_X64)
  FlushDenormals() : old_(_mm_getcsr()) { _mm_setcsr(old_ | 0x8040); }
  ~FlushDenormals() { _mm_setcsr(old_); }

private:
  unsigned old_;
#elif defined(__aarch64__) && !defined(_MSC_VER)
  FlushDenormals() {
    __asm__ volatile("mrs %0, fpcr" : "=r"(old_));
    __asm__ volatile("msr fpcr, %0" : : "r"(old_ | (1ull << 24)));
  }
  ~FlushDenormals() { __asm__ volatile("msr fpcr, %0" : : "r"(old_)); }

private:
  unsigned long long old_;
#else
  FlushDenormals() {}
#endif
};

struct RawIr {
  std::vector<float> samples;
  double rate = 0;
};

std::unique_ptr<dsp::ImpulseResponse> makeIr(const RawIr& raw, double fs) {
  auto ir = dsp::Resampler::offline(raw.samples, raw.rate, fs);
  // Il silenzio prima del suono è solo ritardo: fino a mezzo millesimo di secondo nelle IR incluse.
  float top = 0;
  for (const float v : ir) top = std::max(top, std::abs(v));
  const auto first = std::find_if(ir.begin(), ir.end(), [top](float v) { return std::abs(v) > 0.01f * top; });
  if (first - ir.begin() > 8) ir.erase(ir.begin(), first - 8);
  if (ir.size() > static_cast<size_t>(fs)) ir.resize(static_cast<size_t>(fs));
  // Energia unitaria a 48 kHz: cambiando cassa, o frequenza della scheda, il volume resta simile.
  double e = 0;
  for (const float v : ir) e += static_cast<double>(v) * v;
  const float g = e > 0 ? static_cast<float>(std::sqrt(48000 / fs / e)) : 0;
  for (float& v : ir) v *= g;
  return std::make_unique<dsp::ImpulseResponse>(ir);
}

}  // namespace

struct Engine::Impl {
  std::array<std::atomic<float>, kParamCount> target;
  std::array<float, kParamCount> value{};  // valori ammorbiditi, solo thread audio
  bool snap = true;

  double fs = 48000;
  double smoothing = 1;
  int phase = 0;  // campioni già elaborati nel blocco interno in corso

  dsp::PitchShifter bend, drop;
  dsp::Drives drives;
  dsp::Gate gate;
  dsp::NamAmp amp;
  dsp::ToneStack tone;
  dsp::Convolver cab;
  dsp::Mic dyn{false}, cond{true};
  dsp::GraphicEq eq;
  dsp::Chorus chorus;
  dsp::Delay delay;
  dsp::Plate plate;
  dsp::Tuner tuner;
  Limiter limiter;

  dsp::Ramp inLevel, bendDry, bendWet, ampGain, master, dynGain, condGain, outLevel;
  double dynTo = 1, condTo = 0;
  dsp::Fader bendOn, dropOn, ampOn, cabOn, eqOn, chorusOn, delayOn, reverbOn, bypass, mute;

  // Casse. L'audio legge published; inUse dice al thread di controllo cosa non può cancellare.
  std::array<RawIr, kCabs> raw;
  std::array<std::atomic<const dsp::ImpulseResponse*>, kCabs> published{};
  std::vector<std::unique_ptr<dsp::ImpulseResponse>> irs;
  std::array<std::atomic<const dsp::ImpulseResponse*>, 3> inUse{};

  std::atomic<float> inPeak{0}, outPeakL{0}, outPeakR{0}, tunerHz{0};
  std::atomic<bool> gateOpen{true};
  std::atomic<float> latency{0};
  double pitchDelay = 0;

  float v(P p) const { return value[static_cast<size_t>(index(p))]; }
  bool on(P p) const { return v(p) >= 0.5f; }

  void smooth();
  void configure();
  void updateCab();
  void block(const float* in, float* l, float* r, int n);
  static void peak(std::atomic<float>& meter, float p) {
    if (p > meter.load(std::memory_order_relaxed)) meter.store(p, std::memory_order_relaxed);
  }
};

Engine::Engine() : d_(std::make_unique<Impl>()) {
  for (int i = 0; i < kParamCount; ++i)
    d_->target[static_cast<size_t>(i)] = paramInfo(static_cast<ParamId>(i)).def;
  prepare(48000);
}
Engine::~Engine() = default;

std::string Engine::loadAmp(Amp amp, std::string_view nam) {
  Json root;
  if (!Json::parse(nam, root)) return "the .nam file is not valid JSON";
  std::vector<float> full, lite;
  // Un modello A2 contiene la rete leggera e quella completa: si riconoscono dal numero di pesi.
  for (const auto& sub : root["config"]["submodels"].items()) {
    const auto& model = sub["model"];
    if (model["sample_rate"].number(48000) != 48000) return "the model is not at 48 kHz";
    std::vector<float> w;
    for (const auto& x : model["weights"].items()) w.push_back(static_cast<float>(x.number()));
    if (w.size() == 12146) full = std::move(w);
    else if (w.size() == 1871) lite = std::move(w);
  }
  if (full.empty() || lite.empty()) return "a NAM A2 model with both qualities is needed";
  if (!d_->amp.setWeights(static_cast<int>(amp), full, lite)) return "the model weights are not valid";
  return {};
}

void Engine::loadCab(Cab cab, const std::vector<float>& ir, double sampleRate) {
  auto& d = *d_;
  const auto c = static_cast<size_t>(cab);
  d.raw[c] = {ir, sampleRate};
  d.irs.push_back(makeIr(d.raw[c], d.fs));
  d.published[c].store(d.irs.back().get());
  // Libera le IR che non servono più a nessuno.
  d.irs.erase(std::remove_if(d.irs.begin(), d.irs.end(),
                             [&](const auto& p) {
                               for (auto& x : d.published)
                                 if (x.load() == p.get()) return false;
                               for (auto& x : d.inUse)
                                 if (x.load() == p.get()) return false;
                               return true;
                             }),
              d.irs.end());
}

bool Engine::hasCab(Cab cab) const { return d_->published[static_cast<size_t>(cab)].load() != nullptr; }

void Engine::prepare(double sampleRate) {
  auto& d = *d_;
  const bool changed = sampleRate != d.fs;
  d.fs = sampleRate;
  d.smoothing = 1 - std::exp(-kBlock / (kSmoothing * sampleRate));
  d.bend.prepare(sampleRate);
  d.drop.prepare(sampleRate);
  d.drives.prepare(sampleRate);
  d.gate.prepare(sampleRate);
  d.amp.prepare(sampleRate);
  d.tone.prepare(sampleRate);
  d.cab.prepare(static_cast<int>(sampleRate));
  d.dyn.prepare(sampleRate);
  d.cond.prepare(sampleRate);
  d.eq.prepare(sampleRate);
  d.chorus.prepare(sampleRate);
  d.delay.prepare(sampleRate);
  d.plate.prepare(sampleRate);
  d.tuner.prepare(sampleRate);
  d.limiter.prepare(sampleRate);
  for (auto* f : {&d.bendOn, &d.dropOn, &d.ampOn, &d.cabOn, &d.eqOn, &d.chorusOn, &d.delayOn, &d.reverbOn, &d.bypass, &d.mute})
    f->prepare(sampleRate, kSwitch);
  if (changed) {
    for (size_t c = 0; c < kCabs; ++c) {
      if (d.raw[c].samples.empty()) continue;
      d.irs.push_back(makeIr(d.raw[c], sampleRate));
      d.published[c].store(d.irs.back().get());
    }
  }
  for (auto& p : d.inUse) p.store(nullptr);
  d.snap = true;
  d.phase = 0;
}

void Engine::reset() { prepare(d_->fs); }

void Engine::setParameter(ParamId id, float value) {
  if (id >= ParamId::Count) return;
  d_->target[static_cast<size_t>(index(id))].store(sanitize(id, value), std::memory_order_relaxed);
}
float Engine::parameter(ParamId id) const {
  return id < ParamId::Count ? d_->target[static_cast<size_t>(index(id))].load(std::memory_order_relaxed) : 0;
}

Meters Engine::meters() {
  auto& d = *d_;
  return {d.inPeak.exchange(0), d.outPeakL.exchange(0), d.outPeakR.exchange(0), d.gateOpen.load(), d.tunerHz.load()};
}
double Engine::latencySamples() const { return d_->latency.load(); }

void Engine::process(const float* in, float* outL, float* outR, int frames) {
  const FlushDenormals guard;
  auto& d = *d_;
  while (frames > 0) {
    if (d.phase == 0) {
      d.smooth();
      d.configure();
    }
    const int n = std::min(frames, kBlock - d.phase);
    d.block(in, outL, outR, n);
    d.phase = (d.phase + n) % kBlock;
    in += n;
    outL += n;
    outR += n;
    frames -= n;
  }
}

void Engine::Impl::smooth() {
  for (int i = 0; i < kParamCount; ++i) {
    const auto k = static_cast<size_t>(i);
    const auto& info = paramInfo(static_cast<P>(i));
    const float t = target[k].load(std::memory_order_relaxed);
    const float gap = t - value[k];
    if (snap || info.type != ParamType::Float || std::abs(gap) < 1e-4f * (info.max - info.min)) value[k] = t;
    else value[k] += static_cast<float>(smoothing) * gap;
  }
}

void Engine::Impl::updateCab() {
  if (cab.fading()) return;
  inUse[1].store(nullptr);
  auto c = static_cast<size_t>(v(P::CabModel));
  // Senza la IR dell'utente si usa la cassa consigliata per l'ampli.
  if (!published[c].load()) c = static_cast<size_t>(v(P::AmpModel));
  const auto* ir = published[c].load();
  if (ir == cab.current()) return;
  // Prima si dichiara l'uso, poi si ricontrolla: se nel frattempo è cambiata, si riprova al
  // prossimo blocco.
  inUse[2].store(ir);
  if (published[c].load() != ir) return;
  inUse[1].store(cab.current());
  inUse[0].store(ir);
  inUse[2].store(nullptr);
  cab.setIr(ir, cabOn.idle() ? 0 : static_cast<int>(0.030 * fs));
}

void Engine::Impl::configure() {
  const auto fade = [this](dsp::Fader& f, bool state) {
    if (snap) f.snap(state);
    else f.set(state);
  };
  // Accendendo un blocco che era spento del tutto, si riparte senza residui di prima.
  const auto wake = [&](dsp::Fader& f, bool state, auto& unit) {
    if (state && f.idle()) unit.reset();
    fade(f, state);
  };

  wake(bendOn, on(P::BendOn), bend);
  const double up = v(P::BendPosition) / 100 * v(P::BendRange);
  bend.setRatio(std::pow(2.0, up / 12));
  const int semitones = static_cast<int>(v(P::DropSemitones));
  wake(dropOn, on(P::DropOn) && semitones > 0, drop);
  // A zero semitoni il pedale si spegne in dissolvenza, tenendo intanto l'ultima trasposizione.
  if (semitones > 0) drop.setRatio(std::pow(2.0, -semitones / 12.0));

  drives.set({{on(P::GreenOn), on(P::BlueOn), on(P::ChainsawOn), on(P::WizardOn)},
              {v(P::GreenDrive), v(P::GreenTone), v(P::GreenLevel)},
              {v(P::BlueGain), v(P::BlueTone), v(P::BlueVolume)},
              {v(P::WizardSustain), v(P::WizardTone), v(P::WizardVolume)},
              {v(P::ChainsawLow), v(P::ChainsawHigh), v(P::ChainsawDist), v(P::ChainsawTight), v(P::ChainsawLevel)}});
  gate.set(on(P::GateOn), v(P::GateThreshold));

  if (on(P::AmpOn) && ampOn.idle()) {
    amp.reset();
    tone.reset();
  }
  fade(ampOn, on(P::AmpOn));
  if (!ampOn.idle()) amp.select(static_cast<int>(v(P::AmpModel)), on(P::SystemLight));
  tone.set(v(P::AmpBass), v(P::AmpMiddle), v(P::AmpTreble), v(P::AmpPresence));

  if (on(P::CabOn) && cabOn.idle()) {
    cab.reset();
    dyn.reset();
    cond.reset();
  }
  fade(cabOn, on(P::CabOn));
  updateCab();
  dyn.set(v(P::CabDynPosition), v(P::CabDynDistance));
  cond.set(v(P::CabCondPosition), v(P::CabCondDistance));
  // Accensione, spegnimento e bilanciamento dei microfoni si muovono con la stessa
  // gradualità. Se sono spenti entrambi, resta il dinamico.
  const bool c = on(P::CabCondOn), d = on(P::CabDynOn) || !c;
  const double mix = v(P::CabBlend) / 100, k = snap ? 1 : smoothing;
  dynTo += k * ((c ? (d ? 1 - mix : 0) : 1) - dynTo);
  condTo += k * ((c ? (d ? mix : 1) : 0) - condTo);

  wake(eqOn, on(P::EqOn), eq);
  eq.set({v(P::Eq80), v(P::Eq160), v(P::Eq320), v(P::Eq640), v(P::Eq1250), v(P::Eq2500), v(P::Eq5000), v(P::Eq10000)});
  fade(chorusOn, on(P::ChorusOn));
  chorus.set(v(P::ChorusRate), v(P::ChorusDepth) / 100, v(P::ChorusMix) / 100);
  wake(delayOn, on(P::DelayOn), delay);
  delay.set(v(P::DelayTime), v(P::DelayRepeats) / 100, v(P::DelayMix) / 100);
  wake(reverbOn, on(P::ReverbOn), plate);
  plate.set(v(P::ReverbDecay), v(P::ReverbTone), v(P::ReverbMix) / 100);

  if (on(P::TunerOn) && mute.idle()) tuner.reset();
  fade(mute, on(P::TunerOn));
  fade(bypass, on(P::SystemBypass));

  if (snap) {
    inLevel.snap(dbToGain(v(P::InputLevel)));
    bendDry.snap(1 - v(P::BendMix) / 100);
    bendWet.snap(v(P::BendMix) / 100);
  }
  // Il ritardo dei pitch va su e giù di continuo: chi lo mostra vuole la media dell'ultimo secondo.
  const double pitch = (dropOn.idle() ? 0 : drop.delay()) + (bendOn.idle() ? 0 : bend.delay());
  if (snap || pitch == 0 || pitchDelay == 0) pitchDelay = pitch;
  pitchDelay += (pitch - pitchDelay) * kBlock / fs;
  latency.store(static_cast<float>(pitchDelay + (ampOn.idle() ? 0 : amp.latencySamples())), std::memory_order_relaxed);
}

void Engine::Impl::block(const float* in, float* l, float* r, int n) {
  float key[kBlock], x[kBlock], a[kBlock], b[kBlock];
  std::copy_n(in, n, key);
  std::copy_n(in, n, x);
  float p = 0;
  for (int i = 0; i < n; ++i) p = std::max(p, std::abs(key[i]));
  peak(inPeak, p);

  // Mescola il segnale elaborato (a) con quello diretto (x) seguendo l'interruttore.
  const auto blend = [&](dsp::Fader& f) {
    for (int i = 0; i < n; ++i) x[i] += f.next() * (a[i] - x[i]);
  };
  const auto ramp = [&](dsp::Ramp& g, float* s, double to) {
    if (snap) g.snap(to);
    g.apply(s, n, to, kBlock - phase);
  };

  if (!mute.idle()) tuner.process(key, n);
  tunerHz.store(mute.idle() ? 0 : static_cast<float>(tuner.frequency()), std::memory_order_relaxed);

  ramp(inLevel, x, dbToGain(v(P::InputLevel)));

  if (!bendOn.idle()) {
    bend.process(x, a, n);
    std::copy_n(x, n, b);
    ramp(bendWet, a, v(P::BendMix) / 100);
    ramp(bendDry, b, 1 - v(P::BendMix) / 100);
    for (int i = 0; i < n; ++i) a[i] += b[i];
    blend(bendOn);
  }
  if (!dropOn.idle()) {
    drop.process(x, a, n);
    blend(dropOn);
  }
  drives.process(x, n);
  gate.process(key, x, n);
  gateOpen.store(gate.open(), std::memory_order_relaxed);

  // Ampli: senza, il segnale passa a volume compensato.
  if (!ampOn.settled() || ampOn.idle()) {
    const float g = static_cast<float>(dbToGain(kAmpBypassDb));
    for (int i = 0; i < n; ++i) b[i] = x[i] * g;
  }
  if (!ampOn.idle()) {
    ramp(ampGain, x, dbToGain((v(P::AmpGain) - 5) * 3.6));
    amp.process(x, a, n);
    tone.process(a, n);
    const float m = v(P::AmpMaster);
    // Sotto 0,5 la corsa scende fino al muto senza gradini.
    ramp(master, a, dbToGain((m - 7) * 4 - 4) * std::min(1.0, m / 0.5));
    if (ampOn.settled()) std::copy_n(a, n, x);
    else
      for (int i = 0; i < n; ++i) x[i] = b[i] + ampOn.next() * (a[i] - b[i]);
  } else {
    std::copy_n(b, n, x);
  }

  // Cassa e microfoni.
  if (!cabOn.idle()) {
    float ir[kBlock];
    cab.process(x, ir, n);
    dyn.process(ir, a, n);
    cond.process(ir, b, n);
    ramp(dynGain, a, dynTo);
    ramp(condGain, b, condTo);
    for (int i = 0; i < n; ++i) {
      const float dry = x[i] * static_cast<float>(kCabBypassGain);
      x[i] = dry + cabOn.next() * (a[i] + b[i] - dry);
    }
  } else {
    for (int i = 0; i < n; ++i) x[i] *= static_cast<float>(kCabBypassGain);
  }

  if (!eqOn.idle()) {
    std::copy_n(x, n, a);
    eq.process(a, n);
    blend(eqOn);
  }

  // Da qui in poi il segnale è stereo.
  float y[kBlock];
  std::copy_n(x, n, y);
  const auto stereo = [&](dsp::Fader& f, auto& unit) {
    if (f.idle()) return;
    std::copy_n(x, n, a);
    std::copy_n(y, n, b);
    unit.process(a, b, n);
    for (int i = 0; i < n; ++i) {
      const float g = f.next();
      x[i] += g * (a[i] - x[i]);
      y[i] += g * (b[i] - y[i]);
    }
  };
  if (chorusOn.idle()) chorus.feed(x, n);
  stereo(chorusOn, chorus);
  stereo(delayOn, delay);
  stereo(reverbOn, plate);

  const float out = v(P::OutputLevel);
  // Gli ultimi 4 dB della corsa portano al muto.
  const double to = dbToGain(out) * std::min(1.0, (out + 44) / 4.0);
  if (snap) outLevel.snap(to);
  const double from = outLevel.value(), step = outLevel.step(to, kBlock - phase);
  float pl = 0, pr = 0;
  for (int i = 0; i < n; ++i) {
    const float s = static_cast<float>(from + step * (i + 1));
    const float by = bypass.next(), quiet = 1 - mute.next();
    x[i] = quiet * (x[i] * s + by * (key[i] - x[i] * s));
    y[i] = quiet * (y[i] * s + by * (key[i] - y[i] * s));
    const float g = limiter.gain(x[i], y[i]);
    // Il taglio toglie solo l'arrotondamento dell'ultima cifra.
    x[i] = std::clamp(x[i] * g, -Limiter::kCeiling, Limiter::kCeiling);
    y[i] = std::clamp(y[i] * g, -Limiter::kCeiling, Limiter::kCeiling);
    pl = std::max(pl, std::abs(x[i]));
    pr = std::max(pr, std::abs(y[i]));
  }
  outLevel.snap(from + step * n);
  std::copy_n(x, n, l);
  std::copy_n(y, n, r);
  peak(outPeakL, pl);
  peak(outPeakR, pr);
  snap = false;
}

}  // namespace guitamp
