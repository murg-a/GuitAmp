/* Interfaccia C del core: è quella che usa la pagina web (WebAssembly) e che può usare
 * qualsiasi altro linguaggio. Le funzioni che restituiscono testo danno un puntatore valido
 * fino alla chiamata successiva sullo stesso motore. I testi in ingresso sono UTF-8. */
#ifndef GUITAMP_CAPI_H
#define GUITAMP_CAPI_H
#include <stdint.h>

#if defined(__EMSCRIPTEN__)
#define GA_API(name) __attribute__((used, export_name(#name)))
#else
#define GA_API(name)
#endif

#ifdef __cplusplus
extern "C" {
#endif

typedef struct ga_engine ga_engine;

GA_API(ga_create) ga_engine* ga_create(double sample_rate);
GA_API(ga_destroy) void ga_destroy(ga_engine* e);
GA_API(ga_prepare) void ga_prepare(ga_engine* e, double sample_rate);

/* File. Restituiscono "" oppure l'errore. amp: 0–2, cab: 0–2 (vedi Params.h). */
GA_API(ga_load_amp) const char* ga_load_amp(ga_engine* e, int amp, const char* nam, int size);
GA_API(ga_load_cab) const char* ga_load_cab(ga_engine* e, int cab, const uint8_t* wav, int size);
GA_API(ga_load_user_ir) const char* ga_load_user_ir(ga_engine* e, const char* name, const uint8_t* wav, int size, int select);

/* Audio: ingresso mono, uscita stereo. */
GA_API(ga_process) void ga_process(ga_engine* e, const float* in, float* left, float* right, int frames);
/* out: ingresso, uscita sinistra, uscita destra, gate aperto, frequenza dell'accordatore, ritardo in campioni. */
GA_API(ga_meters) void ga_meters(ga_engine* e, float* out6);

/* Parametri. L'indice è la posizione nell'elenco di ga_params, da ricavare a ogni avvio. */
GA_API(ga_params) const char* ga_params(ga_engine* e); /* elenco in JSON */
GA_API(ga_set) void ga_set(ga_engine* e, int param, float value);
GA_API(ga_get) float ga_get(ga_engine* e, int param);
GA_API(ga_get_all) void ga_get_all(ga_engine* e, float* out);
GA_API(ga_recommended_cab) void ga_recommended_cab(ga_engine* e);

/* Preset. */
GA_API(ga_preset_load) const char* ga_preset_load(ga_engine* e, const char* json); /* "" o errore */
GA_API(ga_preset_save) const char* ga_preset_save(ga_engine* e, const char* name, const char* author);
GA_API(ga_missing_ir) const char* ga_missing_ir(ga_engine* e); /* SHA-256 della IR che manca, o "" */
GA_API(ga_list_clear) void ga_list_clear(ga_engine* e);
GA_API(ga_list_add) const char* ga_list_add(ga_engine* e, const char* json); /* "" o errore */
GA_API(ga_list_select) int ga_list_select(ga_engine* e, int index);
GA_API(ga_list_index) int ga_list_index(ga_engine* e);

/* MIDI e impostazioni del computer. */
GA_API(ga_midi) void ga_midi(ga_engine* e, int status, int data1, int data2, double time_ms);
GA_API(ga_learn) int ga_learn(ga_engine* e, const char* target); /* "" annulla */
GA_API(ga_learning) const char* ga_learning(ga_engine* e);
GA_API(ga_settings_save) const char* ga_settings_save(ga_engine* e);
GA_API(ga_settings_load) int ga_settings_load(ga_engine* e, const char* json);

#ifdef __cplusplus
}
#endif
#endif
