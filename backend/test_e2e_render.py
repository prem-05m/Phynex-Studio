"""
End-to-End Real Sample Verification Test
Uploads real MP3 and Tamil LRC -> Creates project -> Renders full MP4 video -> Verifies video streams and timing with FFprobe.
"""

import os
import sys
import json
import time
import subprocess
import urllib.request
import urllib.parse
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

BASE_URL = "http://127.0.0.1:8000"

SAMPLE_AUDIO = Path(r"F:\This PC\Volume E\Projects\Android Apps\Devotion_hub\app\src\main\res\raw\aa_song1.mp3")

SAMPLE_LRC_TEXT = """[ti:Abirami Anthadhi - Verse 1]
[ar:Abirami Bhattar (அபிராமி பட்டர்)]
[al:Devotional Hymns]
[00:00.00]|| ஸ்ரீ அபிராமி அந்தாதி ||
[00:04.00]உதிக்கின்ற செங்கதிர் உச்சித் திலகம்
[00:10.50]உணர்வுடையோர் மதிக்கின்ற மாணிக்கம்
[00:17.00]மாதுளம்போது மலர்க்கமலை துதிக்கின்ற மின்கொடி
[00:24.00]மென்கடிக் குங்கும தோயம் என்ன
[00:31.00]விதிக்கின்ற மேனி அபிராமி என்தன் விழுத்துணையே
[00:39.00]|| திருச்சிற்றம்பலம் ||
"""

def main():
    print("=== STARTING END-TO-END RENDER PIPELINE TEST ===")
    assert SAMPLE_AUDIO.exists(), f"Sample audio missing: {SAMPLE_AUDIO}"
    print(f"Using Audio File: {SAMPLE_AUDIO} ({SAMPLE_AUDIO.stat().st_size} bytes)")

    # 1. Create Project
    req = urllib.request.Request(f"{BASE_URL}/api/projects", data=b"", headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req) as resp:
        proj_data = json.loads(resp.read().decode())
    project_id = proj_data["project_id"]
    print(f"1. Project Created: {project_id}")

    # 2. Upload MP3 and LRC using multipart/form-data
    boundary = "----WebKitFormBoundary7MA4YWxkTrZu0gW"
    body = bytearray()

    # Audio part
    audio_bytes = SAMPLE_AUDIO.read_bytes()
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(b'Content-Disposition: form-data; name="audio"; filename="aa_song1.mp3"\r\n')
    body.extend(b"Content-Type: audio/mpeg\r\n\r\n")
    body.extend(audio_bytes)
    body.extend(b"\r\n")

    # LRC part
    lrc_bytes = SAMPLE_LRC_TEXT.encode("utf-8")
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(b'Content-Disposition: form-data; name="lrc"; filename="abirami_verse1.lrc"\r\n')
    body.extend(b"Content-Type: text/plain; charset=utf-8\r\n\r\n")
    body.extend(lrc_bytes)
    body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode())

    req = urllib.request.Request(
        f"{BASE_URL}/api/projects/{project_id}/upload",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST"
    )
    with urllib.request.urlopen(req) as resp:
        upload_resp = json.loads(resp.read().decode())
    print(f"2. Upload Status: {upload_resp['status']}, Duration: {upload_resp['audio_info']['duration_seconds']}s")

    # 3. Verify Lyrics parsed
    req = urllib.request.Request(f"{BASE_URL}/api/projects/{project_id}/lyrics")
    with urllib.request.urlopen(req) as resp:
        lyrics_resp = json.loads(resp.read().decode())
    print(f"3. Parsed Lyrics Count: {len(lyrics_resp['lines'])} lines")
    print(f"   First Line: {lyrics_resp['lines'][0]['original_timestamp']} {lyrics_resp['lines'][0]['text']}")
    print(f"   Tamil Verse: {lyrics_resp['lines'][1]['original_timestamp']} {lyrics_resp['lines'][1]['text']}")

    # 4. Trigger Render
    style_payload = {
        "style": {
            "bg_color": "#0d0d14",
            "bg_gradient": "purple-dark",
            "font_family": "Noto Sans Tamil",
            "font_size": 64,
            "bold": False,
            "text_color": "#FFFFFF",
            "highlight_color": "#FFD700",
            "highlight_bg": "#3A1A7A",
            "shadow": True,
            "shadow_color": "#000000",
            "shadow_offset": [2, 2],
            "text_align": "center",
            "vertical_position": 0.5,
            "line_spacing": 1.4,
            "visible_lines": 3,
            "width": 1920,
            "height": 1080,
            "fps": 30
        }
    }
    req = urllib.request.Request(
        f"{BASE_URL}/api/projects/{project_id}/render",
        data=json.dumps(style_payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    with urllib.request.urlopen(req) as resp:
        render_init = json.loads(resp.read().decode())
    print(f"4. Render Job Started: {render_init}")

    # 5. Poll Render Progress
    start_time = time.time()
    last_pct = -1
    while True:
        with urllib.request.urlopen(f"{BASE_URL}/api/projects/{project_id}/render/status") as resp:
            status_data = json.loads(resp.read().decode())
        
        pct = round(status_data["progress"])
        if pct != last_pct:
            print(f"   Stage: {status_data['stage']:<24} Progress: {pct}% Elapsed: {status_data['elapsed']:.1f}s")
            last_pct = pct

        if status_data["status"] == "done":
            print(f"5. Video Render Completed Successfully in {time.time() - start_time:.1f} seconds!")
            break
        elif status_data["status"] in ("failed", "cancelled"):
            raise RuntimeError(f"Render failed: {status_data.get('error')}")

        time.sleep(1.0)

    # 6. Verify Output Video with FFprobe
    output_mp4 = Path(f"uploads/{project_id}_output.mp4")
    if not output_mp4.exists():
        output_mp4 = Path(f"outputs/{project_id}_output.mp4")
    
    print(f"6. Output MP4 File: {output_mp4} ({output_mp4.stat().st_size:,} bytes)")
    assert output_mp4.stat().st_size > 500000, "Output file too small!"

    # Probe details
    probe_cmd = [
        r"C:\Users\prem0\AppData\Local\Microsoft\WinGet\Links\ffprobe.exe",
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(output_mp4)
    ]
    p = subprocess.run(probe_cmd, capture_output=True, text=True)
    probe_data = json.loads(p.stdout)

    v_stream = next(s for s in probe_data["streams"] if s["codec_type"] == "video")
    a_stream = next(s for s in probe_data["streams"] if s["codec_type"] == "audio")
    duration = float(probe_data["format"]["duration"])

    print(f"   Video Stream: {v_stream['codec_name']} ({v_stream['width']}x{v_stream['height']} @ {v_stream.get('r_frame_rate')})")
    print(f"   Audio Stream: {a_stream['codec_name']} ({a_stream.get('sample_rate')}Hz, {a_stream.get('channels')} channels)")
    print(f"   Total MP4 Duration: {duration:.2f}s (Expected ~43s)")

    assert v_stream["codec_name"] == "h264", f"Expected h264, got {v_stream['codec_name']}"
    assert a_stream["codec_name"] == "aac", f"Expected aac, got {a_stream['codec_name']}"
    assert v_stream["width"] == 1920 and v_stream["height"] == 1080, "Resolution mismatch"
    assert abs(duration - 42.98) < 1.5, f"Duration mismatch: {duration}"

    # 7. Test Download Endpoint
    download_req = urllib.request.Request(f"{BASE_URL}/api/projects/{project_id}/download")
    with urllib.request.urlopen(download_req) as resp:
        download_bytes = resp.read()
    print(f"7. Download Endpoint Verified: Received {len(download_bytes):,} bytes, Content-Type: {resp.headers.get('Content-Type')}")

    print("\nALL VERIFICATION CRITERIA PASSED! REAL SYNCHRONIZED MP4 PRODUCED AND VERIFIED!")

if __name__ == "__main__":
    main()
