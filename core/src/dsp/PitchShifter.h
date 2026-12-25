// Trasposizione a bassa latenza nel dominio del tempo, per Drop Tune e pitch a pedale.
//
// Una testina legge una linea di ritardo a velocità diversa da quella di scrittura. Quando
// il ritardo esce dalla finestra utile la testina salta, in dissolvenza, in un punto in cui
// l'onda è quasi identica (correlazione). Tre accorgimenti fanno la differenza:
//  - il salto non aspetta il limite: avviene prima, se trova un punto quasi perfetto;
//  - la dissolvenza tiene conto della somiglianza dei due tratti, quindi il volume non cala;
//  - su una pennata nuova, scendendo di tono, la testina torna subito vicino al presente, un
//    attimo prima del colpo di plettro: l'attacco si sente intero e quasi senza ritardo.
#pragma once
#include <vector>

namespace guitamp::dsp {

class PitchShifter {
public:
  struct Tuning {
    double minLagMs = 2.0;      // salto più corto
    double maxLagMs = 26.0;     // salto più lungo: contiene due periodi del Mi basso
    // Scendendo molto i salti diventano fitti e si sentono come una risonanza. Con una corsa
    // più lunga sono meno, e trovano punti più simili; in cambio cresce il ritardo.
    double deepLagMs = 38.0;    // salto più lungo da 7 semitoni in giù
    double windowMs = 16.0;     // tratto confrontato
    double fadeMs = 12.0;       // dissolvenza tra le testine
    double attackFadeMs = 2.0;  // dissolvenza su una pennata nuova
    // Dove atterra la testina su una pennata nuova. Il minimo copre il tempo che serve per
    // riconoscerla: più vicino al presente, l'inizio del colpo andrebbe perso.
    double attackMinMs = 1.5;
    double attackMaxMs = 3.0;
  };

  PitchShifter() = default;
  explicit PitchShifter(const Tuning& t) : tuning_(t) {}

  void prepare(double sampleRate);
  void reset();
  // Rapporto tra frequenza in uscita e in ingresso, da 0,5 a 2. A 1 esatto il segnale torna
  // al ritardo minimo.
  void setRatio(double ratio);
  void process(const float* in, float* out, int frames);

  // Ritardo attuale della testina, in campioni.
  double delay() const { return delay_; }

private:
  float read(double delay) const;
  void search();
  bool detectAttack(double x);
  void jumpToAttack();
  void startFade(double newDelay, double correlation, int length);
  double fullRateCorrelation(double base, double candidate) const;

  Tuning tuning_;
  double fs_ = 48000;
  double ratio_ = 1;

  std::vector<float> buf_;
  int mask_ = 0;
  int w_ = 0;
  double delay_ = 0;

  bool fading_ = false;
  double oldDelay_ = 0;
  double rho_ = 1;
  int fadePos_ = 0;
  int fadeLen_ = 1;

  // Copia decimata, usata solo per cercare i punti di salto.
  int dec_ = 8;
  std::vector<float> low_;
  int lowMask_ = 0;
  int lowW_ = 0;
  int decPhase_ = 0;
  double lp1_ = 0, lp2_ = 0, lpA_ = 0;

  int minLag_ = 0, maxLag_ = 0, baseLag_ = 0, deepLag_ = 0, window_ = 0, fade_ = 0, attackFade_ = 0;
  int attackMin_ = 0, attackMax_ = 0;
  int searchEvery_ = 0, searchPhase_ = 0;

  // Rilevatore di pennate: volume, ed energia degli acuti veloce e lenta.
  double fast_ = 0, slow_ = 0, fastA_ = 0, fastR_ = 0, slowA_ = 0;
  double hp1_ = 0, hp2_ = 0, hpA_ = 0;
  double pickFast_ = 0, pickSlow_ = 0, pickFastA_ = 0, pickSlowA_ = 0;
  int holdoff_ = 0;
};

}  // namespace guitamp::dsp
