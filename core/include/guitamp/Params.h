// Elenco unico dei parametri: è il contratto tra core, interfacce, preset e MIDI.
// La descrizione di ognuno è in docs/TECNICO.md, sezione 4.
#pragma once
#include <string_view>

namespace guitamp {

// L'ordine può cambiare tra una versione e l'altra. Quello che resta stabile è
// l'identificativo testuale (ParamInfo::id): è quello che va salvato nei file.
enum class ParamId : int {
  InputLevel,
  BendOn, BendPosition, BendRange, BendMix,
  DropOn, DropSemitones,
  GateOn, GateThreshold,
  GreenOn, GreenDrive, GreenTone, GreenLevel,
  BlueOn, BlueGain, BlueTone, BlueVolume,
  ChainsawOn, ChainsawLow, ChainsawHigh, ChainsawDist, ChainsawTight, ChainsawLevel,
  WizardOn, WizardSustain, WizardTone, WizardVolume,
  AmpOn, AmpModel, AmpGain, AmpBass, AmpMiddle, AmpTreble, AmpPresence, AmpMaster,
  CabOn, CabModel, CabLink,
  CabDynOn, CabDynPosition, CabDynDistance,
  CabCondOn, CabCondPosition, CabCondDistance,
  CabBlend,
  EqOn, Eq80, Eq160, Eq320, Eq640, Eq1250, Eq2500, Eq5000, Eq10000,
  ChorusOn, ChorusRate, ChorusDepth, ChorusMix,
  DelayOn, DelayTime, DelayRepeats, DelayMix,
  ReverbOn, ReverbDecay, ReverbTone, ReverbMix,
  OutputLevel,
  // Fuori dai preset: dipendono dal computer o dal momento.
  SystemBypass, SystemLight, TunerOn,
  Count
};

inline constexpr int kParamCount = static_cast<int>(ParamId::Count);
constexpr int index(ParamId id) { return static_cast<int>(id); }

enum class ParamType { Bool, Choice, Int, Float };
enum class ParamScale { Linear, Log };

struct ParamInfo {
  ParamId param;
  std::string_view id;
  ParamType type;
  float min, max, def;
  std::string_view unit;     // "", "dB", "%", "Hz", "ms", "s", "cm", "st"
  std::string_view choices;  // per Choice: nomi separati da virgola
  ParamScale scale;
  bool inPreset;
};

const ParamInfo& paramInfo(ParamId id);
// Restituisce ParamId::Count se l'identificativo non esiste.
ParamId findParam(std::string_view id);

// Riporta il valore nell'intervallo; interi, scelte e interruttori vengono arrotondati.
float sanitize(ParamId id, float value);

// Corsa 0..1 di una manopola, con la scala del parametro (lineare o logaritmica).
float toNormalized(ParamId id, float value);
float fromNormalized(ParamId id, float normalized);

// Nome della scelta (per esempio "vulcan") e viceversa; -1 se il nome non esiste.
std::string_view choiceName(ParamId id, int value);
int choiceValue(ParamId id, std::string_view name);

enum class Amp : int { Lagoon, Vulcan, Eclipse, Count };
enum class Cab : int { Eminence, Celestion, Mesa, User, Count };

}  // namespace guitamp
