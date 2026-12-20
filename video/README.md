# Demo video source

The Pileup demo video (about 3 minutes), built with [Remotion](https://www.remotion.dev/). Only source lives here; screenshots, narration audio and renders are regenerated.

- `src/ColdOpen.tsx`: the desk story, told on text cards over nine requests on a three-day timeline.
- `src/Video.tsx`: the timeline. `SHOTS` is the single source of timing; each shot's length follows its narration.
- `src/Cards.tsx`, `src/Close.tsx`: the spike-versus-slow-pile card, the two-layers diagram, the proof numbers and the closing rhyme.
- `src/Subs.tsx`: narration clips and burned-in captions.
- `scripts/capture-load.mjs`: films a demo load on an empty project (a 2x screenshot every 20 seconds).
- `scripts/capture-scenes.mjs`: captures the queue, pile, pull-out, fold, send, portal, verify and Rovo screens from the live install, with element boxes for the camera.
- `scripts/tts_batch.py`: narration from `voice.json` with Kokoro (`af_heart`), run locally.

Product screens are real captures from the production install on the demo site; every request in them is invented demo data. Colours and type follow the product: Jira's light theme and Pileup's own timeline colours.

```sh
npm i
python scripts/tts_batch.py voice.json public/voice     # needs kokoro-onnx and its model files
npx remotion render src/index.ts Pileup out/pileup.mp4
```
