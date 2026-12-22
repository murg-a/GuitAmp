// Accordatore: riconosce una nota alla volta, dal Si basso di una sette corde in su.
#pragma once
#include <vector>

#include "Fft.h"
#include "Filters.h"

namespace guitamp::dsp {

class Tuner {
public:
  Tuner() : fft_(2 * kWindow) {}
  void prepare(double fs);
  void reset();
  void process(const float* x, int n);
  double frequency() const { return freq_; }  // Hz, 0 se non c'è una nota chiara

private:
  void analyze();
  static constexpr int kWindow = 2048;
  RealFft fft_;
  int dec_ = 4, phase_ = 0, w_ = 0, since_ = 0;
  double rate_ = 12000, freq_ = 0;
  Biquad lp1_, lp2_;
  std::vector<float> ring_, time_, re_, im_, corr_;
};

}  // namespace guitamp::dsp
