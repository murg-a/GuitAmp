// Noise gate con isteresi. Ascolta la chitarra pulita (key) e taglia il segnale subito prima
// dell'ampli: toglie così anche il fruscio dei pedali.
//
// La chiusura segue la mano: se le corde vengono fermate il livello crolla e il gate chiude
// di scatto; se la nota si spegne da sola chiude piano, e la coda non viene tagliata.
#pragma once
#include <algorithm>
#include <cmath>

#include "Filters.h"

namespace guitamp::dsp {

class Gate {
public:
  void prepare(double fs) {
    const auto coef = [fs](double s) { return std::exp(-1 / (s * fs)); };
    envA_ = coef(0.0005);
    envR_ = coef(0.004);
    openC_ = coef(0.0004);
    for (int i = 0; i <= kSpeeds; ++i) {
      closeC_[i] = coef(kSlowClose * std::pow(kFastClose / kSlowClose, static_cast<double>(i) / kSpeeds));
    }
    slotLen_ = std::max(1, static_cast<int>(std::lround(0.001 * fs)));
    slowC_ = std::exp(-slotLen_ / (0.08 * fs));
    reset();
  }
  void reset() {
    env_ = level_ = slow_ = 0;
    std::fill(slots_, slots_ + kSlots, 0.0);
    slot_ = slotPos_ = 0;
    slotSum_ = 0;
    gain_ = 1;
    quiet_ = speed_ = 0;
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
      measure(peak);
      if (!on_ || env_ > openThr_) {
        open_ = true;
        quiet_ = 0;
        speed_ = 0;
      } else if (level_ < closeThr) {
        // Una nota che si spegne ondeggia: prima di chiudere si aspetta di più.
        const int hold = kSteadyHoldMs + (kStopHoldMs - kSteadyHoldMs) * speed_ / kSpeeds;
        if (++quiet_ > hold * slotLen_) open_ = false;
      }
      const double target = open_ ? 1 : 0, g = target > gain_ ? openC_ : closeC_[speed_];
      gain_ = g * gain_ + (1 - g) * target + kAntiDenormal;
      x[i] = static_cast<float>(x[i] * gain_);
    }
  }
  bool open() const { return open_; }

private:
  // Livello medio degli ultimi 17 ms, un periodo del Si basso: non ondeggia con la nota, e
  // quando la nota finisce la dimentica subito.
  void measure(double peak) {
    slotSum_ += peak;
    if (++slotPos_ < slotLen_) return;
    slots_[slot_] = slotSum_ / slotLen_;
    slot_ = (slot_ + 1) % kSlots;
    slotSum_ = 0;
    slotPos_ = 0;
    double sum = 0;
    for (const double s : slots_) sum += s;
    level_ = kMeanToPeak * sum / kSlots + kAntiDenormal;
    slow_ = level_ > slow_ ? level_ : slowC_ * slow_ + (1 - slowC_) * level_;
    // Più il livello è crollato rispetto a poco fa, più la chiusura è rapida: da 3 a 12 dB.
    const double fall = std::log2(slow_ / level_) - 0.5;
    if (fall > 0) speed_ = std::max(speed_, std::min(kSpeeds, static_cast<int>(fall / 1.5 * kSpeeds)));
  }

  static constexpr double kSlowClose = 0.12, kFastClose = 0.006;  // secondi
  static constexpr int kSpeeds = 16;
  static constexpr int kSlots = 17;  // da un millisecondo
  static constexpr int kSteadyHoldMs = 80, kStopHoldMs = 10;
  static constexpr double kMeanToPeak = 1.9;

  double envA_ = 0, envR_ = 0, openC_ = 0, slowC_ = 0, closeC_[kSpeeds + 1] = {};
  double env_ = 0, level_ = 0, slow_ = 0, gain_ = 1, openThr_ = 0;
  double slots_[kSlots] = {}, slotSum_ = 0;
  int slotLen_ = 1, slotPos_ = 0, slot_ = 0, quiet_ = 0, speed_ = 0;
  bool on_ = true, open_ = true;
};

}  // namespace guitamp::dsp
