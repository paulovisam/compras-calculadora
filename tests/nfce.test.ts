import assert from 'node:assert/strict'
import { test } from 'node:test'
import { danfeUrls, extractAccessKey, NFCE_INVALID_MESSAGE, parseDanfe } from '../src/lib/nfce.ts'
import { readNfceRequest } from '../src/lib/nfce-read.ts'

const key = `52${'1'.repeat(42)}`

const html = `
<div class="txtTopo" id="u20">MERCADO EXEMPLO LTDA</div>
<table id="tabResult">
<tr>
<td><span class="txtTit">MARACUJA EXEMPLO</span>
<span class="Rqtd"><strong>Qtde.:</strong>1,606</span>
<span class="RUN"><strong>UN: </strong>KG1</span>
<span class="RvlUnit"><strong>Vl. Unit.:</strong> 14,49</span></td>
<td><span class="valor">23,27</span></td>
</tr>
<tr>
<td><span class="txtTit">MOLHO EXEMPLO</span>
<span class="Rqtd"><strong>Qtde.:</strong>2</span>
<span class="RUN"><strong>UN: </strong>UN1</span>
<span class="RvlUnit"><strong>Vl. Unit.:</strong> 1,99</span></td>
<td><span class="valor">3,98</span></td>
</tr>
<tr>
<td><span class="txtTit">MOLHO EXEMPLO</span>
<span class="Rqtd"><strong>Qtde.:</strong>1</span>
<span class="RUN"><strong>UN: </strong>UN1</span>
<span class="RvlUnit"><strong>Vl. Unit.:</strong> 1,99</span></td>
<td><span class="valor">1,99</span></td>
</tr>
</table>
<label>Descontos R$:</label><span class="totalNumb">1,50</span>
<strong> Emissão: </strong>02/12/2026 19:20:05
<table id="tabResult"><tr><td><span class="txtTit">NAO ENTRA</span></td></tr></table>
`

test('extractAccessKey aceita a chave, a chave com espaços e a URL da SEFAZ-GO', () => {
  const spaced = key.replace(/(.{4})/g, '$1 ').trim()
  const url = `https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe?p=${key}%7C3%7C1`
  assert.equal(extractAccessKey(key), key)
  assert.equal(extractAccessKey(spaced), key)
  assert.equal(extractAccessKey(`${key}|3|1`), key)
  assert.equal(extractAccessKey(url), key)
  assert.equal(
    extractAccessKey(`https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/render/danfeNFCe?chNFe=${key}`),
    key,
  )
})

test('extractAccessKey recusa outro site, chave curta e chave de outro estado', () => {
  assert.equal(extractAccessKey(`https://example.com/nota?p=${key}%7C3%7C1`), null)
  assert.equal(extractAccessKey('123'), null)
  assert.equal(extractAccessKey(`35${'1'.repeat(42)}`), null)
  assert.equal(extractAccessKey(''), null)
})

test('danfeUrls só monta os endereços oficiais de Goiás', () => {
  const urls = danfeUrls(key)
  assert.ok(urls)
  assert.equal(urls.shell.includes(key), true)
  assert.equal(urls.shell.startsWith('https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe?'), true)
  assert.equal(urls.render, `https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/render/danfeNFCe?chNFe=${key}`)
  assert.equal(danfeUrls('123'), null)
})

test('parseDanfe lê mercado, data, desconto, kg e linhas repetidas', () => {
  const receipt = parseDanfe(html)
  assert.ok(receipt)
  assert.equal(receipt.supermarket, 'MERCADO EXEMPLO LTDA')
  assert.equal(receipt.date, '2026-12-02')
  assert.equal(receipt.discount, 1.5)
  assert.equal(receipt.items.length, 3)
  assert.deepEqual(receipt.items[0], {
    name: 'MARACUJA EXEMPLO',
    quantity: 1.606,
    unit: 'KG',
    unitPrice: 14.49,
    total: 23.27,
  })
  assert.equal(receipt.items[1].name, 'MOLHO EXEMPLO')
  assert.equal(receipt.items[1].quantity, 2)
  assert.equal(receipt.items[1].unit, 'UN')
  assert.equal(receipt.items[2].name, 'MOLHO EXEMPLO')
  assert.equal(receipt.items[2].quantity, 1)
})

test('parseDanfe recusa HTML sem itens', () => {
  assert.equal(parseDanfe('<p>Acesso negado</p>'), null)
})

test('parseDanfe lê a nota quando o HTML vem escapado dentro do script da SEFAZ', () => {
  const escaped =
    '<div class=\\"txtTopo\\" id=\\"u20\\">MERCADO ESCAPADO<\\/div>' +
    '<table id=\\"tabResult\\"><tr><td><span class=\\"txtTit\\">PAO</span>' +
    '<span class=\\"Rqtd\\"><strong>Qtde.:<\\/strong>1<\\/span>' +
    '<span class=\\"RUN\\"><strong>UN: <\\/strong>UN1<\\/span>' +
    '<span class=\\"RvlUnit\\"><strong>Vl. Unit.:<\\/strong> 2,50<\\/span></td>' +
    '<td><span class=\\"valor\\">2,50<\\/span></td></tr></table>' +
    '<strong> Emiss&atilde;o: <\\/strong>02/12/2026'
  const receipt = parseDanfe(escaped)
  assert.ok(receipt)
  assert.equal(receipt.supermarket, 'MERCADO ESCAPADO')
  assert.equal(receipt.date, '2026-12-02')
  assert.equal(receipt.discount, 0)
  assert.equal(receipt.items[0].name, 'PAO')
  assert.equal(receipt.items[0].unit, 'UN')
  assert.equal(receipt.items[0].unitPrice, 2.5)
})

test('parseDanfe trata nota sem desconto como zero', () => {
  const withoutDiscount = html.replace(/<label>Descontos R\$:<\/label><span class="totalNumb">1,50<\/span>/, '')
  const receipt = parseDanfe(withoutDiscount)
  assert.ok(receipt)
  assert.equal(receipt.discount, 0)
  assert.equal(receipt.items.length, 3)
})

test('readNfceRequest recusa texto que não é uma nota de Goiás', async () => {
  const result = await readNfceRequest({ key: 'https://example.com/nota' })
  assert.equal(result.status, 400)
  assert.deepEqual(result.body, { error: NFCE_INVALID_MESSAGE })
})
