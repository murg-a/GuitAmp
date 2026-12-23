// Cosa sappiamo dei nomi delle schede audio, uguale nel browser e nelle app.
export const DEMO = 'demo'; // al posto di un ingresso: la chitarra registrata

const INTERFACE = [
  /focusrite|scarlett|clarett|vocaster/i,
  /audio interface|usb audio|umc|behringer|steinberg|\bur\d|presonus|audiobox|motu|audient|\bid\d|evo ?\d|universal audio|\bvolt\b|apollo|minifuse|arturia|komplete|native instruments|irig|zoom|tascam|roland|rubix|ssl|m-audio|m-track|line 6|helix|hx stomp/i,
];
export const BUILT_IN = /built-?in|integrat|internal|macbook|webcam|camera|facetime|array|headset|cuffie|airpods/i;

/** La scheda audio da preferire tra dispositivi { label }, se ce n'è una. */
export const best = (list) => INTERFACE.map((r) => list.find((d) => r.test(d.label))).find(Boolean);
