"""cover title checks, caption (only from the script), handle, deterministic variants. No render here."""
import json, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import cover  # noqa: E402

S = "Google دَارْ خِيَارْ جْدِيدْ: تْقْدَرْ تْمْنَعْ الـ AI يْتَدَّرَّبْ بِالبَحْثْ دْيَالْكْ.\nGoogle كَتْقُولْ بْلِّي المِيدْيَا الجَّايَة يْمْكْنْ بَاقِي تْتْخْدَمْ فْالتَّدْرِيبْ.\nوَاشْ نْتَا غَادِي تْمْنَعْ التَّدْرِيبْ؟\nوْتَابَعْ عْلَاشْ دُوتْ إِي آيْ."


class Title(unittest.TestCase):
    def test_ok(self):
        self.assertEqual(cover.title_problems("تقدر تمنع الـ AI يتدرب بالبحث", S), [])

    def test_words_harakat(self):
        self.assertTrue(any("3 حتى 6" in p for p in cover.title_problems("Google جديد", S)))
        self.assertTrue(any("حركات" in p for p in cover.title_problems("تْمْنَعْ الـ AI يتدرب", S)))

    def test_new_facts(self):
        p = cover.title_problems("Gmail غادي يمسح 80 حساب", S)
        self.assertTrue(any("80" in x for x in p) and any("Gmail" in x for x in p))
        self.assertEqual(cover.title_problems("80 فالمية دابا ف Google", S, numbers=[{"digits": "80%"}])[:1], [])

    def test_quant_and_hedge(self):
        self.assertTrue(any("كلشي" in p for p in cover.title_problems("كلشي غادي يتبدل ف Google", S)))
        self.assertTrue(any("يمكن" in p for p in cover.title_problems("الميديا الجاية تتخدم فالتدريب", S)))
        self.assertEqual(cover.title_problems("الميديا الجاية يمكن تتخدم فالتدريب", S), [])


class Caption(unittest.TestCase):
    def setUp(self):
        self.d = pathlib.Path(__file__).parent / "_cover_job"
        self.d.mkdir(exist_ok=True)
        (self.d / "script.txt").write_text(S)

    def tearDown(self):
        (self.d / "script.txt").unlink()
        self.d.rmdir()

    def test_caption(self):
        for st in ("short", "list"):
            c = cover.caption(self.d, st)
            self.assertEqual(c["problems"], [])
            self.assertIn("تابع @3lach.ai", c["text"])
            self.assertEqual(len([w for w in c["text"].split() if w.startswith("#")]), 5)
            self.assertNotRegex(c["text"], r"[ً-ْ]")
            self.assertIn("يمكن", c["text"])            # the caveat of the script is kept
            self.assertEqual(c["question"], "واش نتا غادي تمنع التدريب؟")

    def test_html(self):
        self.assertEqual(cover.telegram_caption_html("a<b>&"), "<pre>a&lt;b&gt;&amp;</pre>")


class Misc(unittest.TestCase):
    def test_handle(self):
        self.assertEqual(cover.handle(), "@3lach.ai")
        for bad in ("3lach.ai", "@3lach.", "@a..b", "@A b"):
            self.assertIsNone(cover.HANDLE_RE.match(bad))

    def test_scene_rank_deterministic(self):
        b = {"segments": [{"id": "S01", "type": "HookTitle", "said": "Google دار خيار"}, {"id": "S02", "type": "Statement", "said": "البحث ديالك"},
                          {"id": "S03", "type": "QuestionCard", "said": "واش"}]}
        k = {"S01": "bespoke", "S02": "library", "S03": "bespoke"}
        r = cover.rank_scenes(b, k, "البحث ديالك ف Google")
        self.assertEqual(r, cover.rank_scenes(b, k, "البحث ديالك ف Google"))
        self.assertEqual(r[0], "S01")              # bespoke first
        self.assertNotIn("S03", r)                 # never the question card

    def test_imperative_title_refused(self):
        self.assertTrue(any("أمر" in p for p in cover.title_problems("تمنع الـ AI يتدرب بالبحث ديالك", S)))
        self.assertEqual(cover.title_problems("تقدر تمنع الـ AI يتدرب ببحثك", S), [])


if __name__ == "__main__":
    unittest.main()
