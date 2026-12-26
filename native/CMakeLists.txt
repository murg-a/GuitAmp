# TALE per Linux, Windows e macOS: il core nativo, l'interfaccia di app/ in una finestra.
cmake_minimum_required(VERSION 3.22)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "")
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>") # niente DLL da installare
project(TALE VERSION 0.4.0 LANGUAGES C CXX)
if(APPLE)
  enable_language(OBJCXX)
endif()
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(REPO ${CMAKE_CURRENT_SOURCE_DIR}/..)

# Per usare una copia di JUCE già scaricata: -DFETCHCONTENT_SOURCE_DIR_JUCE=<cartella>
include(FetchContent)
FetchContent_Declare(juce
  GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
  GIT_TAG ae9ad0d7bc5f7a96d11c69b23c1560132aadb99a # 9.0.7
  GIT_SHALLOW ON)
FetchContent_MakeAvailable(juce)

add_subdirectory(${REPO}/core core)

# Interfaccia, modelli, IR e preset in un solo archivio dentro l'eseguibile.
file(GLOB_RECURSE WEB_FILES CONFIGURE_DEPENDS
  ${REPO}/index.html ${REPO}/icon.svg ${REPO}/app/*.js ${REPO}/app/*.css ${REPO}/app/*.woff2 ${REPO}/app/*.txt
  ${REPO}/assets/* ${REPO}/presets/*)
set(WEB_ZIP ${CMAKE_CURRENT_BINARY_DIR}/web.zip)
add_custom_command(OUTPUT ${WEB_ZIP}
  COMMAND ${CMAKE_COMMAND} -E tar cf ${WEB_ZIP} --format=zip -- index.html icon.svg app assets presets
  WORKING_DIRECTORY ${REPO} DEPENDS ${WEB_FILES} VERBATIM)
juce_add_binary_data(tale-web SOURCES ${WEB_ZIP})

juce_add_gui_app(tale
  PRODUCT_NAME "TALE"
  COMPANY_NAME "TALE"
  BUNDLE_ID "io.github.murg-a.tale"
  ICON_BIG icon.png # da native/icon.svg
  ICON_SMALL icon-small.png # da icon.svg, con meno anelli
  NEEDS_WEB_BROWSER TRUE
  NEEDS_WEBVIEW2 TRUE
  MICROPHONE_PERMISSION_ENABLED TRUE
  MICROPHONE_PERMISSION_TEXT "TALE listens to the guitar connected to your audio interface.")
target_sources(tale PRIVATE src/Main.cpp src/Bridge.cpp src/AudioHost.cpp)
target_compile_definitions(tale PRIVATE
  JUCE_WEB_BROWSER=1 JUCE_USE_CURL=0 JUCE_ASIO=1 JUCE_JACK=$<PLATFORM_ID:Linux> JUCE_JACK_CLIENT_NAME="TALE"
  JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
  JUCE_APPLICATION_NAME_STRING="$<TARGET_PROPERTY:tale,JUCE_PRODUCT_NAME>"
  JUCE_APPLICATION_VERSION_STRING="$<TARGET_PROPERTY:tale,JUCE_VERSION>")
target_compile_options(tale PRIVATE $<$<CXX_COMPILER_ID:MSVC>:/utf-8>)
target_link_libraries(tale PRIVATE guitamp-core tale-web
  juce::juce_audio_devices juce::juce_audio_formats juce::juce_cryptography juce::juce_gui_extra
  juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)

# Pacchetti: "cpack -G DEB" su Linux, "cpack -G INNOSETUP" su Windows, "cpack -G DragNDrop" su macOS.
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
  include(GNUInstallDirs)
  install(PROGRAMS $<TARGET_FILE:tale> DESTINATION ${CMAKE_INSTALL_BINDIR} RENAME tale-amp COMPONENT app)
  install(FILES linux/tale-amp.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications COMPONENT app)
  install(FILES icon.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps RENAME tale-amp.svg COMPONENT app)
  install(FILES copyright DESTINATION ${CMAKE_INSTALL_DATADIR}/doc/tale-amp COMPONENT app)
else()
  install(TARGETS tale BUNDLE DESTINATION . COMPONENT app RUNTIME DESTINATION . COMPONENT app)
  install(FILES copyright DESTINATION . RENAME LICENSES.txt COMPONENT app)
  if(APPLE)
    # Senza certificato di Apple, ma almeno intera: i Mac con chip Apple non aprono un'app senza firma.
    install(CODE [[execute_process(COMMAND codesign --force --deep --sign -
      "$ENV{DESTDIR}${CMAKE_INSTALL_PREFIX}/TALE.app" COMMAND_ERROR_IS_FATAL ANY)]] COMPONENT app)
  endif()
endif()
# Solo i nostri file: JUCE vorrebbe installare anche i propri.
set(CPACK_INSTALL_CMAKE_PROJECTS "${CMAKE_BINARY_DIR};TALE;app;/")
set(CPACK_PACKAGE_NAME tale-amp)
set(CPACK_PACKAGE_VENDOR "TALE")
set(CPACK_PACKAGE_CONTACT "TALE <https://github.com/murg-a/guitamp>")
set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "Guitar amp simulator: Tone, Amp & Loudspeaker Emulator")
set(CPACK_INCLUDE_TOPLEVEL_DIRECTORY OFF)
if(NOT APPLE) # toglierebbe la firma
  set(CPACK_STRIP_FILES ON)
endif()
set(CPACK_DEBIAN_FILE_NAME DEB-DEFAULT)
set(CPACK_DEBIAN_PACKAGE_SECTION sound)
set(CPACK_DEBIAN_PACKAGE_HOMEPAGE "https://github.com/murg-a/guitamp")
set(CPACK_DEBIAN_PACKAGE_SHLIBDEPS ON)
# Queste si caricano mentre il programma gira, quindi shlibdeps non le vede.
set(CPACK_DEBIAN_PACKAGE_DEPENDS "libwebkit2gtk-4.1-0, libgtk-3-0t64 | libgtk-3-0, pipewire-jack, libx11-6, libxext6, libxcursor1, libxinerama1, libxrandr2, libxrender1, libxi6")
set(CPACK_DEBIAN_PACKAGE_RECOMMENDS "zenity")
# Il pacchetto si chiamava guitamp: installando questo, quello vecchio si toglie.
set(CPACK_DEBIAN_PACKAGE_CONFLICTS guitamp)
set(CPACK_DEBIAN_PACKAGE_REPLACES guitamp)
if(WIN32)
  # Per il solo utente, quindi senza password di amministratore. AppId resta uguale: una versione nuova
  # si installa sopra la vecchia.
  set(CPACK_PACKAGE_NAME TALE)
  set(CPACK_PACKAGE_FILE_NAME "TALE-${PROJECT_VERSION}-Windows")
  set(CPACK_PACKAGE_INSTALL_DIRECTORY TALE)
  set(CPACK_PACKAGE_EXECUTABLES TALE TALE)
  set(CPACK_CREATE_DESKTOP_LINKS TALE)
  set(CPACK_INNOSETUP_RUN_EXECUTABLES TALE)
  set(CPACK_INNOSETUP_LANGUAGES english italian)
  set(CPACK_INNOSETUP_PROGRAM_MENU_FOLDER .)
  set(CPACK_INNOSETUP_IGNORE_LICENSE_PAGE ON)
  set(CPACK_INNOSETUP_USE_MODERN_WIZARD ON)
  set(CPACK_INNOSETUP_SETUP_AppId io.github.murg-a.tale)
  set(CPACK_INNOSETUP_SETUP_PrivilegesRequired lowest)
  set(CPACK_INNOSETUP_SETUP_CloseApplications ON)
elseif(APPLE)
  set(CPACK_PACKAGE_FILE_NAME "TALE-${PROJECT_VERSION}-macOS")
  set(CPACK_DMG_VOLUME_NAME TALE)
endif()
include(CPack)
