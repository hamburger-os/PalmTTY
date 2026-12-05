# Web Speech API upstream sources

## Web Speech API

- MDN SpeechSynthesis: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis
- MDN SpeechSynthesisVoice: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice
- MDN SpeechSynthesisUtterance: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisUtterance

`SpeechSynthesis.getVoices()` enumerates voices made available by the user agent and system; `voiceschanged` is used when that list becomes available or changes, so an initially empty list must be treated as provisional rather than as proof that no voice exists. `SpeechSynthesisVoice.localService` identifies voices handled by a local service when true; false or unavailable means the voice may be backed by a remote speech service, and no API reports which provider receives the text. Speech against a remote service therefore transmits the spoken text outside the device, so a consumer that cannot establish local synthesis must obtain explicit per-voice consent before speaking or previewing. The API does not promise network independence for every browser/default voice, media-session support, precise boundary callbacks, or uninterrupted playback under mobile OS suspension. These are user-agent features, not application-controlled upstream APIs.
