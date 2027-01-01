"""
Sintaxe do corpo da matéria (ADR-061): o servidor e o site dão os mesmos erros.

Os casos ficam num arquivo só, que o vitest também lê. Comando ou mensagem nova
entra lá primeiro, e os dois parsers têm de concordar.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from apps.articles.body_syntax import body_errors

CASES = json.loads((
    Path(__file__).resolve().parents[4]
    / 'src' / 'utils' / '__tests__' / 'articleBodyCases.json'
).read_text(encoding='utf-8'))


@pytest.mark.parametrize('case', CASES['cases'], ids=lambda case: case['name'])
def test_shared_cases(case):
    assert body_errors(case['body'], CASES['articles'], CASES['photos']) == case['errors']


@pytest.mark.parametrize('body', [
    '\\textbf{' * 100_000,
    '\\textbf{' * 100_000 + '}' * 100_000,
    '{' * 800_000,
    '\\begin{quote}' * 60_000,
    '\\begin{quote}x\\end{quote}' * 30_000,
    'x\n\n' * 250_000,
    '\n' + ' ' * 800_000,
    '\\x ' * 250_000,
    '\\begin{video}\\url{https://youtube.com/watch?' + 'a&' * 400_000 + '}\\end{video}',
    '\\begin{figure}' + '\\image{x}' * 100_000 + '\\end{figure}',
], ids=['abre', 'abre e fecha', 'chaves', 'blocos abertos', 'blocos colados',
        'parágrafos', 'espaços', 'erros', 'endereço comprido', 'fotos demais'])
def test_hostile_text_does_not_stall_the_server(body):
    """800 KB escolhidos para explodir um parser ingênuo, por pilha ou por tempo."""
    start = time.perf_counter()
    body_errors(body, [], [])
    assert time.perf_counter() - start < 5
