// Scheda audio e MIDI per il core. L'interfaccia non passa mai da qui direttamente: parla con
// Bridge, che traduce i suoi messaggi.
//
// Thread: i metodi pubblici si chiamano dal thread dei messaggi. Il MIDI arriva da un thread suo,
// quindi ogni uso di Controller (le funzioni ga_*, tranne ga_process e ga_meters) sta sotto lock.
#pragma once
#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_formats/juce_audio_formats.h>

#include <atomic>
#include <functional>
#include <mutex>

#include "guitamp/capi.h"

// Su Linux propone una strada sola: PipeWire (o JACK) se c'è, altrimenti ALSA. Provare anche ALSA
// aprirebbe ogni scheda, già in mano a PipeWire, bloccando il programma per secondi.
class DeviceManager final : public juce::AudioDeviceManager {
  void createAudioDeviceTypes(juce::OwnedArray<juce::AudioIODeviceType>& types) override;
};

class AudioHost final : private juce::AudioIODeviceCallback,
                        private juce::MidiInputCallback,
                        private juce::ChangeListener {
public:
  static constexpr int kAutoChannel = -1;
  struct Setup {
    juce::String type, input, output;
    int buffer = 128;
    bool demo = false;  // al posto dell'ingresso, la chitarra registrata
  };

  AudioHost();
  ~AudioHost() override;

  // Il motore, da usare solo dentro la funzione.
  template <typename F>
  auto withEngine(F&& f) {
    const std::lock_guard<std::mutex> guard(lock_);
    return f(engine_);
  }

  void setDemo(const void* wav, size_t size);
  juce::var devices();
  // Restituisce una stringa vuota o l'errore.
  juce::String open(const Setup& setup);
  void close();
  bool isOn() const { return on_; }
  void setChannel(int channel);  // kAutoChannel, 0 o 1
  int channel() const { return channel_.load(); }
  double sampleRate() const { return rate_; }
  double latencyMs() const;  // scheda e memoria di passaggio, senza il motore
  int xruns() const;
  double load() const { return manager_.getCpuUsage(); }

  juce::StringArray connectMidi();
  juce::StringArray midiNames() const;

  std::function<void()> onMidi;             // da qualsiasi thread
  std::function<void()> onDevices;          // l'elenco delle schede o dei controller è cambiato
  std::function<void(juce::String)> onLost;  // la scheda si è fermata da sola

private:
  void audioDeviceIOCallbackWithContext(const float* const* in, int ins, float* const* out, int outs, int frames,
                                        const juce::AudioIODeviceCallbackContext&) override;
  void audioDeviceAboutToStart(juce::AudioIODevice* device) override;
  void audioDeviceStopped() override {}
  void audioDeviceError(const juce::String& message) override;
  void handleIncomingMidiMessage(juce::MidiInput*, const juce::MidiMessage& m) override;
  void changeListenerCallback(juce::ChangeBroadcaster*) override;
  const float* pick(const float* const* in, int ins, int frames);

  std::mutex lock_;
  ga_engine* engine_;
  DeviceManager manager_;
  bool on_ = false, opening_ = false, midi_ = false;
  double rate_ = 48000;

  std::atomic<int> wanted_{kAutoChannel}, channel_{0};
  float peaks_[2] = {};
  std::vector<float> silence_;

  juce::AudioBuffer<float> demoFile_, demo_;
  double demoRate_ = 48000;
  bool useDemo_ = false;
  int demoAt_ = 0;

  JUCE_DECLARE_WEAK_REFERENCEABLE(AudioHost)
};
