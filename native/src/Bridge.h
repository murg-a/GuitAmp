// I messaggi tra l'interfaccia (app/js/native.js) e il programma. L'interfaccia manda
// { id, call, args } e riceve { id, result } oppure { id, error }; da qui partono anche gli
// avvisi { event, detail }. I comandi del motore hanno gli stessi nomi della versione web
// (core/web/guitamp-core.js). I file viaggiano in base64.
//
// Bridge non sa quale finestra mostra l'interfaccia: riceve e spedisce valori JSON.
#pragma once
#include <juce_gui_basics/juce_gui_basics.h>

#include <functional>
#include <map>

#include "AudioHost.h"

class Bridge final : private juce::Timer {
public:
  using ReadAsset = std::function<juce::MemoryBlock(const juce::String& path)>;
  // folder: dove restano impostazioni, preset e IR dell'utente.
  Bridge(ReadAsset asset, juce::File folder);
  ~Bridge() override;

  void receive(const juce::var& message);
  std::function<void(const juce::var&)> send;

private:
  using Args = const juce::Array<juce::var>&;
  void addEngineCalls();
  void addHostCalls();
  void addFileCalls();
  void emit(const juce::String& event, const juce::var& detail);
  juce::var state();
  void timerCallback() override;
  int param(const juce::var& id) const;
  juce::File irFile(const juce::String& sha) const;

  juce::File folder_;
  AudioHost audio_;
  ga_engine* scratch_;  // per leggere un preset senza suonarlo
  juce::var params_;
  juce::StringArray ids_;
  std::map<juce::String, std::function<juce::var(Args)>> calls_;
  std::atomic<bool> dirty_{true};
  std::unique_ptr<juce::FileChooser> chooser_;
};
