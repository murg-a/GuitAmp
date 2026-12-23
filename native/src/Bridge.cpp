#include "Bridge.h"

#include <juce_cryptography/juce_cryptography.h>

#include <stdexcept>

using juce::String;
using juce::var;

namespace {

[[noreturn]] void fail(const String& why) { throw std::runtime_error(why.toStdString()); }
void check(const char* error) {
  if (*error) fail(String::fromUTF8(error));
}
var object(std::initializer_list<std::pair<const char*, var>> items) {
  auto* o = new juce::DynamicObject();
  for (const auto& [k, v] : items) o->setProperty(k, v);
  return o;
}
juce::MemoryBlock decode(const var& base64) {
  juce::MemoryOutputStream out;
  if (!juce::Base64::convertFromBase64(out, base64.toString())) fail("dati non leggibili");
  return out.getMemoryBlock();
}
const char* utf8(const String& s) { return s.toRawUTF8(); }

// Scrive accanto e poi scambia: se il computer si spegne a metà, resta il file di prima.
void save(const juce::File& f, const void* data, size_t size) {
  if (!f.getParentDirectory().createDirectory() || !f.replaceWithData(data, size))
    fail("non riesco a scrivere " + f.getFullPathName());
}

}  // namespace

Bridge::Bridge(ReadAsset asset, juce::File folder) : folder_(std::move(folder)), scratch_(ga_create(48000)) {
  params_ = juce::JSON::parse(String::fromUTF8(ga_params(scratch_)));
  for (const auto& p : *params_.getArray()) ids_.add(p["id"].toString());

  const auto list = juce::JSON::parse(asset("assets/library.json").toString());
  // Il file di ogni ampli e di ogni cassa, nell'ordine in cui il motore li conosce.
  const auto load = [&](const char* kind, const char* id, auto&& give) {
    const auto choices = params_[ids_.indexOf(id)]["choices"];
    for (int i = 0; i < choices.size(); ++i) {
      const auto file = list[kind][juce::Identifier(choices[i].toString())].toString();
      if (file.isNotEmpty()) give(i, asset("assets/" + file));
      else if (choices[i] != "user") fail("in library.json manca " + choices[i].toString());
    }
  };
  audio_.withEngine([&](ga_engine* e) {
    load("amps", "amp.model", [&](int i, const juce::MemoryBlock& nam) {
      check(ga_load_amp(e, i, static_cast<const char*>(nam.getData()), static_cast<int>(nam.getSize())));
    });
    load("cabs", "cab.model", [&](int i, const juce::MemoryBlock& ir) {
      check(ga_load_cab(e, i, static_cast<const uint8_t*>(ir.getData()), static_cast<int>(ir.getSize())));
    });
  });
  const auto demo = asset("assets/di-reference.wav");
  audio_.setDemo(demo.getData(), demo.getSize());

  audio_.onMidi = [this] { dirty_ = true; };
  audio_.onDevices = [this] {
    emit("devices", {});
    if (const auto names = audio_.midiNames(); names.size() > 0) emit("midi", names);
  };
  audio_.onLost = [this](String why) {
    emit("lost", why.isEmpty() ? String::fromUTF8("La scheda audio è stata scollegata.") : why);
  };
  addEngineCalls();
  addHostCalls();
  addFileCalls();
  startTimerHz(30);
}

Bridge::~Bridge() {
  stopTimer();
  send = nullptr;
  ga_destroy(scratch_);
}

void Bridge::receive(const var& m) {
  auto reply = object({{"id", m["id"]}});
  const auto finish = [&](const char* key, const var& value) {
    reply.getDynamicObject()->setProperty(key, value);
    if (send) send(reply);
  };
  static const juce::Array<var> none;
  const auto* args = m["args"].getArray();
  const auto call = calls_.find(m["call"].toString());
  try {
    if (call == calls_.end()) fail("comando sconosciuto: " + m["call"].toString());
    const auto result = call->second(args ? *args : none);
    // Da spento non c'è fretta: l'interfaccia riceve lo stato nuovo prima della risposta.
    dirty_ = true;
    if (!audio_.isOn()) timerCallback();
    finish("result", result);
  } catch (const std::exception& e) {
    finish("error", String::fromUTF8(e.what()));
  }
}

void Bridge::emit(const String& event, const var& detail) {
  if (send) send(object({{"event", event}, {"detail", detail}}));
}

void Bridge::timerCallback() {
  if (!audio_.isOn() && !dirty_.exchange(false)) return;
  emit("state", state());
}

var Bridge::state() {
  juce::Array<var> values;
  float m[6] = {};
  String learning, missing;
  int preset = -1;
  audio_.withEngine([&](ga_engine* e) {
    std::vector<float> v(static_cast<size_t>(ids_.size()));
    ga_get_all(e, v.data());
    for (const float x : v) values.add(x);
    ga_meters(e, m);
    learning = String::fromUTF8(ga_learning(e));
    missing = String::fromUTF8(ga_missing_ir(e));
    preset = ga_list_index(e);
  });
  return object({{"values", values},       {"input", m[0]},           {"left", m[1]},
                 {"right", m[2]},          {"gateOpen", m[3] > 0},    {"tunerHz", m[4]},
                 {"latency", m[5]},        {"preset", preset},        {"learning", learning},
                 {"missingIr", missing},   {"channel", audio_.channel()}, {"xruns", audio_.xruns()},
                 {"load", audio_.load()}});
}

int Bridge::param(const var& id) const {
  const int i = ids_.indexOf(id.toString());
  if (i < 0) fail("parametro sconosciuto: " + id.toString());
  return i;
}

// ---------- Motore ----------

void Bridge::addEngineCalls() {
  const auto with = [this](auto f) {
    return [this, f](Args a) -> var { return audio_.withEngine([&](ga_engine* e) -> var { return f(e, a); }); };
  };
  calls_["set"] = with([this](ga_engine* e, Args a) {
    const int i = param(a[0]);
    int choice = -1;
    if (const auto* names = params_[i]["choices"].getArray(); names && a[1].isString()) choice = names->indexOf(a[1]);
    ga_set(e, i, choice >= 0 ? static_cast<float>(choice) : static_cast<float>(a[1]));
    return var();
  });
  calls_["loadPreset"] = with([](ga_engine* e, Args a) {
    check(ga_preset_load(e, utf8(a[0].toString())));
    return var(String::fromUTF8(ga_missing_ir(e)));
  });
  calls_["savePreset"] = with([](ga_engine* e, Args a) {
    return var(String::fromUTF8(ga_preset_save(e, utf8(a[0].toString()), utf8(a[1].toString()))));
  });
  calls_["setPresetList"] = with([](ga_engine* e, Args a) {
    ga_list_clear(e);
    if (const auto* list = a[0].getArray())
      for (const auto& text : *list) check(ga_list_add(e, utf8(text.toString())));
    return var();
  });
  calls_["selectPreset"] = with([](ga_engine* e, Args a) { return var(ga_list_select(e, static_cast<int>(a[0])) == 1); });
  calls_["learn"] = with([](ga_engine* e, Args a) { return var(ga_learn(e, utf8(a[0].toString())) == 1); });
  calls_["saveSettings"] = with([](ga_engine* e, Args) { return var(String::fromUTF8(ga_settings_save(e))); });
  calls_["loadSettings"] = with([](ga_engine* e, Args a) { return var(ga_settings_load(e, utf8(a[0].toString())) == 1); });
  calls_["loadUserIr"] = with([](ga_engine* e, Args a) {
    const auto wav = decode(a[1]);
    check(ga_load_user_ir(e, utf8(a[0].toString()), static_cast<const uint8_t*>(wav.getData()),
                          static_cast<int>(wav.getSize()), static_cast<bool>(a[2]) ? 1 : 0));
    return var();
  });
  calls_["presetValues"] = [this](Args a) -> var {
    check(ga_preset_load(scratch_, utf8(a[0].toString())));
    std::vector<float> v(static_cast<size_t>(ids_.size()));
    ga_get_all(scratch_, v.data());
    juce::Array<var> values;
    for (const float x : v) values.add(x);
    return values;
  };
}

// ---------- Scheda audio e MIDI ----------

void Bridge::addHostCalls() {
  calls_["params"] = [this](Args) { return params_; };
  calls_["devices"] = [this](Args) { return audio_.devices(); };
  calls_["open"] = [this](Args a) -> var {
    AudioHost::Setup s;
    s.type = a[0]["type"].toString();
    s.input = a[0]["input"].toString();
    s.output = a[0]["output"].toString();
    s.buffer = juce::jlimit(16, 4096, static_cast<int>(a[0]["buffer"]));
    s.demo = static_cast<bool>(a[0]["demo"]);
    if (const auto error = audio_.open(s); error.isNotEmpty()) fail(error);
    return object({{"sampleRate", audio_.sampleRate()}, {"latency", audio_.latencyMs()}});
  };
  calls_["close"] = [this](Args) -> var { audio_.close(); return {}; };
  calls_["setInput"] = [this](Args a) -> var {
    audio_.setChannel(a[0].isString() ? AudioHost::kAutoChannel : juce::jlimit(0, 1, static_cast<int>(a[0])));
    return {};
  };
  calls_["connectMidi"] = [this](Args) -> var { return audio_.connectMidi(); };
}

// ---------- File ----------

juce::File Bridge::irFile(const String& sha) const {
  // Il nome arriva dall'interfaccia: solo un'impronta, mai un percorso.
  if (sha.length() != 64 || !sha.containsOnly("0123456789abcdef")) fail("IR sconosciuta");
  return folder_.getChildFile("ir").getChildFile(sha + ".wav");
}

void Bridge::addFileCalls() {
  // Testi JSON con un nome: la sessione e i preset dell'utente.
  static const juce::StringArray kDocs{"session", "presets", "irs"};
  const auto doc = [this](const var& name) {
    if (!kDocs.contains(name.toString())) fail("archivio sconosciuto");
    return folder_.getChildFile(name.toString() + ".json");
  };
  calls_["readDoc"] = [doc](Args a) -> var { return doc(a[0]).loadFileAsString(); };
  calls_["writeDoc"] = [doc](Args a) -> var {
    const auto text = a[1].toString();
    save(doc(a[0]), text.toRawUTF8(), text.getNumBytesAsUTF8());
    return {};
  };
  calls_["sha256"] = [](Args a) -> var { return juce::SHA256(decode(a[0])).toHexString(); };
  calls_["putIr"] = [this](Args a) -> var {
    const auto wav = decode(a[1]);
    save(irFile(a[0].toString()), wav.getData(), wav.getSize());
    return {};
  };
  calls_["removeIr"] = [this](Args a) -> var { irFile(a[0].toString()).deleteFile(); return {}; };
  calls_["loadStoredIr"] = [this](Args a) -> var {
    juce::MemoryBlock wav;
    if (!irFile(a[0].toString()).loadFileAsData(wav)) fail(String::fromUTF8("il file della IR non c'è più"));
    audio_.withEngine([&](ga_engine* e) {
      check(ga_load_user_ir(e, utf8(a[1].toString()), static_cast<const uint8_t*>(wav.getData()),
                            static_cast<int>(wav.getSize()), static_cast<bool>(a[2]) ? 1 : 0));
    });
    return {};
  };
  calls_["saveFile"] = [this](Args a) -> var {
    const auto name = juce::File::createLegalFileName(a[0].toString());
    const auto text = a[1].toString();
    chooser_ = std::make_unique<juce::FileChooser>(
        "Salva", juce::File::getSpecialLocation(juce::File::userDocumentsDirectory).getChildFile(name), "*.guitamp");
    chooser_->launchAsync(juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::warnAboutOverwriting,
                          [this, text](const juce::FileChooser& c) {
                            const auto f = c.getResult();
                            if (f == juce::File()) return;
                            const auto target = f.hasFileExtension("guitamp") ? f : f.withFileExtension("guitamp");
                            if (!target.replaceWithText(text)) emit("notice", "Non riesco a scrivere " + target.getFullPathName());
                          });
    return {};
  };
}
