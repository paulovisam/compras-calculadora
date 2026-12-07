import assert from 'node:assert/strict'
import { test } from 'node:test'
import { framePoint, nearFocusDistance } from '../src/lib/camera-focus.ts'
import { cameraErrorMessage, focusModesToApply, mainLensZoom, mainRearDeviceId } from '../src/lib/qr-camera.ts'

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

test('mainLensZoom sai da ultrawide e não mexe na câmera que já é a principal', () => {
  assert.equal(mainLensZoom({ min: 0.5, max: 8, step: 0.1 }), 1)
  assert.equal(mainLensZoom({ min: 0.6, max: 4, step: 0.1 }), 1)
  assert.equal(mainLensZoom({ min: 1, max: 8, step: 0.1 }), null)
  assert.equal(mainLensZoom({ min: 100, max: 400, step: 1 }), null)
  assert.equal(mainLensZoom({ min: 0.5, max: 0.8, step: 0.1 }), null)
  assert.equal(mainLensZoom(undefined), null)
})

test('mainRearDeviceId troca a ultrawide nomeada pela traseira principal', () => {
  const cameras = [
    { deviceId: 'ultra', label: 'Back Ultra Wide Camera' },
    { deviceId: 'main', label: 'Back Camera' },
    { deviceId: 'tele', label: 'Back Telephoto Camera' },
    { deviceId: 'front', label: 'Front Camera' },
  ]
  assert.equal(mainRearDeviceId(cameras, 'ultra'), 'main')
  assert.equal(mainRearDeviceId(cameras, 'main'), null)
  assert.equal(mainRearDeviceId([{ deviceId: '0', label: 'camera2 0, facing back' }], '0'), null)
})

test('framePoint desconta o recorte da câmera quadrada', () => {
  assert.deepEqual(framePoint(200, 100, 100, 100, 50, 50), { x: 0.5, y: 0.5 })
  assert.deepEqual(framePoint(200, 100, 100, 100, 0, 50), { x: 0.25, y: 0.5 })
  assert.equal(framePoint(0, 100, 100, 100, 0, 0), null)
})

test('nearFocusDistance mira a nota na mão e respeita o limite da lente', () => {
  assert.equal(nearFocusDistance({ min: 0.05, max: 10, step: 0.01 }), 0.2)
  assert.equal(nearFocusDistance({ min: 0.5, max: 10, step: 0.1 }), 0.5)
  assert.equal(nearFocusDistance({ min: 0.05, max: 0.1, step: 0.01 }), 0.1)
  assert.equal(nearFocusDistance(undefined), null)
})

test('focusModesToApply dispara um foco e depois mantém o contínuo', () => {
  assert.deepEqual(focusModesToApply(['manual', 'single-shot', 'continuous']), ['single-shot', 'continuous'])
  assert.deepEqual(focusModesToApply(['continuous']), ['continuous'])
  assert.deepEqual(focusModesToApply(['manual']), [])
  assert.deepEqual(focusModesToApply(undefined), [])
})
