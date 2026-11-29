"""index.html を、ローカルで開ける形にする（モックのシートで本物の Code.js を動かす）→ _dev/preview.html?event=test"""
import pathlib
d = pathlib.Path(__file__).resolve().parent.parent
mock = (d / '_dev' / 'gas-mock.js').read_text(encoding='utf-8')
html = (d / 'index.html').read_text(encoding='utf-8')
for name in ['Styles', 'Logo']:
    tag = f"<?!= include_('{name}') ?>"
    assert tag in html, name
    html = html.replace(tag, (d / f'{name}.html').read_text(encoding='utf-8'))
a = "const EVENT_ID = '<?= eventId ?>';"
assert a in html
html = html.replace(a, "const EVENT_ID = new URLSearchParams(location.search).get('event') || '';")
code = ''.join(f"<script>\n{(d / f).read_text(encoding='utf-8')}\n</script>\n" for f in ['Prompt.js', 'Ai.js', 'Code.js'])
html = html.replace('</head>', code + f'<script>\n{mock}\n</script>\n</head>', 1)
assert '<?' not in html
(d / '_dev' / 'preview.html').write_text(html, encoding='utf-8')
print('ok')
