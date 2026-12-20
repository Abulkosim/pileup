import sys, json, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
k = Kokoro("kokoro-v1.0.onnx", "voices-v1.0.bin")
lines = json.load(open(sys.argv[1])); outdir = sys.argv[2]; only = set(sys.argv[3:])
meta = {}
for key, text in lines.items():
    if only and key not in only: continue
    s, sr = k.create(text, voice="af_heart", speed=0.94, lang="en-us")
    # trim leading/trailing silence
    a = np.abs(s); idx = np.where(a > 0.01)[0]
    s = s[max(0, idx[0]-480): idx[-1]+2400]
    sf.write(f"{outdir}/{key}.wav", s, sr); meta[key] = round(len(s)/sr, 2)
    print(key, meta[key])
