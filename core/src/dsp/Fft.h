// Trasformata di Fourier di segnali reali, con le parti reale e immaginaria separate.
#pragma once
#include <vector>

namespace guitamp::dsp {

class RealFft {
public:
  explicit RealFft(int size);  // potenza di 2, almeno 4
  int size() const { return 2 * h_; }
  int bins() const { return h_ + 1; }
  void forward(const float* x, float* re, float* im);
  void inverse(const float* re, const float* im, float* x);  // già normalizzata

private:
  void transform(float* re, float* im) const;
  int h_;
  std::vector<int> rev_;
  std::vector<float> cs_, sn_;  // rotazioni degli stadi, in sequenza
  std::vector<float> pc_, ps_;  // rotazioni per separare i due mezzi segnali
  std::vector<float> wr_, wi_;
};

}  // namespace guitamp::dsp
