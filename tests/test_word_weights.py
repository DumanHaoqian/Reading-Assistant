"""Offline selection and offset regressions: python tests/test_word_weights.py."""

import logging
import sys
import unittest
from pathlib import Path

import jieba

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from word_weights import sentence_weights

jieba.setLogLevel(logging.ERROR)


def words(sentence, context=(), ranks=None):
    data = sentence.encode('utf-16-le')
    return [(data[start*2:end*2].decode('utf-16-le'), level)
            for start, end, level in sentence_weights(sentence, set(context), ranks or {})]


class WordWeightsTest(unittest.TestCase):
    def test_semantics_and_browser_offsets(self):
        sentence = '🌱在连续播放时，这台设备的续航未达到标称的 8 小时。'
        self.assertEqual(words(sentence, ['续航']), [('连续播放', 1), ('未达到', 2), ('8 小时', 2)])

    def test_nested_negation(self):
        self.assertEqual(words('这并非没有提高。', ranks={'提高': 1}), [('并非没有提高', 2)])

    def test_numeric_bound_and_compound_rate(self):
        self.assertEqual(words('用时不足 5%，速度达到 400–500 字/分钟。'),
                         [('不足 5%', 2), ('400–500 字/分钟', 2)])

    def test_shortages_and_overlaps(self):
        self.assertEqual(words('这并未显著提高，不能增加，也没有减少。',
                               ranks={'显著': 1, '提高': .3, '减少': .2}),
                         [('并未显著提高', 2), ('不能增加', 2)])
        self.assertEqual(words('哦。'), [])
        self.assertEqual(words('无法\uFFFC提高。'), [])

    def test_discourse_and_negation_do_not_become_standalone_highlights(self):
        self.assertEqual(words('比如，这里没有学籍。', ranks={'比如': 1, '这里': 1, '没有': 1, '学籍': .8}), [])
        self.assertEqual(words('某校升学率为70+%。'), [('70+%', 2)])

    def test_negative_measurement_and_plain_tex(self):
        self.assertEqual(words('续航并未超过 8 小时。'), [('并未超过 8 小时', 2)])
        sentence = r'🌟先计算 \mathrm{rate}_{\max}，续航未达到标称的 8 小时。'
        self.assertEqual(words(sentence, ranks={'mathrm': 1, 'rate': 1, 'max': 1}),
                         [('未达到', 2), ('8 小时', 2)])


if __name__ == '__main__':
    unittest.main()
