import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cameraErrorMessage } from '../src/lib/qr-camera.ts'

test('cameraErrorMessage explica permissão, câmera ausente e falha genérica', () => {
  assert.equal(cameraErrorMessage({ name: 'NotAllowedError' }), 'Permita a câmera para ler o QR Code da nota.')
  assert.equal(
    cameraErrorMessage({ name: 'NotFoundError' }),
    'Não encontrei uma câmera neste aparelho. Cole o link da nota.',
  )
  assert.equal(
    cameraErrorMessage({ name: 'NotReadableError' }),
    'A câmera está em uso por outro aplicativo.',
  )
  assert.equal(cameraErrorMessage({ name: 'SecurityError' }), 'A câmera só abre em uma conexão segura.')
  assert.equal(cameraErrorMessage(new Error('x')), 'Não foi possível abrir a câmera. Cole o link da nota.')
})
