// La finestra: mostra l'interfaccia di app/ con il motore web del sistema e la collega a Bridge.
#include <juce_gui_extra/juce_gui_extra.h>

#include "Bridge.h"
#include "BinaryData.h"

#if JUCE_LINUX
#include <climits>
#include <cstring>
#include <unistd.h>
#endif

namespace {

const juce::Colour kBackground{0xff121214};  // come il fondo di app/style.css

// L'archivio con interfaccia, modelli, IR e preset (vedi CMakeLists.txt).
class Assets {
public:
  Assets() : stream_(BinaryData::web_zip, BinaryData::web_zipSize, false), zip_(stream_) {}
  juce::MemoryBlock read(const juce::String& path) {
    juce::MemoryBlock data;
    if (const auto* entry = zip_.getEntry(path))
      if (const std::unique_ptr<juce::InputStream> in(zip_.createStreamForEntry(*entry)); in != nullptr)
        in->readIntoMemoryBlock(data);
    return data;
  }

private:
  juce::MemoryInputStream stream_;
  juce::ZipFile zip_;
};

const char* mimeType(const juce::String& path) {
  static const std::map<juce::String, const char*> types = {
      {"html", "text/html"},        {"css", "text/css"},          {"js", "text/javascript"},
      {"json", "application/json"}, {"svg", "image/svg+xml"},     {"woff2", "font/woff2"}};
  const auto t = types.find(path.fromLastOccurrenceOf(".", false, true).toLowerCase());
  return t == types.end() ? "application/octet-stream" : t->second;
}

class Browser final : public juce::WebBrowserComponent {
public:
  using WebBrowserComponent::WebBrowserComponent;
  // Solo l'interfaccia di TALE: può comandare il programma, quindi nessun altro sito.
  bool pageAboutToLoad(const juce::String& url) override {
    return url.startsWith(getResourceProviderRoot()) || url == "about:blank";
  }
};

class Content final : public juce::Component {
public:
  explicit Content(const juce::File& folder)
      : bridge_([this](const juce::String& p) { return assets_.read(p); }, folder), browser_(options(folder)) {
    bridge_.send = [this](const juce::var& m) { browser_.emitEventIfBrowserIsVisible("guitamp", m); };
    addAndMakeVisible(browser_);
    setSize(1320, 880);
    browser_.goToURL(juce::WebBrowserComponent::getResourceProviderRoot());
  }
  ~Content() override { bridge_.send = nullptr; }
  void resized() override { browser_.setBounds(getLocalBounds()); }
  void paint(juce::Graphics& g) override { g.fillAll(kBackground); }

private:
  juce::WebBrowserComponent::Options options(const juce::File& folder) {
    using Options = juce::WebBrowserComponent::Options;
    return Options()
        .withBackend(Options::Backend::webview2)
        .withWinWebView2Options(Options::WinWebView2()
                                    .withUserDataFolder(folder.getChildFile("webview"))
                                    .withStatusBarDisabled()
                                    .withBackgroundColour(kBackground))
        .withKeepPageLoadedWhenBrowserIsHidden()
        .withNativeIntegrationEnabled()
        .withEventListener("guitamp", [this](const juce::var& m) { bridge_.receive(m); })
        .withResourceProvider([this](const juce::String& url) -> std::optional<juce::WebBrowserComponent::Resource> {
          const auto path = url == "/" ? juce::String("index.html") : url.substring(1).upToFirstOccurrenceOf("?", false, false);
          const auto data = assets_.read(path);
          if (data.isEmpty()) return std::nullopt;
          const auto* b = static_cast<const std::byte*>(data.getData());
          return juce::WebBrowserComponent::Resource{{b, b + data.getSize()}, mimeType(path)};
        });
  }

  Assets assets_;
  Bridge bridge_;
  Browser browser_;
};

class Window final : public juce::DocumentWindow {
public:
  explicit Window(const juce::File& folder) : DocumentWindow("TALE", kBackground, allButtons) {
    setUsingNativeTitleBar(true);
    setContentOwned(new Content(folder), true);
    setResizable(true, false);
    setResizeLimits(860, 560, 10000, 10000);
    // Su uno schermo piccolo la finestra sta dentro lo spazio libero, bordi compresi.
    if (const auto* screen = juce::Desktop::getInstance().getDisplays().getPrimaryDisplay()) {
      const auto room = screen->userArea.reduced(12, 24);
      setBounds(room.withSizeKeepingCentre(juce::jmin(getWidth(), room.getWidth()), juce::jmin(getHeight(), room.getHeight())));
    }
    setVisible(true);
  }
  void closeButtonPressed() override { juce::JUCEApplication::getInstance()->systemRequestedQuit(); }
};

class App final : public juce::JUCEApplication {
public:
  const juce::String getApplicationName() override { return JUCE_APPLICATION_NAME_STRING; }
  const juce::String getApplicationVersion() override { return JUCE_APPLICATION_VERSION_STRING; }
  bool moreThanOneInstanceAllowed() override { return false; }

  void initialise(const juce::String&) override {
#if JUCE_MAC
    const auto root = juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory).getChildFile("Application Support");
#else
    const auto root = juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory);
#endif
    // Chi usava il programma quando si chiamava GuitAmp ritrova impostazioni, preset e IR.
    const auto folder = root.getChildFile("TALE"), old = root.getChildFile("GuitAmp");
    if (!folder.exists() && old.isDirectory()) old.moveFileTo(folder);
    window_ = std::make_unique<Window>(folder);
  }
  void anotherInstanceStarted(const juce::String&) override {
    if (window_) window_->toFront(true);
  }
  void shutdown() override { window_ = nullptr; }
  void systemRequestedQuit() override { quit(); }

private:
  std::unique_ptr<Window> window_;
};

}  // namespace

#if JUCE_LINUX
JUCE_CREATE_APPLICATION_DEFINE(App)

int main(int argc, char* argv[]) {
  // JUCE riavvia questo stesso file per disegnare la pagina, e lo cerca nella cartella corrente se il
  // comando è solo "tale-amp", come dal terminale: in quel caso si riparte con il percorso intero.
  if (std::strchr(argv[0], '/') == nullptr) {
    char path[PATH_MAX];
    if (const auto length = readlink("/proc/self/exe", path, sizeof path - 1); length > 0) {
      path[length] = 0;
      argv[0] = path;
      execv(path, argv);
    }
  }
  juce::JUCEApplicationBase::createInstance = &juce_CreateApplication;
  return juce::JUCEApplicationBase::main(argc, const_cast<const char**>(argv));
}
#else
START_JUCE_APPLICATION(App)
#endif
