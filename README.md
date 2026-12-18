# Goldtide Voice Studio

A client-side microphone recorder, consent-based voice cloning, text-to-speech and MP3/WAV export using Pocket TTS. No backend or keys. Chrome on HTTPS recommended. This is a first-version prototype; end-to-end browser inference has not been tested.

## Deploy using GitHub only
1. Create a new repository named `goldtide-voice-studio` at https://github.com/new. Public code is required for free GitHub Pages on a free account; do not commit any recordings or personal information.
2. Upload `index.html`, `src.js`, `package.json`, and `README.md` to the repository root. Commit to main.
3. Use Add file > Create new file and type `.github/workflows/pages.yml` as the name. Paste the contents of the supplied workflow file and commit. (GitHub's upload UI may omit hidden folders.)
4. Settings > Pages > Build and deployment > Source: GitHub Actions.
5. Actions > Deploy Voice Studio > Run workflow. Open the deployment URL when it succeeds.

## Use
Record 5–20 seconds of speech or upload an MP3/WAV file. Check permission, load the model, create voice profile, type text, generate, and export. First download is approximately 146 MB plus runtime files. A Chromebook may run slowly, especially without multithreaded WASM. MP3 conversion loads a pinned encoder from jsDelivr. Do not use this on metered connections without checking data allowances. Recording and generated audio are held in memory and lost on reload unless saved. Cached model files may remain on device; clear browser site data to remove them.

Only clone voices you own or have explicit permission to use, and clearly identify generated audio as AI-generated. Do not impersonate or deceive others. No voice samples are included or committed.

## Dependencies and attribution
- Kyutai Pocket TTS: https://github.com/kyutai-labs/pocket-tts (model CC BY 4.0)
- pocket-tts-js 0.1.0: https://github.com/vlapky/pocket-tts-js (MIT)
- LAME JS 1.2.7: https://github.com/shijinyu/lamejs (LGPL-3.0; replaceable remote ES module)
- Vite build tool. The runtime fetches model files from Hugging Face and ONNX Runtime/MP3 encoder files from jsDelivr. Audio processing runs locally.
