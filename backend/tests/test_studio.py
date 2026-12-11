"""
Automated Test Suite for Phynex Lyric Studio
Tests LRC parsing, multi-timestamps, Unicode/Tamil support, active line seeking,
system dependency health, project persistence, and slide interval generation.
"""

import os
import unittest
from pathlib import Path

from app.services.lrc_parser import parse_lrc, get_active_line_index, serialize_lrc, LrcLine
from app.services.dependency_service import get_system_health, resolve_ffmpeg_path, resolve_ffprobe_path
from app.services.lyric_renderer import render_frame, LyricStyle, _is_tamil_text
from app.services.video_renderer import _build_slide_intervals
from app.models.store import create_project, get_project, list_projects, delete_project, _load_projects


class TestLrcParser(unittest.TestCase):
    def test_standard_lrc(self):
        sample = """[ti:Test Title]
[ar:Test Artist]
[00:02.50]First line of the song
[00:06.10]Second line of the song
[00:10.00]Third line
"""
        parsed = parse_lrc(sample)
        self.assertEqual(parsed.metadata.title, "Test Title")
        self.assertEqual(parsed.metadata.artist, "Test Artist")
        self.assertEqual(len(parsed.lines), 3)
        self.assertAlmostEqual(parsed.lines[0].time_seconds, 2.50, places=2)
        self.assertAlmostEqual(parsed.lines[1].time_seconds, 6.10, places=2)
        self.assertEqual(parsed.lines[0].text, "First line of the song")

    def test_multiple_timestamps_per_line(self):
        sample = """[00:03.00][00:09.50]Repeated chorus line
[00:15.00]Outro line
"""
        parsed = parse_lrc(sample)
        self.assertEqual(len(parsed.lines), 3)
        # Should be sorted chronologically
        self.assertAlmostEqual(parsed.lines[0].time_seconds, 3.00, places=2)
        self.assertAlmostEqual(parsed.lines[1].time_seconds, 9.50, places=2)
        self.assertAlmostEqual(parsed.lines[2].time_seconds, 15.00, places=2)
        self.assertEqual(parsed.lines[0].text, "Repeated chorus line")
        self.assertEqual(parsed.lines[1].text, "Repeated chorus line")

    def test_tamil_unicode_support(self):
        tamil_sample = """[ti:அபிராமி அந்தாதி]
[ar:அபிராமி பட்டர்]
[00:00.00]|| ஸ்ரீ அபிராமி அந்தாதி ||
[00:05.50]தாரமர் கொன்றையும் செண்பக மாலையுஞ் சாத்தும்தில்லை
[00:12.30]ஊரர் தம் பாகத்து உமை மைந்தனே !
"""
        parsed = parse_lrc(tamil_sample)
        self.assertEqual(parsed.metadata.title, "அபிராமி அந்தாதி")
        self.assertEqual(len(parsed.lines), 3)
        self.assertTrue(_is_tamil_text(parsed.lines[1].text))
        self.assertIn("கொன்றையும்", parsed.lines[1].text)

    def test_invalid_and_blank_lines(self):
        sample = """[ti:Corrupted Sample]

[invalid-tag]
[99:99.99]Valid syntax large time
Some random text without brackets
[00:04.00]Valid line
"""
        parsed = parse_lrc(sample)
        self.assertTrue(len(parsed.lines) >= 1)
        self.assertTrue(len(parsed.warnings) > 0)

    def test_serialize_and_roundtrip(self):
        sample = """[ti:Roundtrip]
[ar:Artist]

[00:01.00]Line 1
[00:05.50]Line 2"""
        parsed = parse_lrc(sample)
        serialized = serialize_lrc(parsed)
        self.assertIn("[ti:Roundtrip]", serialized)
        self.assertIn("[00:01.00]Line 1", serialized)


class TestTimestampSelection(unittest.TestCase):
    def setUp(self):
        self.lines = [
            LrcLine(time_seconds=2.0, text="Line 1", original_timestamp="[00:02.00]"),
            LrcLine(time_seconds=5.0, text="Line 2", original_timestamp="[00:05.00]"),
            LrcLine(time_seconds=10.0, text="Line 3", original_timestamp="[00:10.00]"),
            LrcLine(time_seconds=15.0, text="Line 4", original_timestamp="[00:15.00]"),
        ]

    def test_seeking_before_first_line(self):
        self.assertEqual(get_active_line_index(self.lines, 0.0), -1)
        self.assertEqual(get_active_line_index(self.lines, 1.99), -1)

    def test_seeking_exact_and_within_line(self):
        self.assertEqual(get_active_line_index(self.lines, 2.0), 0)
        self.assertEqual(get_active_line_index(self.lines, 4.99), 0)
        self.assertEqual(get_active_line_index(self.lines, 5.0), 1)
        self.assertEqual(get_active_line_index(self.lines, 9.99), 1)
        self.assertEqual(get_active_line_index(self.lines, 10.0), 2)

    def test_seeking_after_last_line(self):
        self.assertEqual(get_active_line_index(self.lines, 20.0), 3)

    def test_empty_lines(self):
        self.assertEqual(get_active_line_index([], 5.0), -1)


class TestDependencyHealth(unittest.TestCase):
    def test_health_check_payload(self):
        health = get_system_health()
        self.assertIn("status", health)
        self.assertTrue(health["ffmpeg"]["available"])
        self.assertIsNotNone(health["ffmpeg"]["version"])
        self.assertTrue(health["ffprobe"]["available"])
        self.assertTrue(health["pillow"]["available"])
        self.assertTrue(health["can_render_video"])
        self.assertTrue(len(health["fonts"]) > 0)

    def test_ffmpeg_and_ffprobe_executables_exist(self):
        ffmpeg_p = resolve_ffmpeg_path()
        ffprobe_p = resolve_ffprobe_path()
        self.assertIsNotNone(ffmpeg_p)
        self.assertIsNotNone(ffprobe_p)
        self.assertTrue(os.path.exists(ffmpeg_p))
        self.assertTrue(os.path.exists(ffprobe_p))


class TestProjectStorePersistence(unittest.TestCase):
    def test_create_touch_and_persist(self):
        p = create_project()
        pid = p.project_id
        p.audio_filename = "test_song.mp3"
        p.style = {"font_size": 80, "text_color": "#FFD700"}
        p.touch()

        # Reload store to test disk persistence
        _load_projects()
        loaded = get_project(pid)
        self.assertIsNotNone(loaded)
        self.assertEqual(loaded.audio_filename, "test_song.mp3")
        self.assertEqual(loaded.style["font_size"], 80)

        # Cleanup
        delete_project(pid)
        self.assertIsNone(get_project(pid))


class TestSlideIntervals(unittest.TestCase):
    def test_intervals_coverage(self):
        lines = [
            LrcLine(time_seconds=3.0, text="L1", original_timestamp="[00:03.00]"),
            LrcLine(time_seconds=7.0, text="L2", original_timestamp="[00:07.00]"),
            LrcLine(time_seconds=12.0, text="L3", original_timestamp="[00:12.00]"),
        ]
        style = LyricStyle(visible_lines=3)
        duration = 20.0
        slides = _build_slide_intervals(lines, duration, style)

        self.assertTrue(len(slides) >= 3)
        # First slide starts at 0.0
        self.assertEqual(slides[0][0], 0.0)
        # Last slide covers up to duration
        self.assertAlmostEqual(slides[-1][1], duration, places=1)


class TestTamilFrameRender(unittest.TestCase):
    def test_render_tamil_frame(self):
        style = LyricStyle(
            font_family="Noto Sans Tamil",
            font_size=60,
            text_color="#FFFFFF",
            highlight_color="#FFD700",
            visible_lines=3,
            width=1280,
            height=720,
        )
        lines = [
            "கலியுக தெய்வமே கந்தனுக்கு மூத்தோனே",
            "மூஷிக வாகனனே மூலப் பொருளோனே",
            "ஸ்கந்தகுரு கவசத்தை கலிதோஷம் நீங்கிடவே",
        ]
        img = render_frame(lines, 1, style)
        self.assertEqual(img.size, (1280, 720))


if __name__ == "__main__":
    unittest.main()
