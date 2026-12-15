#!/usr/bin/env bash
set -eu
test "$VOICE_LOOPBACK" = isolated
cd "$VLAB"
test ! -e /dev/snd
ip link add test0 type dummy
ip address add 192.0.2.1/24 dev test0
ip link set test0 up
ip route add default dev test0
pipewire >pipewire.log 2>&1 &
sleep .6
wireplumber -p policy >wire.log 2>&1 &
pipewire-pulse >pulse.log 2>&1 &
sleep 1
pactl load-module module-null-sink sink_name=synthetic
pactl load-module module-null-sink sink_name=receive
pactl set-default-sink receive
pactl load-module module-remap-source master=synthetic.monitor source_name=mic
sleep 1
pactl set-default-source mic
sleep .5
pactl list sources short
pactl get-default-source
pactl get-default-sink
test "$(pactl get-default-source)" = mic
test "$(pactl get-default-sink)" = receive
if test -f feed.py; then
  timeout 90 "$VIDEO_PYTHON" -u feed.py
  grep -F 'VIDEO RENDERED 640x480' app.log
  grep -F 'STOPPED' app.log
  exit 0
fi
ffmpeg -loglevel error -re -f lavfi -i "sine=frequency=523:sample_rate=48000:duration=65" -f s16le - | paplay --raw --rate=48000 --channels=1 -d synthetic &
timeout 60 python3 measure.py
