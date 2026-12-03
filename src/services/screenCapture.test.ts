import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyScreenCaptureError,
  ScreenCaptureError,
  ScreenCaptureManager,
} from './screenCapture';

test('classifyScreenCaptureError detects Permissions Policy blocks and disables retry', () => {
  const err = new DOMException(
    "Failed to execute 'getDisplayMedia' on 'MediaDevices': Access to the feature 'display-capture' is disallowed by permissions policy.",
    'NotAllowedError'
  );
  const classified = classifyScreenCaptureError(err, {
    isEmbeddedIframe: true,
    isSecureContext: true,
  });

  assert.equal(classified.code, 'permissions_policy_blocked');
  assert.equal(classified.canRetry, false);
  assert.match(classified.message, /embedded preview iframe/i);
  assert.match(classified.guidance ?? '', /localhost:3000/i);
});

test('classifyScreenCaptureError distinguishes user permission denial and allows retry', () => {
  const err = new DOMException('Permission denied by user', 'NotAllowedError');
  const classified = classifyScreenCaptureError(err, {
    isEmbeddedIframe: false,
    isSecureContext: true,
  });

  assert.equal(classified.code, 'permission_denied');
  assert.equal(classified.canRetry, true);
  assert.match(classified.message, /cancelled or denied/i);
});

test('classifyScreenCaptureError detects insecure context and disables retry', () => {
  const err = new DOMException('Secure context required', 'SecurityError');
  const classified = classifyScreenCaptureError(err, {
    isEmbeddedIframe: false,
    isSecureContext: false,
  });

  assert.equal(classified.code, 'insecure_context');
  assert.equal(classified.canRetry, false);
  assert.match(classified.message, /HTTPS or http:\/\/localhost/i);
});

test('classifyScreenCaptureError detects unsupported browser and disables retry', () => {
  const err = new TypeError('navigator.mediaDevices.getDisplayMedia is not a function');
  const classified = classifyScreenCaptureError(err, {
    isEmbeddedIframe: false,
    isSecureContext: true,
  });

  assert.equal(classified.code, 'unsupported_browser');
  assert.equal(classified.canRetry, false);
  assert.match(classified.guidance ?? '', /Chrome|Edge/i);
});

test('classifyScreenCaptureError detects missing capture devices and allows retry', () => {
  const err = new DOMException('Could not start video source', 'NotReadableError');
  const classified = classifyScreenCaptureError(err, {
    isEmbeddedIframe: false,
    isSecureContext: true,
  });

  assert.equal(classified.code, 'no_capture_devices');
  assert.equal(classified.canRetry, true);
});

test('classifyScreenCaptureError preserves stopped_by_user ScreenCaptureError cleanly', async () => {
  const mgr = new ScreenCaptureManager();
  await assert.rejects(
    () => mgr.captureSingleFrame(),
    (err: unknown) => {
      assert.ok(err instanceof ScreenCaptureError);
      assert.equal(err.code, 'stopped_by_user');
      assert.equal(err.canRetry, true);
      return true;
    }
  );
});

test('classifyScreenCaptureError handles unexpected failures with retry allowed', () => {
  const err = new Error('Transient GPU capture stall');
  const classified = classifyScreenCaptureError(err, {
    isEmbeddedIframe: false,
    isSecureContext: true,
  });

  assert.equal(classified.code, 'unexpected_error');
  assert.equal(classified.canRetry, true);
  assert.match(classified.message, /Transient GPU capture stall/);
});
