import assert from 'node:assert/strict'
import test from 'node:test'
import { renderInline, renderMarkdown } from '../src/live/reply.ts'
import { assertSafe } from './safe-html.ts'

function rendered(markdown: string): string {
  const html = renderMarkdown(markdown)
  assertSafe(html)
  return html
}

test('paragraphs, line breaks, lists, emphasis and code', () => {
  assert.equal(
    rendered('First line\nsecond line\n\n- one\n- two **bold**, *italic*, __strong__, _em_ and `code`\n\n1. first\n2. second'),
    '<p>First line<br>second line</p><ul><li>one</li><li>two <strong>bold</strong>, <em>italic</em>, <strong>strong</strong>, <em>em</em> and <code>code</code></li></ul><ol><li>first</li><li>second</li></ol>',
  )
  assert.equal(rendered('1. one\n\n2. two\n   - a\n   - b\n3. three'), '<ol><li>one</li><li>two<ul><li>a</li><li>b</li></ul></li><li>three</li></ol>')
  assert.equal(rendered('Please add:\n- the agreement\n- the register entry\n  for Fabrikam'), '<p>Please add:</p><ul><li>the agreement</li><li>the register entry<br>for Fabrikam</li></ul>')
  assert.equal(rendered('snake_case_name, 2 * 3 * 4 and CHF 48.0m − CHF 25.0m'), '<p>snake_case_name, 2 * 3 * 4 and CHF 48.0m − CHF 25.0m</p>')
  assert.equal(rendered(''), '')
})

test('markers become citation chips with their kind and section', () => {
  assert.equal(
    rendered('Rule [F1 §3.2] and mail [W1].'),
    '<p>Rule <button type="button" class="cite cite-foundry" data-marker="F1">F1§3.2</button> and mail <button type="button" class="cite cite-work" data-marker="W1">W1</button>.</p>',
  )
  const html = rendered('[Web1] [D1] [L2 §3] [C1] [U1] `[W9]`')
  for (const [id, kind] of [['Web1', 'web'], ['D1', 'fabric'], ['L2', 'foundry'], ['C1', 'case'], ['U1', 'upload']]) {
    assert.ok(html.includes(`class="cite cite-${kind}" data-marker="${id}">`), id)
  }
  assert.ok(html.includes('L2§3</button>'))
  assert.ok(html.includes('<code>[W9]</code>'), 'no chips inside code')
})

test('highlights become marks; nested highlights nest and markers stay chips inside them', () => {
  assert.equal(
    rendered('[[good: **Everything matches.**]] [[bad: wrong]] [[mid:partly]]'),
    '<p><mark class="mark-good"><strong>Everything matches.</strong></mark> <mark class="mark-bad">wrong</mark> <mark class="mark-mid">partly</mark></p>',
  )
  assert.equal(rendered('[[good: outer [[bad: inner]] tail]]'), '<p><mark class="mark-good">outer <mark class="mark-bad">inner</mark> tail</mark></p>')
  assert.equal(
    rendered('[[good: received on 7 October [W1]]]'),
    '<p><mark class="mark-good">received on 7 October <button type="button" class="cite cite-work" data-marker="W1">W1</button></mark></p>',
  )
  assert.equal(rendered('[[evil: x]] [[good: never closed'), '<p>[[evil: x]] [[good: never closed</p>')
  assert.equal(rendered('**a [[good: b** c]]'), '<p>**a <mark class="mark-good">b** c</mark></p>')
})

test('only http and https links survive, opening in a new tab', () => {
  assert.equal(
    rendered('See [MAS](https://www.mas.gov.sg/regulation) and [the wiki](https://en.wikipedia.org/wiki/Foo_(bar)).'),
    '<p>See <a href="https://www.mas.gov.sg/regulation" target="_blank" rel="noopener noreferrer">MAS</a> and <a href="https://en.wikipedia.org/wiki/Foo_(bar)" target="_blank" rel="noopener noreferrer">the wiki</a>.</p>',
  )
  for (const target of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', '//evil.example', 'vbscript:msgbox', 'mailto:a@example.org', 'https:']) {
    const html = rendered(`[click](${target})`)
    assert.equal(html, '<p>click</p>', target)
  }
  const quoted = rendered('[x](https://ok.example/a"onmouseover="alert(1))')
  assert.ok(quoted.startsWith('<p><a href="https://ok.example/a&quot;onmouseover=&quot;alert(1)" target="_blank"'), quoted)
})

test('raw HTML, script tags and event handlers are escaped, never passed through', () => {
  assert.equal(rendered('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
  assert.equal(rendered('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>')
  assert.equal(rendered('"><svg onload=alert(1)> & \'quoted\''), '<p>&quot;&gt;&lt;svg onload=alert(1)&gt; &amp; &#39;quoted&#39;</p>')
  assert.equal(rendered('[[good: <b onclick="x()">bold</b>]]'), '<p><mark class="mark-good">&lt;b onclick=&quot;x()&quot;&gt;bold&lt;/b&gt;</mark></p>')
  assert.equal(rendered('[W1" onclick="x] [F1 §3.2"><script>]'), '<p>[W1&quot; onclick=&quot;x] [F1 §3.2&quot;&gt;&lt;script&gt;]</p>')
  assert.equal(rendered('a \uE0000\uE001 b'), '<p>a 0 b</p>', 'placeholder characters are dropped')
  for (const attack of ['<a href="javascript:alert(1)">x</a>', '<iframe src="https://evil.example"></iframe>', '<style>*{}</style>', '[[good: [x](javascript:alert(1))]]']) {
    assert.doesNotMatch(rendered(attack), /<(?!\/?(?:p|mark)\b)/, attack)
  }
})

test('headings, quotes, tables, rules and code fences degrade to the allowed tags', () => {
  assert.equal(
    rendered('# Title\n\n> quoted line\n\n---\n\n| Item | CHF m |\n| --- | ---: |\n| Price | 48.0 |\n\n```\ncode <b>\n```'),
    '<p><strong>Title</strong></p><p>quoted line</p><ul><li><strong>Item · CHF m</strong></li><li>Price · 48.0</li></ul><p><code>code &lt;b&gt;</code></p>',
  )
})

test('renderInline renders one line without a paragraph', () => {
  assert.equal(
    renderInline('Searched mail [W1] for **Elena Fischer**\nthen <b>'),
    'Searched mail <button type="button" class="cite cite-work" data-marker="W1">W1</button> for <strong>Elena Fischer</strong><br>then &lt;b&gt;',
  )
})

test('the safety check itself rejects unsafe HTML', () => {
  for (const html of [
    '<img src=x>',
    '<p onclick="x()">a</p>',
    '<a href="javascript:x" target="_blank" rel="noopener noreferrer">x</a>',
    '<a href="https://ok.example">no new tab</a>',
    '<p><mark class="mark-good">x</p></mark>',
    '<p>a > b</p>',
    '<button type="button" class="cite" data-marker="W1" onmouseover="x()">W1</button>',
  ]) {
    assert.throws(() => assertSafe(html), assert.AssertionError, `accepted: ${html}`)
  }
})
