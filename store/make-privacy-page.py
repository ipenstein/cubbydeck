"""Turns privacy.md into a web page:  python3 store/make-privacy-page.py > index.html"""
import html
import pathlib
import re


def inline(text):
    text = html.escape(text, quote=False)
    text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(https://[^\s<]+)', r'<a href="\1">\1</a>', text)
    return re.sub(r'([\w.]+@[\w.]+\w)', r'<a href="mailto:\1">\1</a>', text)


def convert(markdown):
    out = []
    for block in re.split(r'\n{2,}', markdown.strip()):
        heading = re.match(r'(#+) (.*)', block)
        if heading:
            level = len(heading[1])
            out.append(f'<h{level}>{inline(heading[2])}</h{level}>')
        elif block.startswith('- '):
            out.append('<ul>' + ''.join(f'<li>{inline(line[2:])}</li>' for line in block.split('\n')) + '</ul>')
        else:
            out.append('<p>' + '<br>'.join(inline(line) for line in block.split('\n')) + '</p>')
    return '\n'.join(out)


source = (pathlib.Path(__file__).parent / 'privacy.md').read_text(encoding='utf-8')
english, german = source.replace('*Deutsche Fassung weiter unten.*\n\n', '').split('\n---\n')
print(f'''<!DOCTYPE html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CubbyDeck: Privacy policy / Datenschutzerklärung</title>
<style>
:root {{ color-scheme: light dark; font: 17px/1.6 system-ui, sans-serif; }}
body {{ max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; text-wrap: pretty; overflow-wrap: anywhere; }}
h1 {{ font-size: 1.7rem; line-height: 1.25; text-wrap: balance; }}
h2 {{ margin-top: 2rem; font-size: 1.15rem; }}
li {{ margin: .35rem 0; }}
a {{ color: light-dark(#0f666d, #63c3c9); }}
article {{ margin-top: 4rem; padding-top: 1.5rem; border-top: 1px solid light-dark(#ccc, #555); }}
</style>
<nav><a href="#en">English</a> · <a href="#de" lang="de">Deutsch</a></nav>
<main id="en">
{convert(english)}
</main>
<article id="de" lang="de">
{convert(german)}
</article>
</html>''')
