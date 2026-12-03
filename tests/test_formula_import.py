import runpy
import unittest
from pathlib import Path

from bs4 import BeautifulSoup


importer = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/import-zhihu.py"))


class FormulaImportTest(unittest.TestCase):
    def test_mathjax_and_unloaded_equations_keep_original_boundaries(self):
        html = r'''<p>若<span class="ztext-math" data-tex="x_0"><svg></svg>
            <math><msub><mi>x</mi><mn>0</mn></msub></math></span>成立。</p>
            <p><span data-eeimg="2" class="ztext-math" data-tex="\frac{a}{b}"></span></p>'''
        body = BeautifulSoup(importer["clean_body"](BeautifulSoup(html, "html.parser"), {}, ""), "html.parser")
        inline, display = body.select("[data-tex]")
        self.assertEqual(inline["data-tex"], "x_0")
        self.assertEqual(inline.parent.get_text(), "若x0成立。")
        self.assertEqual((display["data-display"], display.text), ("block", r"\frac{a}{b}"))
        self.assertIsNone(body.svg)

    def test_equation_images_are_not_counted_as_missing_photos(self):
        soup = BeautifulSoup(r'<p><img class="ee_img" alt="\theta"/><img src="https://pic.zhimg.com/a.jpg"/></p>', "html.parser")
        self.assertEqual(len(list(importer["visible_images"](soup))), 1)
        body = BeautifulSoup(importer["clean_body"](soup, {("https://pic.zhimg.com/a.jpg",): "assets/feed/a.jpg"}, ""), "html.parser")
        self.assertEqual(body.select_one("[data-tex]").text, r"\theta")
        self.assertEqual(body.img["src"], "assets/feed/a.jpg")
