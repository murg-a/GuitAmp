#include "guitamp/Controller.h"

#include <algorithm>
#include <cmath>

#include "Json.h"
#include "Sha256.h"
#include "Wav.h"

namespace guitamp {
namespace {

using P = ParamId;

constexpr const char* kModeNames[] = {"pickup", "direct", "switch", "toggle", "relative", "relative64"};

bool isCabParam(P id) {
  return std::find(CabSetup::kParams.begin(), CabSetup::kParams.end(), id) != CabSetup::kParams.end();
}

}  // namespace

const CabSetup& recommendedCab(Amp amp) {
  // Cassa, poi per ogni microfono: acceso, posizione, distanza in cm. Infine il bilanciamento.
  // Un microfono solo: il secondo si aggiunge a mano. Lagoon e Vulcan sono come nel prototipo.
  // Eclipse usa il condensatore, messo dove il timbro resta entro 1 dB dal dinamico fino a 7 kHz.
  static constexpr CabSetup kSetups[] = {
      {{0, 1, 2.5f, 10, 0, 3, 15, 35}},   // Lagoon
      {{1, 1, 3, 7, 0, 0.5f, 18, 35}},    // Vulcan
      {{2, 0, 3, 4, 1, 2, 8, 35}},        // Eclipse
  };
  return kSetups[static_cast<size_t>(amp)];
}

Controller::Controller(Engine& engine) : engine_(engine) { setMidiMap(defaultMidiMap()); }

CabSetup Controller::cabNow() const {
  CabSetup s{};
  for (size_t i = 0; i < s.values.size(); ++i) s.values[i] = parameter(CabSetup::kParams[i]);
  return s;
}

void Controller::applyCab(const CabSetup& s) {
  for (size_t i = 0; i < s.values.size(); ++i) engine_.setParameter(CabSetup::kParams[i], s.values[i]);
}

void Controller::setParameter(P id, float value) {
  if (id >= P::Count) return;
  const float before = parameter(id);
  engine_.setParameter(id, value);
  const float after = parameter(id);
  const bool link = parameter(P::CabLink) >= 0.5f;

  if (id == P::AmpModel && after != before && link) {
    const auto& mine = edited_[static_cast<size_t>(amp())];
    applyCab(mine ? *mine : recommendedCab(amp()));
  } else if (isCabParam(id)) {
    // Almeno un microfono resta sempre acceso: spegnendo l'ultimo si accende l'altro.
    if (id == P::CabDynOn && after < 0.5f) {
      if (parameter(P::CabCondOn) < 0.5f) engine_.setParameter(P::CabCondOn, 1);
    } else if (id == P::CabCondOn && after < 0.5f) {
      if (parameter(P::CabDynOn) < 0.5f) engine_.setParameter(P::CabDynOn, 1);
    }
    if (link && after != before) edited_[static_cast<size_t>(amp())] = cabNow();
  }
}

void Controller::restoreRecommendedCab() {
  edited_[static_cast<size_t>(amp())].reset();
  applyCab(recommendedCab(amp()));
}

// ---------- Preset ----------

std::string Controller::applyPreset(const Preset& p) {
  // I valori del preset vincono sempre sul link: deve suonare come è stato salvato.
  for (int i = 0; i < kParamCount; ++i) {
    const auto id = static_cast<P>(i);
    if (paramInfo(id).inPreset) engine_.setParameter(id, p.value(id));
  }
  unknown_ = p.unknown;
  missingIr_.clear();
  if (p.value(P::CabModel) == static_cast<float>(Cab::User) && (irSha_.empty() || irSha_ != p.irSha256)) {
    missingIr_ = p.irSha256;
    missingName_ = p.irName;
    engine_.setParameter(P::CabModel, recommendedCab(amp()).values[0]);
  }
  // Un preset è un punto di partenza pulito: le modifiche fatte prima non lo seguono, e provando
  // un altro ampli si ritrova poi la cassa del preset.
  for (auto& e : edited_) e.reset();
  const CabSetup now = cabNow();
  if (now.values != recommendedCab(amp()).values) edited_[static_cast<size_t>(amp())] = now;
  return missingIr_;
}

Preset Controller::currentPreset(std::string name, std::string author) const {
  Preset p;
  p.name = std::move(name);
  p.author = std::move(author);
  for (int i = 0; i < kParamCount; ++i) p.set(static_cast<P>(i), parameter(static_cast<P>(i)));
  p.unknown = unknown_;
  p.irName = irName_;
  p.irSha256 = irSha_;
  return p;
}

void Controller::setPresetList(std::vector<Preset> list) {
  list_ = std::move(list);
  index_ = -1;
}

bool Controller::selectPreset(int i) {
  if (i < 0 || i >= static_cast<int>(list_.size())) return false;
  index_ = i;
  applyPreset(list_[static_cast<size_t>(i)]);
  return true;
}

std::string Controller::loadUserIr(std::string name, const std::uint8_t* data, std::size_t size, bool select) {
  Wav wav;
  if (!readWav(data, size, wav)) return "il file non è un .wav leggibile";
  const size_t most = static_cast<size_t>(wav.sampleRate);
  if (wav.samples.size() > most) wav.samples.resize(most);
  if (std::all_of(wav.samples.begin(), wav.samples.end(), [](float v) { return v == 0; })) return "la IR è vuota";
  engine_.loadCab(Cab::User, wav.samples, wav.sampleRate);
  irName_ = std::move(name);
  irSha_ = sha256(data, size);
  if (irSha_ == missingIr_) {
    missingIr_.clear();
    engine_.setParameter(P::CabModel, static_cast<float>(Cab::User));
    edited_[static_cast<size_t>(amp())] = cabNow();
  } else if (select) {
    setParameter(P::CabModel, static_cast<float>(Cab::User));
  }
  return {};
}

// ---------- MIDI ----------

void Controller::setMidiMap(std::vector<MidiBinding> map) {
  map.erase(std::remove_if(map.begin(), map.end(),
                           [](const auto& b) { return b.cc < 0 || b.cc > 127 || !validMidiTarget(b.target); }),
            map.end());
  map_ = std::move(map);
  knobs_.assign(map_.size(), {});
}

bool Controller::learn(std::string target) {
  if (!validMidiTarget(target)) return false;
  learning_ = std::move(target);
  return true;
}

void Controller::midi(const std::uint8_t* m, std::size_t size, double timeMs) {
  if (size < 2 || m[1] > 127) return;
  const int kind = m[0] & 0xF0, channel = m[0] & 0x0F;
  if (kind == 0xC0) selectPreset(m[1]);
  else if (kind == 0xB0 && size >= 3 && m[2] <= 127) controlChange(channel, m[1], m[2], timeMs);
}

void Controller::controlChange(int channel, int cc, int value, double timeMs) {
  if (!learning_.empty()) {
    auto map = map_;
    // Il controllo cambia padrone, e il comando ha una sola assegnazione.
    map.erase(std::remove_if(map.begin(), map.end(),
                             [&](const auto& b) {
                               return b.target == learning_ || (b.cc == cc && (b.channel < 0 || b.channel == channel));
                             }),
              map.end());
    map.push_back({cc, channel, learning_, defaultMidiMode(learning_), 0, 1});
    setMidiMap(std::move(map));
    learning_.clear();
  }
  for (size_t i = 0; i < map_.size(); ++i) {
    const auto& b = map_[i];
    if (b.cc != cc || (b.channel >= 0 && b.channel != channel)) continue;
    auto& k = knobs_[i];
    const int before = k.last;
    k.last = value;
    const bool pressed = value >= 64 && before < 64;

    const P id = findParam(b.target);
    if (id == P::Count) {
      if (!pressed) continue;
      if (b.target == kActionTap) tap(timeMs);
      else {
        const int n = static_cast<int>(list_.size());
        if (n == 0) continue;
        const int step = b.target == kActionNext ? 1 : -1;
        selectPreset(index_ < 0 ? (step > 0 ? 0 : n - 1) : (index_ + step + n) % n);
      }
      continue;
    }

    const float now = parameter(id);
    // Le scelte dividono i 128 valori in parti uguali; le manopole arrivano fino in fondo.
    const float steps = paramInfo(id).type == ParamType::Choice ? 128.f : 127.f;
    const auto at = [&](int v) { return fromNormalized(id, b.min + (b.max - b.min) * static_cast<float>(v) / steps); };
    switch (b.mode) {
      case MidiMode::Toggle:
        if (pressed) setParameter(id, now >= 0.5f ? 0.f : 1.f);
        break;
      case MidiMode::Switch:
        setParameter(id, (value >= 64) != (b.min > b.max) ? 1.f : 0.f);
        break;
      case MidiMode::Direct:
        setParameter(id, at(value));
        break;
      case MidiMode::Relative:
      case MidiMode::Relative64: {
        const int step = b.mode == MidiMode::Relative ? (value < 64 ? value : value - 128) : value - 64;
        const auto& info = paramInfo(id);
        if (info.type == ParamType::Float)
          setParameter(id, fromNormalized(id, toNormalized(id, now) + (b.max - b.min) * static_cast<float>(step) / 127));
        else setParameter(id, now + static_cast<float>(step));
        break;
      }
      case MidiMode::Pickup: {
        // Se il valore è cambiato altrove (preset, mouse), la manopola va ripresa.
        if (k.engaged && now != k.written) k.engaged = false;
        if (!k.engaged) {
          const float target = toNormalized(id, now), pos = toNormalized(id, at(value));
          const float prev = before >= 0 ? toNormalized(id, at(before)) : pos;
          const bool crossed = (prev - target) * (pos - target) <= 0;
          k.engaged = crossed || std::abs(pos - target) <= 1.5f / 127;
        }
        if (k.engaged) {
          setParameter(id, at(value));
          k.written = parameter(id);
        }
        break;
      }
    }
  }
}

void Controller::tap(double t) {
  // Una pausa lunga ricomincia il conto.
  if (!taps_.empty() && (t - taps_.back() > 2000 || t <= taps_.back())) taps_.clear();
  taps_.push_back(t);
  if (taps_.size() > 5) taps_.erase(taps_.begin());
  if (taps_.size() >= 2)
    setParameter(P::DelayTime, static_cast<float>((taps_.back() - taps_.front()) / static_cast<double>(taps_.size() - 1)));
}

// ---------- Impostazioni ----------

std::string Controller::saveSettings() const {
  Json root = Json::object(), map = Json::array(), cabs = Json::object();
  root.set("format", Json("guitamp-settings"));
  root.set("version", Json(1.0));
  for (const auto& b : map_) {
    Json j = Json::object();
    j.set("cc", Json(static_cast<double>(b.cc)));
    j.set("channel", Json(static_cast<double>(b.channel)));
    j.set("target", Json(b.target));
    j.set("mode", Json(kModeNames[static_cast<int>(b.mode)]));
    j.set("min", Json(static_cast<double>(b.min)));
    j.set("max", Json(static_cast<double>(b.max)));
    map.push(std::move(j));
  }
  for (size_t a = 0; a < edited_.size(); ++a) {
    if (!edited_[a]) continue;
    Json j = Json::object();
    for (size_t i = 0; i < CabSetup::kParams.size(); ++i) {
      const P id = CabSetup::kParams[i];
      const float v = edited_[a]->values[i];
      j.set(paramInfo(id).id, id == P::CabModel ? Json(std::string(choiceName(id, static_cast<int>(v))))
                                                : Json(static_cast<double>(v)));
    }
    cabs.set(choiceName(P::AmpModel, static_cast<int>(a)), std::move(j));
  }
  root.set("midi", std::move(map));
  root.set("cabs", std::move(cabs));
  return root.dump();
}

bool Controller::loadSettings(std::string_view text) {
  Json root;
  if (!Json::parse(text, root) || root["format"].string() != "guitamp-settings") return false;
  if (root["midi"].isArray()) {
    std::vector<MidiBinding> map;
    for (const auto& j : root["midi"].items()) {
      MidiBinding b;
      b.cc = static_cast<int>(j["cc"].number(-1));
      b.channel = std::clamp(static_cast<int>(j["channel"].number(-1)), -1, 15);
      b.target = j["target"].string();
      b.mode = defaultMidiMode(b.target);
      for (int m = 0; m < 6; ++m)
        if (j["mode"].string() == kModeNames[m]) b.mode = static_cast<MidiMode>(m);
      b.min = std::clamp(static_cast<float>(j["min"].number(0)), 0.f, 1.f);
      b.max = std::clamp(static_cast<float>(j["max"].number(1)), 0.f, 1.f);
      map.push_back(std::move(b));
    }
    setMidiMap(std::move(map));
  }
  for (size_t a = 0; a < edited_.size(); ++a) {
    const Json* j = root["cabs"].find(choiceName(P::AmpModel, static_cast<int>(a)));
    edited_[a].reset();
    if (!j) continue;
    CabSetup s = recommendedCab(static_cast<Amp>(a));
    for (size_t i = 0; i < CabSetup::kParams.size(); ++i) {
      const P id = CabSetup::kParams[i];
      const Json& v = (*j)[paramInfo(id).id];
      if (v.isNumber()) s.values[i] = sanitize(id, static_cast<float>(v.number()));
      else if (v.isString() && choiceValue(id, v.string()) >= 0) s.values[i] = static_cast<float>(choiceValue(id, v.string()));
    }
    edited_[a] = s;
  }
  return true;
}

}  // namespace guitamp
