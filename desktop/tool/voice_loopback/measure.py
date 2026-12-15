"""Measure synthetic audio at the virtual output, without writing samples."""

import time, threading, subprocess, math, array, statistics


def monitor(name):
    samples = []
    rec = subprocess.Popen(
        [
            "parec",
            "--raw",
            "-d",
            name,
            "--format=s16le",
            "--rate=16000",
            "--channels=1",
            "--latency-msec=40",
        ],
        stdout=subprocess.PIPE,
    )

    def listen():
        while True:
            b = rec.stdout.read(3200)
            if not b:
                break
            a = array.array("h", b)
            # Compare the two test tones after WebRTC processing.
            def energy(hz):
                coeff = 2 * math.cos(2 * math.pi * hz / 16000)
                prev = last = 0
                for sample in a:
                    prev, last = last, sample + coeff * last - prev
                return prev**2 + last**2 - coeff * prev * last

            rms = math.sqrt(sum(x * x for x in a) / len(a))
            samples.append((time.time(), rms, energy(880) > energy(523)))

    threading.Thread(target=listen, daemon=True).start()
    return rec, samples


rec, samples = monitor("receive.monitor")
alternate, headset = monitor("alternate.monitor")
p = subprocess.Popen(
    ["./testapp/build/linux/x64/release/bundle/openpak-community"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)
times = {}
with open("app.log", "w") as f:
    for s in p.stdout:
        f.write(s)
        f.flush()
        if "STEP " in s:
            step, t = s.split("STEP ")[-1].strip().split()
            times[step] = int(t) / 1000
rec.terminate()
rec.wait()
alternate.terminate()
alternate.wait()
results = {
    step: round(
        statistics.median(
            [r for t, r, _ in samples if start + 1 < t < start + 2.9] or [-1]
        ),
        1,
    )
    for step, start in times.items()
}
routed = statistics.median(
    [r for t, r, _ in headset if times.get("headset", 0) + 1 < t < times.get("headset", 0) + 2.9] or [-1]
)
print(p.wait(), results, "Headset", routed)
assert routed > 20
for step in ["spare", "primary"]:
    tones = [high for t, r, high in samples if times[step] + 1 < t < times[step] + 2.9 and r > 20]
    assert len(tones) >= 8 and statistics.median(tones) == (step == "spare"), (step, tones)
assert p.returncode == 0
with open("app.log") as log:
    assert "voice: " not in log.read(), "WebRTC signaling error"
assert all(
    results[k] > 20
    for k in ["heard", "restored", "undeafened", "normal", "reverse", "reverseAgain", "held", "speakers", "primary"]
)
assert all(0 <= results[k] < 5 for k in ["silent", "deafened", "micOff", "waiting", "released", "headset", "quit"])
# Noise suppression and automatic gain can drift over a continuous test tone.
# Compare against all full-volume windows on this same mic, sink and peer.
baseline = statistics.median(
    results[k] for k in ("heard", "restored", "undeafened", "normal", "speakers", "primary")
)
assert 0 < results["quiet"] < 0.4 * baseline
