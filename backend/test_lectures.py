from unittest import TestCase
from .lectures import parse_transcript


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
