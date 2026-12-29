from unittest import TestCase
from .lectures import parse_transcript, youtube_id


class Captions(TestCase):
    def test_formats(self):
        self.assertEqual(
            parse_transcript("1\n00:01:10,400 --> 00:01:20,000\nGravity")[
                0
            ].start_seconds,
            70.4,
        )
        self.assertEqual(parse_transcript("[00:12] Gravity")[0].start_seconds, 12)
        self.assertIsNone(parse_transcript("Gravity")[0].start_seconds)
        with self.assertRaises(ValueError):
            parse_transcript("01:20 --> 01:10\nInvalid")

    def test_youtube_start_time_is_returned_with_video_id(self):
        self.assertEqual(
            youtube_id(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s"
            ),
            ("dQw4w9WgXcQ", 90.0),
        )
        self.assertEqual(
            youtube_id("https://youtu.be/dQw4w9WgXcQ?t=2m5s").start_seconds,
            125.0,
        )

    def test_prose_arrow_is_not_treated_as_subtitle_timing(self):
        text = "The notation a --> b means that a maps to b."
        segments = parse_transcript(text)
        self.assertEqual(len(segments), 1)
        self.assertEqual(segments[0].text, text)
        self.assertIsNone(segments[0].start_seconds)

    def test_parenthesized_timestamp(self):
        segments = parse_transcript("(05:30) Gravity changes the motion.")
        self.assertEqual(segments[0].start_seconds, 330)
        self.assertEqual(segments[0].text, "Gravity changes the motion.")
