# Crediti e provenienza

I file di questa cartella vengono da [tone-3000/nam-wasm](https://github.com/tone-3000/nam-wasm/tree/main/library),
che li distribuisce con licenza MIT (testo in `LICENSE-tone3000`). Sono identici agli originali, tranne
`di-reference.wav`, che è un estratto.

**La licenza vale solo se chi l'ha applicata ne aveva il diritto, e per la maggior parte dei file la fonte non
dice chi li ha registrati.** Va chiarito, o i file vanno sostituiti, prima della versione pubblica. Dal 23
dicembre 2026 si aspetta una risposta da TONE3000.

| File | Origine dichiarata | Autore | Rischio |
|---|---|---|---|
| `nam/5153.nam` (Eclipse) | EVH 5153 con boost | [pipppriss](https://www.tone3000.com/pipppriss), [ringraziato da TONE3000](https://www.tone3000.com/blog/introducing-the-nam-web-player) per il contributo. La sua pagina riporta però la licenza T3K | Basso |
| `nam/deluxe-a2.nam` (Lagoon) | Fender Deluxe Reverb | Ignoto; nel file c'è solo "tone3000" | Medio |
| `nam/jcm.nam` (Vulcan) | Marshall JCM800 | Ignoto | Medio |
| `ir/eminence.wav` | "Eminence Governor" | Ignoto | Alto |
| `ir/celestion.wav` | "Celestion G12 Vintage" | Ignoto. Il formato è uno di quelli delle IR commerciali di Celestion | Alto |
| `ir/mesa.wav` | "Mesa 412 OS" | Ignoto | Alto |
| `di-reference.wav` | 4 secondi di "Brit - Guitar.wav" | Ignoto | Medio |

Le IR sono le più delicate perché Eminence e Celestion vendono quelle dei propri coni. Questa è una verifica
delle fonti pubbliche, non un parere legale.

## Sostituti possibili

- **Cassa Mesa:** [Mesa/Boogie 2x12 Vintage 30 di Dark Days](https://www.tone3000.com/tones/messa-boogie-2x12-vintage-30-dark-days-82664),
  CC BY 4.0, 13 posizioni di microfono. Citazione: *Mesa 2x12 V30 impulse responses by Dark Days,
  https://darkdays.net (CC BY 4.0)*, indicando se i file sono stati modificati.
- **Ampli:** [NAM_models](https://github.com/pelennor2170/NAM_models), 259 catture con autore, GPLv3. Sono modelli
  A1 e il motore legge solo A2. Le catture equivalenti controllate su TONE3000 hanno tutte licenza T3K.
- **Casse Eminence e Celestion:** nessuno trovato.
- La strada più sicura sono catture nostre, o ricevute con una licenza scritta.

## Regola per i nuovi file

Un file entra solo se qui ci sono autore, link alla fonte, licenza, data del controllo e SHA-256.

| Licenza | Si può includere? |
|---|---|
| CC0, MIT | Sì |
| CC BY | Sì, con la citazione |
| CC BY-NC, CC BY-ND e varianti | No |
| T3K, "gratis" senza licenza | No, senza permesso scritto dell'autore |

I [termini delle API](https://www.tone3000.com/api/terms) di TONE3000 vietano di includere il catalogo in un
prodotto senza permesso.

## Impronte SHA-256

```
d8f4fcde724e33a6eef2a54d69d81ba6af2996ff7395a4dc26e8425cb0f73e98  nam/5153.nam
0ed18bf86d79a132c3d8682d96261dd7f78b7d8613412d3d623e9949c98bd8da  nam/deluxe-a2.nam
3b2f7abf8963f73bf9518b942707fffc5fdea8b54f1091b1c92e12419a7a10bf  nam/jcm.nam
804a74b176a1c4239767a0acda0447e5a8396f84a9a9de9b56db327c7bd4439e  ir/celestion.wav
74c0ed71cd788b252a4b77a7717b304f65cf1bc874277b1bf2995aa2689770de  ir/eminence.wav
50656f74a3f67aed28ff01912d0eb8bb66f3b8b769f7b56f6fbce04dd2096182  ir/mesa.wav
9240230de168a6c72bd3f9287e9bed9bfb626f668737038ec912fb63d1045297  di-reference.wav
```
