#include "AudioHost.h"

#if JUCE_LINUX
#include <dlfcn.h>
#endif

namespace {

// Su Linux Mint, Ubuntu e Debian la scheda è in mano a PipeWire. La strada con meno ritardo che
// non toglie l'audio agli altri programmi è la sua libreria compatibile con JACK, che però sta
// fuori dai percorsi normali: caricandola per prima, JUCE trova questa.
void preferPipeWire() {
#if JUCE_LINUX
  for (const char* path : {"/usr/$LIB/pipewire-0.3/jack/libjack.so.0", "/usr/lib64/pipewire-0.3/jack/libjack.so.0"})
    if (dlopen(path, RTLD_LAZY | RTLD_GLOBAL)) return;
#endif
}

// PipeWire legge da qui quanti campioni alla volta vuole il programma.
void requestPipeWireBuffer(int frames) {
#if JUCE_LINUX
  setenv("PIPEWIRE_LATENCY", (juce::String(frames) + "/48000").toRawUTF8(), 1);
#else
  juce::ignoreUnused(frames);
#endif
}

// PipeWire elenca anche i programmi che suonano e l'ascolto delle uscite: qui restano solo le
// schede vere, che chiamano le proprie porte capture e playback (e così fa JACK).
juce::StringArray realDevices(juce::AudioIODeviceType& type, bool input) {
  auto names = type.getDeviceNames(input);
  if (type.getTypeName() != "JACK") return names;
  for (int i = names.size(); --i >= 0;) {
    const std::unique_ptr<juce::AudioIODevice> d(type.createDevice(input ? juce::String() : names[i], input ? names[i] : juce::String()));
    const auto ports = d == nullptr ? juce::StringArray() : input ? d->getInputChannelNames() : d->getOutputChannelNames();
    if (!ports[0].startsWithIgnoreCase(input ? "capture" : "playback")) names.remove(i);
  }
  return names;
}

}  // namespace

void DeviceManager::createAudioDeviceTypes(juce::OwnedArray<juce::AudioIODeviceType>& types) {
#if JUCE_LINUX
  if (std::unique_ptr<juce::AudioIODeviceType> jack(juce::AudioIODeviceType::createAudioIODeviceType_JACK()); jack != nullptr) {
    jack->scanForDevices();
    if (jack->getDeviceNames(false).size() + jack->getDeviceNames(true).size() > 0) {
      types.add(jack.release());
      return;
    }
  }
  if (auto* alsa = juce::AudioIODeviceType::createAudioIODeviceType_ALSA()) types.add(alsa);
#else
  AudioDeviceManager::createAudioDeviceTypes(types);
#endif
}

AudioHost::AudioHost() : engine_(ga_create(48000)) {
  preferPipeWire();
  requestPipeWireBuffer(128);
  manager_.addChangeListener(this);
}

AudioHost::~AudioHost() {
  onMidi = nullptr;
  onDevices = nullptr;
  onLost = nullptr;
  manager_.removeChangeListener(this);
  if (midi_) manager_.removeMidiInputDeviceCallback({}, this);
  close();
  ga_destroy(engine_);
}

void AudioHost::setDemo(const void* data, size_t size) {
  juce::AudioFormatManager formats;
  formats.registerBasicFormats();
  const std::unique_ptr<juce::AudioFormatReader> r(
      formats.createReaderFor(std::make_unique<juce::MemoryInputStream>(data, size, false)));
  if (r == nullptr) return;
  demoFile_.setSize(1, static_cast<int>(r->lengthInSamples));
  r->read(&demoFile_, 0, demoFile_.getNumSamples(), 0, true, false);
  demoRate_ = r->sampleRate;
}

juce::var AudioHost::devices() {
  juce::Array<juce::var> list;
  for (auto* type : manager_.getAvailableDeviceTypes()) {
    type->scanForDevices();
    auto* t = new juce::DynamicObject();
    t->setProperty("type", type->getTypeName());
    t->setProperty("inputs", realDevices(*type, true));
    t->setProperty("outputs", realDevices(*type, false));
    t->setProperty("separate", type->hasSeparateInputsAndOutputs());
    list.add(t);
  }
  return list;
}

juce::String AudioHost::open(const Setup& s) {
  close();
  const juce::ScopedValueSetter<bool> opening(opening_, true);
  requestPipeWireBuffer(s.buffer);
  useDemo_ = s.demo;

  manager_.setCurrentAudioDeviceType(s.type, true);
  auto* type = manager_.getCurrentDeviceTypeObject();
  if (type == nullptr || type->getTypeName() != s.type) return juce::String::fromUTF8("questo tipo di scheda audio non c'è");
  type->scanForDevices();

  juce::AudioDeviceManager::AudioDeviceSetup setup;
  setup.outputDeviceName = s.output;
  setup.inputDeviceName = s.demo ? juce::String() : s.input;
  setup.bufferSize = s.buffer;
  setup.sampleRate = 48000;  // gli ampli lavorano a 48 kHz: così nessuno ricampiona
  setup.useDefaultInputChannels = setup.useDefaultOutputChannels = false;
  if (!s.demo) setup.inputChannels.setRange(0, 2, true);
  setup.outputChannels.setRange(0, 2, true);
  juce::String error = manager_.initialise(s.demo ? 0 : 2, 2, nullptr, false, {}, &setup);
  auto* device = manager_.getCurrentAudioDevice();
  if (error.isEmpty() && (device == nullptr || !device->isOpen())) error = "la scheda audio non si apre";
  if (error.isNotEmpty()) {
    manager_.closeAudioDevice();
    return error;
  }
  on_ = true;
  manager_.addAudioCallback(this);
  return {};
}

void AudioHost::close() {
  on_ = false;
  manager_.removeAudioCallback(this);
  manager_.closeAudioDevice();
}

void AudioHost::setChannel(int channel) {
  wanted_ = channel;
  if (channel != kAutoChannel) channel_ = channel;
}

double AudioHost::latencyMs() const {
  auto* d = manager_.getCurrentAudioDevice();
  if (d == nullptr) return 0;
  // Chi non dichiara il proprio ritardo ha comunque un blocco in ingresso e uno in uscita.
  const int samples = juce::jmax(d->getInputLatencyInSamples() + d->getOutputLatencyInSamples(), 2 * d->getCurrentBufferSizeSamples());
  return 1000.0 * samples / d->getCurrentSampleRate();
}

int AudioHost::xruns() const {
  auto* d = manager_.getCurrentAudioDevice();
  return d == nullptr ? 0 : juce::jmax(0, d->getXRunCount());
}

void AudioHost::audioDeviceAboutToStart(juce::AudioIODevice* device) {
  rate_ = device->getCurrentSampleRate();
  silence_.assign(static_cast<size_t>(juce::jmax(8192, device->getCurrentBufferSizeSamples())), 0.f);
  peaks_[0] = peaks_[1] = 0;
  if (useDemo_ && demoFile_.getNumSamples() > 0) {
    const double ratio = demoRate_ / rate_;
    const int n = static_cast<int>((demoFile_.getNumSamples() - 8) / ratio);
    demo_.setSize(1, n);
    juce::LagrangeInterpolator().process(ratio, demoFile_.getReadPointer(0), demo_.getWritePointer(0), n);
    demoAt_ = 0;
  }
  withEngine([this](ga_engine* e) { ga_prepare(e, rate_); });
}

/** In automatico usa l'ingresso su cui arriva la chitarra (con la Scarlett Solo è il 2). */
const float* AudioHost::pick(const float* const* in, int ins, int frames) {
  if (ins <= 0) return silence_.data();
  if (wanted_ == kAutoChannel && ins > 1) {
    // Memoria di circa mezzo secondo, qualunque sia il blocco.
    const float keep = static_cast<float>(std::exp(-frames / (0.5 * rate_)));
    for (int c = 0; c < 2; ++c)
      if (in[c] != nullptr) {
        const auto range = juce::FloatVectorOperations::findMinAndMax(in[c], frames);
        peaks_[c] = juce::jmax(peaks_[c] * keep, -range.getStart(), range.getEnd());
      }
    const int other = 1 - channel_;
    if (peaks_[other] > 0.003f && peaks_[other] > 3 * peaks_[channel_]) channel_ = other;
  }
  const int c = channel_;
  return c < ins && in[c] != nullptr ? in[c] : in[0] != nullptr ? in[0] : silence_.data();
}

void AudioHost::audioDeviceIOCallbackWithContext(const float* const* in, int ins, float* const* out, int outs,
                                                 int frames, const juce::AudioIODeviceCallbackContext&) {
  for (int c = 2; c < outs; ++c) juce::FloatVectorOperations::clear(out[c], frames);
  if (outs <= 0) return;
  // Nessuna scheda reale supera questa misura; se succede, meglio il silenzio che un errore.
  float spare[8192];
  if (frames > static_cast<int>(silence_.size()) || (outs < 2 && frames > 8192)) {
    for (int c = 0; c < juce::jmin(2, outs); ++c) juce::FloatVectorOperations::clear(out[c], frames);
    return;
  }
  float* left = out[0];
  float* right = outs > 1 ? out[1] : spare;
  if (!useDemo_) {
    ga_process(engine_, pick(in, ins, frames), left, right, frames);
    return;
  }
  for (int done = 0; done < frames && demo_.getNumSamples() > 0;) {
    const int n = juce::jmin(frames - done, demo_.getNumSamples() - demoAt_);
    ga_process(engine_, demo_.getReadPointer(0) + demoAt_, left + done, right + done, n);
    demoAt_ = (demoAt_ + n) % demo_.getNumSamples();
    done += n;
  }
}

void AudioHost::audioDeviceError(const juce::String& message) {
  juce::MessageManager::callAsync([self = juce::WeakReference<AudioHost>(this), message] {
    if (self == nullptr || !self->on_) return;
    self->close();
    if (self->onLost) self->onLost(message);
  });
}

void AudioHost::changeListenerCallback(juce::ChangeBroadcaster*) {
  if (opening_) return;
  auto* d = manager_.getCurrentAudioDevice();
  if (on_ && (d == nullptr || !d->isOpen())) {
    close();
    if (onLost) onLost({});
  }
  if (onDevices) onDevices();
}

// ---------- MIDI ----------

juce::StringArray AudioHost::connectMidi() {
  if (!midi_) manager_.addMidiInputDeviceCallback({}, this);
  midi_ = true;
  for (const auto& d : juce::MidiInput::getAvailableDevices()) manager_.setMidiInputDeviceEnabled(d.identifier, true);
  return midiNames();
}

juce::StringArray AudioHost::midiNames() const {
  juce::StringArray names;
  for (const auto& d : juce::MidiInput::getAvailableDevices())
    if (manager_.isMidiInputDeviceEnabled(d.identifier)) names.add(d.name);
  return names;
}

void AudioHost::handleIncomingMidiMessage(juce::MidiInput*, const juce::MidiMessage& m) {
  const auto* b = m.getRawData();
  const int n = m.getRawDataSize();
  if (n < 1 || n > 3) return;
  withEngine([&](ga_engine* e) {
    ga_midi(e, b[0], n > 1 ? b[1] : 0, n > 2 ? b[2] : 0, juce::Time::getMillisecondCounterHiRes());
  });
  if (onMidi) onMidi();
}
