"""Serve synthetic green video to the sandboxed Flutter peer."""

import asyncio
import pathlib
from aiortc import (
    RTCPeerConnection,
    RTCConfiguration,
    VideoStreamTrack,
    RTCSessionDescription,
)


async def run():
    p = RTCPeerConnection(RTCConfiguration(iceServers=[]))
    p.addTrack(VideoStreamTrack())
    await p.setLocalDescription(await p.createOffer())
    pathlib.Path("offer.sdp").write_text(p.localDescription.sdp)
    print("Synthetic video source ready")
    with open("app.log", "w") as log:
        player = await asyncio.create_subprocess_exec(
            "./testapp/build/linux/x64/release/bundle/openpak-community",
            stdout=log,
            stderr=asyncio.subprocess.STDOUT,
        )
    while (
        not pathlib.Path("answer.sdp").exists()
        or not pathlib.Path("answer.sdp").stat().st_size
    ):
        if player.returncode is not None:
            raise RuntimeError("Flutter stopped before answering")
        await asyncio.sleep(0.1)
    await p.setRemoteDescription(
        RTCSessionDescription(sdp=pathlib.Path("answer.sdp").read_text(), type="answer")
    )
    status = await player.wait()
    await p.close()
    if status:
        raise RuntimeError(f"Flutter exited with {status}")


asyncio.run(run())
