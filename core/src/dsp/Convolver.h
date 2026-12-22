// Convoluzione senza ritardo aggiunto: i primi 64 campioni della IR sono calcolati
// direttamente, i successivi con trasformate da 64 e poi da 1024 campioni.
#pragma once
#include <memory>
#include <vector>

#include "Fft.h"

namespace guitamp::dsp {

// Una IR pronta per l'uso. Si costruisce fuori dal thread audio e poi non cambia più.
class ImpulseResponse {
public:
  static constexpr int kHead = 64;
  static constexpr int kTail = 1024;
  explicit ImpulseResponse(const std::vector<float>& ir);

private:
  friend class Convolver;
  struct Stage {
    int parts = 0;
    std::vector<float> re, im;  // parts blocchi di bins() valori
  };
  static Stage build(const std::vector<float>& ir, int block, int from, int to);
  float head_[kHead] = {};  // al contrario: head_[kHead - 1] è il primo campione
  Stage mid_, tail_;
};

class Convolver {
public:
  Convolver();
  void prepare(int maxLength);
  void reset();
  // Dissolve verso una nuova IR. Va chiamata solo se !fading().
  void setIr(const ImpulseResponse* ir, int fadeSamples);
  const ImpulseResponse* current() const { return cur_; }
  const ImpulseResponse* previous() const { return old_; }
  bool fading() const { return fadeLeft_ > 0; }
  void process(const float* in, float* out, int n);

private:
  struct Stage {
    explicit Stage(int b) : block(b), fft(2 * b) {}
    int block;
    RealFft fft;
    int slots = 0, pos = 0;
    std::vector<float> re, im;  // spettri degli ultimi ingressi
    std::vector<float> time, sumRe, sumIm;
    std::vector<float> out[2];  // contributo del blocco in corso, IR nuova e vecchia
  };
  void push(Stage& s);
  void render(Stage& s, const ImpulseResponse::Stage& h, std::vector<float>& out);
  float headSum(const ImpulseResponse& ir) const;

  static constexpr int kHistory = 4096;
  std::vector<float> hist_;  // ingresso, scritto due volte per leggerlo senza giunture
  int w_ = 0;
  Stage mid_, tail_;
  const ImpulseResponse* cur_ = nullptr;
  const ImpulseResponse* old_ = nullptr;
  int fadeLeft_ = 0, fadeLen_ = 1;
};

}  // namespace guitamp::dsp
