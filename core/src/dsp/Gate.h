// Noise gate con isteresi, tenuta e chiusura morbida. Ascolta la chitarra pulita (key) e
// taglia il segnale subito prima dell'ampli: toglie così anche il fruscio dei pedali.
#pragma once
#include <cmath>

#include "Filters.h"

namespace guitamp::dsp {

class Gate {
public:
  void prepare(double fs) {
    const auto coef = [fs](double s) { return std::exp(-1 / (s * fs)); };
    envA_ = coef(0.0005);
    envR_ = coef(0.03);
    openC_ = coef(0.001);
    closeC_ = coef(0.12);
    holdLen_ = static_cast<int>(std::lround(0.08 * fs));
    reset();
  }
  void reset() {
    env_ = 0;
    gain_ = 1;
    hold_ = 0;
    open_ = true;
  }
  void set(bool on, double thresholdDb) {
    on_ = on;
    openThr_ = dbToGain(thresholdDb);
  }
  void process(const float* key, float* x, int n) {
    const double closeThr = openThr_ * 0.5;  // 6 dB di isteresi: non sfarfalla
    for (int i = 0; i < n; ++i) {
      const double peak = std::abs(key[i]);
      const double c = peak > env_ ? envA_ : envR_;
      env_ = c * env_ + (1 - c) * peak + kAntiDenormal;
      if (!on_ || env_ > openThr_) {
        open_ = true;
        hold_ = holdLen_;
      } else if (env_ < closeThr) {
        if (hold_ > 0) --hold_;
        else open_ = false;
      }
      const double target = open_ ? 1 : 0, g = target > gain_ ? openC_ : closeC_;
      gain_ = g * gain_ + (1 - g) * target + kAntiDenormal;
      x[i] = static_cast<float>(x[i] * gain_);
    }
  }
  bool open() const { return open_; }

private:
  double envA_ = 0, envR_ = 0, openC_ = 0, closeC_ = 0, env_ = 0, gain_ = 1, openThr_ = 0;
  int holdLen_ = 0, hold_ = 0;
  bool on_ = true, open_ = true;
};

}  // namespace guitamp::dsp
