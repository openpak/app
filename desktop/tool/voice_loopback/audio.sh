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
# Under load the private Pulse socket can take several seconds to accept requests.
for attempt in {1..50}; do
  if pactl info >/dev/null 2>&1; then break; fi
  sleep .2
done
pactl load-module module-null-sink sink_name=synthetic
pactl load-module module-null-sink sink_name=receive sink_properties=device.description=Speakers
pactl load-module module-null-sink sink_name=alternate sink_properties=device.description=Headset
pactl load-module module-null-sink sink_name=blank
pactl load-module module-remap-source master=blank.monitor source_name=spare source_properties=device.description=Spare
pactl load-module module-remap-source master=synthetic.monitor source_name=mic source_properties=device.description=Primary
for attempt in {1..20}; do
  sleep .5
  pactl set-default-sink receive
  pactl set-default-source mic
  sleep .5
  if [[ $(pactl get-default-source) == mic && $(pactl get-default-sink) == receive ]]; then break; fi
done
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
ffmpeg -loglevel error -re -f lavfi -i "sine=frequency=523:sample_rate=48000:duration=85" -f s16le - | paplay --raw --rate=48000 --channels=1 -d synthetic &
ffmpeg -loglevel error -re -f lavfi -i "sine=frequency=880:sample_rate=48000:duration=85" -f s16le - | paplay --raw --rate=48000 --channels=1 -d blank &
timeout 80 python3 measure.py
