"""Cut short how-to videos for the simulator from RoboticGen/obo-educational-videos.

Uses only finished media committed in that repo: the episode "Learn with Obo E01: the light
won't turn on" has its character clips (assets/clips/*.mp4) and its voice lines
(audio/vo/n_<line>.wav). Each video here is a few of those shots, each held for exactly its
voice line, plus WebVTT captions from docs/lines-text.json. ffmpeg only; no repo code runs.

  python3 tools/build_videos.py /path/to/obo-educational-videos
"""

import json
import os
import subprocess
import sys
import tempfile

REPO = os.path.abspath(sys.argv[1])
EP = os.path.join(REPO, "projects/learn-with-obo/e01-light-wont-turn-on")
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "videos")

# (shot clip, voice line index) — shot/line pairs from the episode's timeline.py
VIDEOS = {
    "circuit": {
        "topic": "led",
        "title": "What makes a light turn on?",
        "caption": "Electricity needs a complete loop, called a circuit, to light a lamp or an LED.",
        "shots": [("master-asks", 6), ("obo-battery", 7), ("master-asks-2", 8), ("master-explains", 10), ("obo-loop", 13), ("master-circuit", 14)],
    },
    "switch": {
        "topic": "button",
        "title": "What is a switch?",
        "caption": "A button is a switch: a gap in the circuit that you open and close.",
        "shots": [("master-gap", 19), ("obo-paperclip", 20), ("master-proud", 21)],
    },
}


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(r.stdout.strip())


def vtt_time(t):
    return f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{t % 60:06.3f}"


def main():
    os.makedirs(OUT, exist_ok=True)
    lines = json.load(open(os.path.join(EP, "docs/lines-text.json")))
    manifest = []
    tmp = tempfile.mkdtemp()
    for vid, spec in VIDEOS.items():
        parts, cues, t = [], [], 0.0
        for i, (shot, line) in enumerate(spec["shots"]):
            vo = os.path.join(EP, f"audio/vo/n_{line}.wav")
            d = duration(vo) + 0.35
            seg = os.path.join(tmp, f"{vid}-{i}.mp4")
            # hold the shot (looping it if the line is longer) for exactly the voice line
            subprocess.run([
                "ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-i", os.path.join(EP, f"assets/clips/{shot}.mp4"),
                "-i", vo, "-t", f"{d:.3f}", "-map", "0:v", "-map", "1:a",
                "-vf", "scale=960:-2,fps=24,format=yuv420p", "-af", "apad,aresample=48000",
                "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-c:a", "aac", "-b:a", "80k", "-ac", "1", seg,
            ], check=True)
            parts.append(seg)
            cues.append((t, t + d - 0.2, lines[line]))
            t += d
        listing = os.path.join(tmp, f"{vid}.txt")
        open(listing, "w").write("".join(f"file '{p}'\n" for p in parts))
        out = os.path.join(OUT, f"{vid}.mp4")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listing, "-c", "copy", "-movflags", "+faststart", out], check=True)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1.0", "-i", out, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "6", os.path.join(OUT, f"{vid}.jpg")], check=True)
        with open(os.path.join(OUT, f"{vid}.vtt"), "w") as fh:
            fh.write("WEBVTT\n\n" + "\n".join(f"{vtt_time(a)} --> {vtt_time(b)}\n{text}\n" for a, b, text in cues))
        manifest.append({"id": vid, "topic": spec["topic"], "title": spec["title"], "caption": spec["caption"], "duration": round(t, 1),
                         "source": "RoboticGen/obo-educational-videos projects/learn-with-obo/e01-light-wont-turn-on"})
        print(f"{vid}: {t:.1f}s, {os.path.getsize(out) / 1e6:.2f} MB")
    json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
