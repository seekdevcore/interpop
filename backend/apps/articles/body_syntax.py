"""
Erros de sintaxe do corpo da matéria (ADR-061).

O site tem o mesmo parser em `src/utils/articleBody.ts`, que também desenha o
texto. Aqui só interessam os erros. Os dois passam pelos mesmos casos
(`src/utils/__tests__/articleBodyCases.json`): mudou um lado, muda o outro.

O texto é percorrido uma vez só, sem voltar atrás, e a recursão tem limite: um
corpo malicioso custa tempo proporcional ao tamanho e não estoura a pilha.
"""
from __future__ import annotations

import re
from collections.abc import Collection

MAX_DEPTH = 5

# Espaços por extenso: `\s` e `strip()` não são iguais no Python e no JavaScript.
_SPACES = ' \t\n\u00a0'
_SPACE = re.compile(r'[ \t\n\u00a0]*')
_BLANK_LINE = re.compile(r'\n[ \t\u00a0]*\n')
_COMMAND = re.compile(r'\\([a-zA-Z]+)')
_MARKER = re.compile(r'\\(begin|end)\{([^{}\n]*)\}')
_BRACE = re.compile(r'[{}]')
_ARTICLE = re.compile(r'\\artigo\{([^{}]*)\}')
_IMAGE = re.compile(r'\\image\{([^{}]*)\}')

_HREF = re.compile(r'https?://[^\x00-\x20\x7f-\xa0]+', re.ASCII | re.IGNORECASE)
_SLUG = re.compile(r'[-\w]+')
_VIDEOS = [re.compile(pattern, re.ASCII | re.IGNORECASE) for pattern in (
    r'https://(?:(?:www\.|m\.)?youtube\.com/(?:watch\?(?:[^#]*&)?v=|embed/|shorts/|live/)'
    r'|youtu\.be/)[A-Za-z0-9_-]{11}(?=[?&#/]|$)',
    r'https://(?:www\.)?vimeo\.com/(?:channels/[A-Za-z0-9_-]+/)?[0-9]{1,20}'
    r'(?:/[0-9a-f]{1,40})?/?(?=[?#]|$)',
    r'https://player\.vimeo\.com/video/[0-9]{1,20}(?:\?h=[0-9a-f]{1,40})?(?=[?&#]|$)',
)]

# Blocos de mídia: o comando que aponta a mídia, além da legenda.
_MEDIA = {'video': 'url', 'figure': 'image'}
_LINKS = ('tag', 'artigo', 'href')
_PLACE = {
    'url': r'\begin{video}',
    'image': r'\begin{figure}',
    'caption': r'\begin{figure} ou \begin{video}',
}
_ARGUMENTS = {'textbf': 1, 'textit': 1, 'tag': 2, 'artigo': 2, 'href': 2}

_FILE = r'\file não é aceito; use \url{…} com um link do YouTube ou do Vimeo'
_NO_CAPTION = r'falta o \caption{…} com a descrição e o crédito da foto'
_VIDEO_URL = r'o \url{…} precisa ser o link https de um vídeo do YouTube ou do Vimeo'
_HREF_URL = r'\href precisa de um endereço sem espaços que comece com https:// ou http://'
_TAG_SLUG = r'\tag aceita só letras minúsculas, números e hífen no primeiro campo'


def _missing_text(name):
    return rf'falta o texto entre chaves em \{name}' + '{…}' * _ARGUMENTS.get(name, 1)


def _missing_brace(name):
    return rf'falta fechar a chave de \{name}' + '{'


def _normalize(body: str) -> str:
    return body.replace('\r\n', '\n').replace('\r', '\n')


def linked_articles(body: str) -> set[str]:
    r"""Endereços citados em `\artigo`, para buscar todos numa consulta só."""
    return {match[1].strip(_SPACES) for match in _ARTICLE.finditer(_normalize(body))}


def linked_images(body: str) -> set[str]:
    r"""Nomes de foto citados em `\image`."""
    return {match[1].strip(_SPACES) for match in _IMAGE.finditer(_normalize(body))}


def body_errors(
    body: str, articles: Collection[str], photos: Collection[str],
) -> list[str]:
    """Erros do corpo, na ordem do texto.

    `articles`: endereços que existem. `photos`: nomes da biblioteca da matéria.
    """
    return _Parser(_normalize(body), articles, photos).run()


class _Cursor:
    """Primeiro trecho a partir de uma posição. Só anda para a frente."""

    def __init__(self, matches):
        self.matches = list(matches)
        self.index = 0

    def __call__(self, position):
        while self.index < len(self.matches) and self.matches[self.index].start() < position:
            self.index += 1
        return self.matches[self.index] if self.index < len(self.matches) else None


class _Parser:
    def __init__(self, src, articles, photos):
        self.src = src
        self.articles = articles
        self.photos = photos
        self.errors = []
        self.commands = _Cursor(_COMMAND.finditer(src))
        self.markers = _Cursor(_MARKER.finditer(src))
        self.begins = _Cursor(m for m in _MARKER.finditer(src) if m[1] == 'begin')
        self.blanks = _Cursor(_BLANK_LINE.finditer(src))
        self.closing = {}
        opened = []
        for brace in _BRACE.finditer(src):
            if brace[0] == '{':
                opened.append(brace.start())
            elif opened:
                self.closing[opened.pop()] = brace.start()

    def run(self):
        self.blocks()
        lines, line, position = [], 1, 0
        for start, message in sorted(self.errors, key=lambda error: error[0]):
            line += self.src.count('\n', position, start)
            position = start
            lines.append(f'Linha {line}: {message}')
        return lines

    # ── Apoio ────────────────────────────────────────────────────────────────
    def error(self, start, message):
        self.errors.append((start, message))

    def skip(self, start):
        return _SPACE.match(self.src, start).end()

    def trim(self, start, end):
        while end > start and self.src[end - 1] in _SPACES:
            end -= 1
        return end

    def line_end(self, start, end):
        found = self.src.find('\n', start, end)
        return end if found == -1 else found

    def group(self, start, end):
        """Fim do `{…}` que começa em `start`: None sem chave, -1 sem fechar."""
        if start >= end or self.src[start] != '{':
            return None
        close = self.closing.get(start, end)
        return close if close < end else -1

    def after_groups(self, start, end):
        while (close := self.group(start, end)) not in (None, -1):
            start = close + 1
        return start

    def paragraph_end(self, start, end):
        """Linha em branco ou próximo bloco, o que vier antes."""
        stops = (self.blanks(start), self.begins(start))
        return min([end, *(stop.start() for stop in stops if stop)])

    # ── Blocos ───────────────────────────────────────────────────────────────
    def blocks(self):
        end = len(self.src)
        position = self.skip(0)
        while position < end:
            marker = self.markers(position)
            if marker and marker.start() == position and marker[1] == 'begin':
                position = self.environment(marker, end)
            else:
                stop = self.paragraph_end(position, end)
                self.paragraph(position, self.trim(position, stop))
                position = stop
            position = self.skip(position)

    def paragraph(self, start, end):
        command = self.commands(start)
        if command and command.start() == start and command[1] in ('section', 'subsection'):
            close = self.group(command.end(), end)
            if close == end - 1:
                if self.skip(command.end() + 1) < close:
                    self.inline(command.end() + 1, close)
                else:
                    self.error(start, _missing_text(command[1]))
                return
        self.inline(start, end)

    def environment(self, marker, end):
        start, name = marker.start(), marker[2]
        following = self.markers(start + 1)
        closed = following and following[1] == 'end' and following[2] == name
        if name != 'quote' and name not in _MEDIA:
            self.error(start, rf'o bloco \begin{{{name}}} não existe; veja o guia de sintaxe')
        elif not closed:
            self.error(start, rf'falta fechar com \end{{{name}}}')
        elif name == 'quote':
            self.quote(start, marker.end(), following.start())
        else:
            self.media(name, start, marker.end(), following.start())
        return following.end() if closed else self.paragraph_end(start + 1, end)

    def quote(self, begin, start, end):
        if self.src[start] == '[':
            close = self.src.find(']', start, self.line_end(start, end))
            if close == -1:
                self.error(begin, r'falta fechar o colchete da autoria em \begin{quote}[')
                return
            self.inline(start + 1, close)
            start = close + 1
        position = self.skip(start)
        if position >= end:
            self.error(begin, r'falta o texto dentro de \begin{quote}')
        while position < end:
            stop = self.paragraph_end(position, end)
            self.inline(position, self.trim(position, stop))
            position = self.skip(stop)

    def media(self, block, begin, start, end):
        source = _MEDIA[block]
        accepted = (source, 'caption', 'file') if block == 'video' else (source, 'caption')
        seen = set()
        has_caption = False
        position = self.skip(start)
        while position < end:
            command = self.commands(position)
            name = command[1] if command and command.start() == position else ''
            if name not in accepted or name in seen:
                # Um aviso basta: o resto do bloco costuma ser a mesma confusão.
                if 'stray' not in seen:
                    self.error(position, rf'dentro de \begin{{{block}}} só cabem '
                                         rf'um \{source}{{…}} e um \caption{{…}}')
                seen.add('stray')
                following = self.commands(position + 1)
                position = min(following.start(), end) if following else end
                continue
            seen.add(name)
            close = self.group(command.end(), end)
            if name == 'file':
                self.error(position, _FILE)
            elif close is None:
                self.error(position, _missing_text(name))
                has_caption = has_caption or name == 'caption'
            elif close == -1:
                self.error(position, _missing_brace(name))
                return
            elif name == 'caption':
                has_caption = self.skip(command.end() + 1) < close
                self.inline(command.end() + 1, close)
            elif name == 'image':
                self.image(position, command.end() + 1, close)
            elif not self.is_video(command.end() + 1, close):
                self.error(position, _VIDEO_URL)
            position = self.skip(
                self.line_end(position, end) if close in (None, -1) else close + 1)
        if not seen & {source, 'file', 'stray'}:
            self.error(begin, r'falta o \image{…} com o nome do arquivo' if block == 'figure'
                       else r'falta o \url{…} do vídeo')
        elif block == 'figure' and not has_caption and 'stray' not in seen:
            self.error(begin, _NO_CAPTION)

    def image(self, position, start, end):
        start = self.skip(start)
        name = self.src[start:self.trim(start, end)]
        if not name:
            self.error(position, r'falta o nome do arquivo em \image{…}')
        elif name not in self.photos:
            self.error(position, f'a imagem “{name}” não está na biblioteca de mídia')

    def is_video(self, start, end):
        start = self.skip(start)
        url = self.src[start:self.trim(start, end)]
        return bool(_HREF.fullmatch(url)) and any(video.match(url) for video in _VIDEOS)

    # ── Texto corrido ────────────────────────────────────────────────────────
    def inline(self, start, end, depth=0, in_link=False):
        while (command := self.commands(start)) and command.start() < end:
            start = self.command(command, end, depth, in_link)

    def command(self, command, end, depth, in_link):
        """Confere um comando e devolve onde o texto continua."""
        begin, position, name = command.start(), command.end(), command[1]
        if name in _ARGUMENTS:
            return self.styled(command, end, depth, in_link)
        if name in ('begin', 'end', 'section', 'subsection'):
            close = self.group(position, end)
            if close is None:
                self.error(begin, _missing_text(name))
                return position
            if close == -1:
                self.error(begin, _missing_brace(name))
                return end
            if name == 'begin':
                self.error(begin, r'o bloco \begin{…} não existe; veja o guia de sintaxe')
            elif name == 'end':
                self.error(begin, r'há um \end sem o \begin correspondente')
            else:
                self.error(begin, rf'\{name} precisa ficar sozinho, fora de outro bloco, '
                                  'com uma linha em branco antes e depois')
            return close + 1
        if name == 'file':
            self.error(begin, _FILE)
        elif name in _PLACE:
            self.error(begin, rf'\{name} só funciona dentro de {_PLACE[name]}')
        else:
            self.error(begin, rf'o comando \{name} não existe; veja o guia de sintaxe')
        return self.after_groups(position, end)

    def styled(self, command, end, depth, in_link):
        begin, position, name = command.start(), command.end(), command[1]
        groups = []
        for _ in range(_ARGUMENTS[name]):
            close = self.group(position, end)
            if close is None:
                self.error(begin, _missing_text(name))
                return position
            if close == -1:
                self.error(begin, _missing_brace(name))
                return end
            groups.append((self.skip(position + 1), close))
            position = close + 1

        if any(start >= close for start, close in groups):
            self.error(begin, _missing_text(name))
        elif name in _LINKS and in_link:
            self.error(begin, 'um link não pode ficar dentro de outro')
        elif depth >= MAX_DEPTH:
            self.error(begin, f'há comandos demais um dentro do outro; o limite é {MAX_DEPTH}')
        else:
            if name in _LINKS:
                start, close = groups[0]
                self.link(begin, name, self.src[start:self.trim(start, close)])
            # Mesmo com o endereço errado, os erros de dentro do texto contam.
            self.inline(*groups[-1], depth + 1, in_link or name in _LINKS)
        return position

    def link(self, begin, name, target):
        if name == 'href':
            if not _HREF.fullmatch(target):
                self.error(begin, _HREF_URL)
        elif name == 'tag':
            if not _SLUG.fullmatch(target) or target != target.lower():
                self.error(begin, _TAG_SLUG)
        elif target not in self.articles:
            self.error(begin, f'não existe matéria com o endereço “{target}”')
