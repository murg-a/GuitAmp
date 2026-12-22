// I tre ampli: reti neurali NAM A2, complete o leggere, con cambio in dissolvenza.
// Le reti lavorano sempre a 48 kHz: a frequenze diverse il segnale viene convertito.
#pragma once
#include <array>
#include <memory>
#include <vector>

#include "Resampler.h"
#include "nam_a2full.h"
#include "nam_a2lite.h"

namespace guitamp::dsp {

struct NamWeights {
  nam_a2full_weights_t full;
  nam_a2lite_weights_t lite;
  bool loaded = false;
};

class NamAmp {
public:
  static constexpr int kAmps = 3;
  static constexpr int kMaxBlock = 32;

  NamAmp();
  // Non va chiamata mentre l'audio sta girando.
  bool setWeights(int amp, const std::vector<float>& full, const std::vector<float>& lite);
  bool loaded(int amp) const { return weights_[static_cast<size_t>(amp)].loaded; }

  void prepare(double sampleRate);
  void reset();
  void select(int amp, bool light);
  void process(const float* in, float* out, int n);  // n <= kMaxBlock
  double latencySamples() const;                     // alla frequenza della scheda

private:
  struct Slot {
    nam_a2full_state_t fullState;
    nam_a2lite_state_t liteState;
    nam_a2full_t full;
    nam_a2lite_t lite;
    int amp = -1;
    bool light = false;
  };
  void start(Slot& s, int amp, bool light);
  void run(Slot& s, const float* in, float* out, int n);
  void processAt48k(const float* in, float* out, int n);

  std::array<NamWeights, kAmps> weights_{};
  std::array<std::unique_ptr<Slot>, 2> slot_;
  int active_ = 0;
  int wantAmp_ = -1;
  bool wantLight_ = false;
  int fadeLeft_ = 0;

  double fs_ = 48000;
  bool convert_ = false;
  Resampler down_, up_;
  std::vector<float> a_, b_;
};

// Correzione di volume (dB) di ogni ampli, misurata con assets/di-reference.wav: porta
// l'uscita a -17 dB RMS con Gain a 5. Si ricalcola con "guitamp-render --measure".
double namTrimDb(int amp, bool light);

}  // namespace guitamp::dsp
