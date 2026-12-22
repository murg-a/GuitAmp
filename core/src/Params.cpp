#include "guitamp/Params.h"

#include <algorithm>
#include <array>
#include <cmath>

namespace guitamp {
namespace {

using P = ParamId;
constexpr auto Lin = ParamScale::Linear;
constexpr auto Log = ParamScale::Log;

constexpr ParamInfo onOff(P p, std::string_view id, bool def, bool preset = true) {
  return {p, id, ParamType::Bool, 0, 1, def ? 1.f : 0.f, "", "", Lin, preset};
}
constexpr ParamInfo knob(P p, std::string_view id, float def) {
  return {p, id, ParamType::Float, 0, 10, def, "", "", Lin, true};
}
constexpr ParamInfo range(P p, std::string_view id, float lo, float hi, float def,
                          std::string_view unit, ParamScale s = Lin) {
  return {p, id, ParamType::Float, lo, hi, def, unit, "", s, true};
}
constexpr ParamInfo whole(P p, std::string_view id, float lo, float hi, float def, std::string_view unit) {
  return {p, id, ParamType::Int, lo, hi, def, unit, "", Lin, true};
}
constexpr ParamInfo choice(P p, std::string_view id, float last, float def, std::string_view names) {
  return {p, id, ParamType::Choice, 0, last, def, "", names, Lin, true};
}

constexpr std::array<ParamInfo, kParamCount> kParams = {{
    range(P::InputLevel, "input.level", -12, 24, 0, "dB"),
    onOff(P::BendOn, "bend.on", false),
    range(P::BendPosition, "bend.position", 0, 100, 0, "%"),
    whole(P::BendRange, "bend.range", 1, 12, 12, "st"),
    range(P::BendMix, "bend.mix", 0, 100, 100, "%"),
    onOff(P::DropOn, "drop.on", false),
    whole(P::DropSemitones, "drop.semitones", 0, 12, 2, "st"),
    onOff(P::GateOn, "gate.on", true),
    range(P::GateThreshold, "gate.threshold", -100, -20, -72, "dB"),
    onOff(P::GreenOn, "green.on", false),
    knob(P::GreenDrive, "green.drive", 5),
    knob(P::GreenTone, "green.tone", 5),
    knob(P::GreenLevel, "green.level", 5),
    onOff(P::BlueOn, "blue.on", false),
    knob(P::BlueGain, "blue.gain", 4),
    knob(P::BlueTone, "blue.tone", 5),
    knob(P::BlueVolume, "blue.volume", 5),
    onOff(P::ChainsawOn, "chainsaw.on", false),
    knob(P::ChainsawLow, "chainsaw.low", 7),
    knob(P::ChainsawHigh, "chainsaw.high", 7),
    knob(P::ChainsawDist, "chainsaw.dist", 6),
    knob(P::ChainsawTight, "chainsaw.tight", 0),
    knob(P::ChainsawLevel, "chainsaw.level", 5),
    onOff(P::WizardOn, "wizard.on", false),
    knob(P::WizardSustain, "wizard.sustain", 6),
    knob(P::WizardTone, "wizard.tone", 5),
    knob(P::WizardVolume, "wizard.volume", 5),
    onOff(P::AmpOn, "amp.on", true),
    choice(P::AmpModel, "amp.model", 2, 1, "lagoon,vulcan,eclipse"),
    knob(P::AmpGain, "amp.gain", 5),
    knob(P::AmpBass, "amp.bass", 5),
    knob(P::AmpMiddle, "amp.middle", 5),
    knob(P::AmpTreble, "amp.treble", 5),
    knob(P::AmpPresence, "amp.presence", 5),
    knob(P::AmpMaster, "amp.master", 5),
    onOff(P::CabOn, "cab.on", true),
    choice(P::CabModel, "cab.model", 3, 1, "eminence,celestion,mesa,user"),
    onOff(P::CabLink, "cab.link", true),
    onOff(P::CabDynOn, "cab.dyn.on", true),
    knob(P::CabDynPosition, "cab.dyn.position", 4.5f),
    range(P::CabDynDistance, "cab.dyn.distance", 1, 31, 4, "cm"),
    onOff(P::CabCondOn, "cab.cond.on", true),
    knob(P::CabCondPosition, "cab.cond.position", 0.5f),
    range(P::CabCondDistance, "cab.cond.distance", 1, 31, 18, "cm"),
    range(P::CabBlend, "cab.blend", 0, 100, 35, "%"),
    onOff(P::EqOn, "eq.on", false),
    range(P::Eq80, "eq.80", -12, 12, 0, "dB"),
    range(P::Eq160, "eq.160", -12, 12, 0, "dB"),
    range(P::Eq320, "eq.320", -12, 12, 0, "dB"),
    range(P::Eq640, "eq.640", -12, 12, 0, "dB"),
    range(P::Eq1250, "eq.1250", -12, 12, 0, "dB"),
    range(P::Eq2500, "eq.2500", -12, 12, 0, "dB"),
    range(P::Eq5000, "eq.5000", -12, 12, 0, "dB"),
    range(P::Eq10000, "eq.10000", -12, 12, 0, "dB"),
    onOff(P::ChorusOn, "chorus.on", false),
    range(P::ChorusRate, "chorus.rate", 0.1f, 5, 0.8f, "Hz", Log),
    range(P::ChorusDepth, "chorus.depth", 0, 100, 50, "%"),
    range(P::ChorusMix, "chorus.mix", 0, 100, 40, "%"),
    onOff(P::DelayOn, "delay.on", false),
    range(P::DelayTime, "delay.time", 40, 1500, 350, "ms", Log),
    range(P::DelayRepeats, "delay.repeats", 0, 90, 30, "%"),
    range(P::DelayMix, "delay.mix", 0, 100, 25, "%"),
    onOff(P::ReverbOn, "reverb.on", true),
    range(P::ReverbDecay, "reverb.decay", 0.3f, 6, 1.8f, "s", Log),
    knob(P::ReverbTone, "reverb.tone", 5),
    range(P::ReverbMix, "reverb.mix", 0, 100, 15, "%"),
    range(P::OutputLevel, "output.level", -44, 6, 0, "dB"),
    onOff(P::SystemBypass, "system.bypass", false, false),
    onOff(P::SystemLight, "system.light", false, false),
    onOff(P::TunerOn, "tuner.on", false, false),
}};

constexpr bool inOrder() {
  for (int i = 0; i < kParamCount; ++i)
    if (index(kParams[static_cast<size_t>(i)].param) != i) return false;
  return true;
}
static_assert(inOrder(), "la tabella deve seguire l'ordine di ParamId");

}  // namespace

const ParamInfo& paramInfo(ParamId id) { return kParams[static_cast<size_t>(index(id))]; }

ParamId findParam(std::string_view id) {
  for (const auto& p : kParams)
    if (p.id == id) return p.param;
  return ParamId::Count;
}

float sanitize(ParamId id, float value) {
  const auto& p = paramInfo(id);
  if (!std::isfinite(value)) return p.def;
  if (p.type == ParamType::Bool) return value >= 0.5f ? 1.f : 0.f;
  if (p.type != ParamType::Float) value = std::round(value);
  return std::clamp(value, p.min, p.max);
}

float toNormalized(ParamId id, float value) {
  const auto& p = paramInfo(id);
  value = std::clamp(value, p.min, p.max);
  if (p.scale == ParamScale::Log) return std::log(value / p.min) / std::log(p.max / p.min);
  return (value - p.min) / (p.max - p.min);
}

float fromNormalized(ParamId id, float n) {
  const auto& p = paramInfo(id);
  n = std::clamp(n, 0.f, 1.f);
  if (p.scale == ParamScale::Log) return sanitize(id, p.min * std::pow(p.max / p.min, n));
  // Le scelte dividono la corsa in parti uguali: con tre ampli, 0–42, 43–85, 86–127.
  if (p.type == ParamType::Choice) return std::min(p.max, std::floor(n * (p.max + 1)));
  return sanitize(id, p.min + n * (p.max - p.min));
}

std::string_view choiceName(ParamId id, int value) {
  std::string_view rest = paramInfo(id).choices;
  for (; value > 0; --value) {
    const auto comma = rest.find(',');
    if (comma == std::string_view::npos) return {};
    rest.remove_prefix(comma + 1);
  }
  return rest.substr(0, rest.find(','));
}

int choiceValue(ParamId id, std::string_view name) {
  const auto& p = paramInfo(id);
  if (p.type != ParamType::Choice) return -1;
  for (int i = 0; i <= static_cast<int>(p.max); ++i)
    if (choiceName(id, i) == name) return i;
  return -1;
}

}  // namespace guitamp
