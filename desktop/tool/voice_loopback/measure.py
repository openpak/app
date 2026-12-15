"""Measure synthetic audio at the virtual output, without writing samples."""

import time, threading, subprocess, math, array, statistics

rec = subprocess.Popen(
    [
        "parec",
        "--raw",
        "-d",
        "receive.monitor",
        "--format=s16le",
        "--rate=16000",
        "--channels=1",
        "--latency-msec=40",
    ],
    stdout=subprocess.PIPE,
)
samples = []


def listen():
    while True:
        b = rec.stdout.read(3200)
        if not b:
            break
        a = array.array("h", b)
        samples.append((time.time(), math.sqrt(sum(x * x for x in a) / len(a))))


threading.Thread(target=listen, daemon=True).start()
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
results = {
    step: round(
        statistics.median(
            [r for t, r in samples if start + 1 < t < start + 2.9] or [-1]
        ),
        1,
    )
    for step, start in times.items()
}
print(p.wait(), results)
assert p.returncode == 0
with open("app.log") as log:
    assert "voice: " not in log.read(), "WebRTC signaling error"
assert all(
    results[k] > 20
    for k in ["heard", "restored", "undeafened", "normal", "reverse", "reverseAgain", "held"]
)
assert all(0 <= results[k] < 5 for k in ["silent", "deafened", "micOff", "waiting", "released", "quit"])
assert 0 <= results["quiet"] < 0.4 * results["normal"]
