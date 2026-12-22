// Conversione di frequenza in tempo reale e, per le IR, fuori linea.
#pragma once
#include <vector>

namespace guitamp::dsp {

// Sinc finestrata, interpolata tra 512 fasi. Mantiene un proprio ingresso in coda.
class Resampler {
public:
  void prepare(double from, double to, int maxInput);
  void reset();
  void push(const float* in, int n);
  // Produce al massimo maxOut campioni e restituisce quanti ne ha prodotti.
  int pull(float* out, int maxOut);
  // Ritardo in secondi.
  double latency() const { return static_cast<double>(half_ + extra_) / from_; }
  // Zeri iniziali in più: servono a chi deve estrarre sempre un numero fisso di campioni.
  void setExtraDelay(int samples) { extra_ = samples; }

  // Converte un segnale intero, senza ritardo.
  static std::vector<float> offline(const std::vector<float>& x, double from, double to);

private:
  static constexpr int kPhases = 512;
  double from_ = 1, step_ = 1, t_ = 0;
  int half_ = 0, taps_ = 0, extra_ = 0;
  std::vector<float> table_;
  std::vector<float> fifo_;
  int count_ = 0;
};

}  // namespace guitamp::dsp
