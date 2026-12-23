// Tutto quello che sta tra le mani e il motore: preset, link tra ampli e cassa, MIDI.
// Ogni interfaccia passa da qui, così si comporta allo stesso modo ovunque.
//
// Va usato da un thread alla volta, mai da quello audio nelle app native. Può girare mentre
// il motore suona.
#pragma once
#include <array>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "guitamp/Engine.h"
#include "guitamp/Midi.h"
#include "guitamp/Preset.h"

namespace guitamp {

// Cassa e microfoni abbinati a un ampli.
struct CabSetup {
  static constexpr std::array<ParamId, 8> kParams = {
      ParamId::CabModel,  ParamId::CabDynOn,        ParamId::CabDynPosition,  ParamId::CabDynDistance,
      ParamId::CabCondOn, ParamId::CabCondPosition, ParamId::CabCondDistance, ParamId::CabBlend};
  std::array<float, 8> values;
};
const CabSetup& recommendedCab(Amp amp);

class Controller {
public:
  explicit Controller(Engine& engine);

  // Un comando mosso a mano o via MIDI. Con il link acceso, cambiare ampli cambia la cassa.
  void setParameter(ParamId id, float value);
  float parameter(ParamId id) const { return engine_.parameter(id); }

  // Torna alla cassa di partenza: dimentica le modifiche alla cassa fatte per l'ampli attuale.
  void restoreRecommendedCab();

  // Preset. Caricarne uno dimentica le modifiche alle casse, quindi loadSettings va chiamata dopo.
  // applyPreset restituisce lo SHA-256 della IR che manca, o una stringa vuota: in
  // quel caso suona la cassa consigliata finché loadUserIr non riceve il file giusto.
  std::string applyPreset(const Preset& preset);
  Preset currentPreset(std::string name, std::string author = {}) const;
  void setPresetList(std::vector<Preset> list);
  const std::vector<Preset>& presetList() const { return list_; }
  bool selectPreset(int index);
  int presetIndex() const { return index_; }  // -1 se nessuno
  const std::string& missingIr() const { return missingIr_; }

  // Carica una IR .wav dell'utente e la seleziona, se il preset in uso la aspettava o se
  // select è vero. Restituisce una stringa vuota o l'errore.
  std::string loadUserIr(std::string name, const std::uint8_t* wav, std::size_t size, bool select);
  const std::string& userIrName() const { return irName_; }
  const std::string& userIrSha256() const { return irSha_; }

  // Un messaggio MIDI completo. timeMs serve solo al tap tempo.
  void midi(const std::uint8_t* message, std::size_t size, double timeMs);
  void tap(double timeMs);
  // Il prossimo comando mosso sul controller viene abbinato a target.
  bool learn(std::string target);
  void cancelLearn() { learning_.clear(); }
  const std::string& learning() const { return learning_; }
  const std::vector<MidiBinding>& midiMap() const { return map_; }
  void setMidiMap(std::vector<MidiBinding> map);

  // Mappa MIDI e casse abbinate agli ampli: dipendono dal computer, non dal preset.
  std::string saveSettings() const;
  bool loadSettings(std::string_view json);

private:
  struct KnobState {
    int last = -1;          // ultimo valore ricevuto, 0–127
    bool engaged = false;   // la manopola fisica ha raggiunto il valore
    float written = 0;      // ultimo valore scritto da qui
  };
  Amp amp() const { return static_cast<Amp>(static_cast<int>(parameter(ParamId::AmpModel))); }
  CabSetup cabNow() const;
  void applyCab(const CabSetup& s);
  void controlChange(int channel, int cc, int value, double timeMs);

  Engine& engine_;
  std::array<std::optional<CabSetup>, static_cast<std::size_t>(Amp::Count)> edited_;

  std::vector<Preset> list_;
  int index_ = -1;
  std::vector<std::pair<std::string, std::string>> unknown_;
  std::string irName_, irSha_, missingIr_, missingName_;

  std::vector<MidiBinding> map_;
  std::vector<KnobState> knobs_;
  std::string learning_;
  std::vector<double> taps_;
};

}  // namespace guitamp
