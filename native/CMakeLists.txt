# GuitAmp per Linux, Windows e macOS: il core nativo, l'interfaccia di app/ in una finestra.
cmake_minimum_required(VERSION 3.22)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "")
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>") # niente DLL da installare
project(GuitAmp VERSION 0.3.0 LANGUAGES C CXX)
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
juce_add_binary_data(guitamp-web SOURCES ${WEB_ZIP})

juce_add_gui_app(guitamp
  PRODUCT_NAME "GuitAmp"
  COMPANY_NAME "GuitAmp"
  BUNDLE_ID "io.github.murg-a.guitamp"
  ICON_BIG icon.png # da icon.svg
  NEEDS_WEB_BROWSER TRUE
  NEEDS_WEBVIEW2 TRUE
  MICROPHONE_PERMISSION_ENABLED TRUE
  MICROPHONE_PERMISSION_TEXT "GuitAmp listens to the guitar connected to your audio interface.")
target_sources(guitamp PRIVATE src/Main.cpp src/Bridge.cpp src/AudioHost.cpp)
target_compile_definitions(guitamp PRIVATE
  JUCE_WEB_BROWSER=1 JUCE_USE_CURL=0 JUCE_ASIO=1 JUCE_JACK=$<PLATFORM_ID:Linux> JUCE_JACK_CLIENT_NAME="GuitAmp"
  JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
  JUCE_APPLICATION_NAME_STRING="$<TARGET_PROPERTY:guitamp,JUCE_PRODUCT_NAME>"
  JUCE_APPLICATION_VERSION_STRING="$<TARGET_PROPERTY:guitamp,JUCE_VERSION>")
target_compile_options(guitamp PRIVATE $<$<CXX_COMPILER_ID:MSVC>:/utf-8>)
target_link_libraries(guitamp PRIVATE guitamp-core guitamp-web
  juce::juce_audio_devices juce::juce_audio_formats juce::juce_cryptography juce::juce_gui_extra
  juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)

# Pacchetti: "cpack -G DEB" su Linux, "cpack -G INNOSETUP" su Windows, "cpack -G DragNDrop" su macOS.
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
  include(GNUInstallDirs)
  install(PROGRAMS $<TARGET_FILE:guitamp> DESTINATION ${CMAKE_INSTALL_BINDIR} RENAME guitamp COMPONENT app)
  install(FILES linux/guitamp.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications COMPONENT app)
  install(FILES ${REPO}/icon.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps RENAME guitamp.svg COMPONENT app)
  install(FILES copyright DESTINATION ${CMAKE_INSTALL_DATADIR}/doc/guitamp COMPONENT app)
else()
  install(TARGETS guitamp BUNDLE DESTINATION . COMPONENT app RUNTIME DESTINATION . COMPONENT app)
  install(FILES copyright DESTINATION . RENAME LICENSES.txt COMPONENT app)
  if(APPLE)
    # Senza certificato di Apple, ma almeno intera: i Mac con chip Apple non aprono un'app senza firma.
    install(CODE [[execute_process(COMMAND codesign --force --deep --sign -
      "$ENV{DESTDIR}${CMAKE_INSTALL_PREFIX}/GuitAmp.app" COMMAND_ERROR_IS_FATAL ANY)]] COMPONENT app)
  endif()
endif()
# Solo i nostri file: JUCE vorrebbe installare anche i propri.
set(CPACK_INSTALL_CMAKE_PROJECTS "${CMAKE_BINARY_DIR};GuitAmp;app;/")
set(CPACK_PACKAGE_NAME guitamp)
set(CPACK_PACKAGE_VENDOR "GuitAmp")
set(CPACK_PACKAGE_CONTACT "GuitAmp <https://github.com/murg-a/guitamp>")
set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "Guitar amp simulator")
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
if(WIN32)
  # Per il solo utente, quindi senza password di amministratore. AppId resta uguale: una versione nuova
  # si installa sopra la vecchia.
  set(CPACK_PACKAGE_NAME GuitAmp)
  set(CPACK_PACKAGE_FILE_NAME "GuitAmp-${PROJECT_VERSION}-Windows")
  set(CPACK_PACKAGE_INSTALL_DIRECTORY GuitAmp)
  set(CPACK_PACKAGE_EXECUTABLES GuitAmp GuitAmp)
  set(CPACK_CREATE_DESKTOP_LINKS GuitAmp)
  set(CPACK_INNOSETUP_RUN_EXECUTABLES GuitAmp)
  set(CPACK_INNOSETUP_LANGUAGES english italian)
  set(CPACK_INNOSETUP_PROGRAM_MENU_FOLDER .)
  set(CPACK_INNOSETUP_IGNORE_LICENSE_PAGE ON)
  set(CPACK_INNOSETUP_USE_MODERN_WIZARD ON)
  set(CPACK_INNOSETUP_SETUP_AppId io.github.murg-a.guitamp)
  set(CPACK_INNOSETUP_SETUP_PrivilegesRequired lowest)
  set(CPACK_INNOSETUP_SETUP_CloseApplications ON)
elseif(APPLE)
  set(CPACK_PACKAGE_FILE_NAME "GuitAmp-${PROJECT_VERSION}-macOS")
  set(CPACK_DMG_VOLUME_NAME GuitAmp)
endif()
include(CPack)
