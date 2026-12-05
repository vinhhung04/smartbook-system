import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from main import _generate_summary_vi_and_keywords

BOOK = {"title": "Bàn Có Năm Chỗ Ngồi", "authors": ["Nguyễn Nhật Ánh"], "description": "Truyện tuổi học trò.", "categories": ["Văn học Việt Nam"]}
PROSE = "Câu chuyện về tình bạn của năm học sinh lớp 8A2 cùng ngồi một bàn, kể bằng văn phong mộc mạc của Nguyễn Nhật Ánh."


def run(raw):
    with patch("main._call_text_llm", new=AsyncMock(return_value=(raw, True))):
        return asyncio.run(_generate_summary_vi_and_keywords(BOOK))


class SummaryViParsingTest(unittest.TestCase):
    def test_json_answer(self):
        summary, keywords, ok = run('{"summaryVi": "' + PROSE + '", "keywords": ["a", "b", "c"]}')
        self.assertTrue(ok)
        self.assertEqual(summary, PROSE)
        self.assertEqual(keywords, ["a", "b", "c"])

    def test_prose_then_cut_off_json_block_keeps_only_the_prose(self):
        # Seen live (FR-38 check): quoted prose, then a ```json block cut off by max_tokens.
        summary, _, ok = run('"' + PROSE + '"\n```json\n{\n  "summaryVi": "Câu chuyện')
        self.assertTrue(ok)
        self.assertEqual(summary, PROSE)

    def test_prose_then_complete_json_block_uses_the_json(self):
        summary, keywords, _ = run(PROSE + '\n```json\n{"summaryVi": "' + PROSE + '", "keywords": ["x", "y", "z"]}\n```')
        self.assertEqual(summary, PROSE)
        self.assertEqual(keywords, ["x", "y", "z"])


if __name__ == "__main__":
    unittest.main()
