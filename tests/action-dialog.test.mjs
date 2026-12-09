/* Naming and confirmation flows retain validation, focus, and cancellation state. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { emit } from './helpers/app-fixture.mjs'
import { actionDialogFixture } from './helpers/action-dialog-fixture.mjs'

const { createActionDialog } = await import(moduleUrl('src/ui/action-dialog.ts'))

function fixture(t) {
  const document = editorFixture().panel.ownerDocument, root = document.createElement('div')
  const markup = actionDialogFixture(document)
  markup.install(root)
  const control = createActionDialog(root), trigger = document.createElement('button')
  t.after(() => control.dispose())
  return { document, root, markup, control, trigger }
}

const naming = { title: 'New folder', action: 'Create', input: { label: 'Folder name', value: 'Untitled folder', requiredMessage: 'Enter a folder name.', maxLength: 120 } }
const confirmation = { title: 'Delete project', message: 'Delete “<First>”?', action: 'Delete' }

test('naming validates inside the dialog and submits trimmed input with focus restored', async t => {
  const f = fixture(t), result = f.control.request(naming, f.trigger), dialog = f.markup.dialog
  const input = dialog.querySelector('.ui-action-input'), error = dialog.querySelector('.ui-action-error')
  assert.equal(f.document.activeElement, input)
  assert.equal(input.selectionEnd, 'Untitled folder'.length)
  input.value = '   '; emit(dialog.querySelector('form'), 'submit')
  assert.equal(dialog.open, true)
  assert.equal(error.hidden, false)
  assert.equal(error.textContent, 'Enter a folder name.')
  assert.equal(input.getAttribute('aria-invalid'), 'true')
  input.value = 'x'.repeat(121); emit(dialog.querySelector('form'), 'submit')
  assert.equal(error.textContent, 'Use 120 characters or fewer.')
  input.value = '  Triangles  '; emit(input, 'input')
  assert.equal(error.hidden, true)
  assert.equal(error.textContent, '')
  assert.equal(input.getAttribute('aria-invalid'), 'false')
  emit(dialog.querySelector('form'), 'submit')
  assert.equal(await result, 'Triangles')
  assert.equal(dialog.open, false)
  assert.equal(f.document.activeElement, f.trigger)
})

test('confirmations focus Cancel, preserve literal names, and cancel through every dismissal route', async t => {
  const f = fixture(t)
  for (const cancel of [dialog => emit(dialog, 'cancel'), dialog => emit(dialog, 'keydown', { key: 'Escape' }), dialog => emit(dialog.querySelector('.ui-action-cancel'), 'click'),
    dialog => emit(dialog.querySelector('.ui-action-close'), 'click'), dialog => dialog.close()]) {
    const result = f.control.confirm(confirmation, f.trigger), dialog = f.markup.dialog
    assert.equal(dialog.querySelector('.ui-action-field').hidden, true)
    assert.equal(dialog.querySelector('.ui-action-message').textContent, 'Delete “<First>”?')
    assert.equal(f.document.activeElement, dialog.querySelector('.ui-action-cancel'))
    cancel(dialog)
    assert.equal(await result, false)
    assert.equal(f.document.activeElement, f.trigger)
    emit(dialog.querySelector('form'), 'submit')
  }
  const result = f.control.confirm(confirmation, f.trigger)
  emit(f.markup.dialog.querySelector('form'), 'submit')
  assert.equal(await result, true)
})

test('duplicate requests and form submissions cannot replay actions; disposal cancels pending requests', async t => {
  const f = fixture(t), first = f.control.request(naming, f.trigger)
  assert.equal(await f.control.confirm(confirmation, f.trigger), false)
  assert.equal(f.markup.dialog.querySelector('.ui-action-title').textContent, 'New folder')
  const dialog = f.markup.dialog
  f.control.dispose()
  assert.equal(await first, undefined)
  assert.equal(dialog.open, false)
  assert.equal(dialog.parentElement, null)
  emit(dialog.querySelector('form'), 'submit')
  assert.equal(await f.control.request(naming, f.trigger), undefined)
  assert.equal(f.markup.dialogs.length, 1)
})

test('independent owners keep modal state and accessibility references separate', async t => {
  const f = fixture(t), other = createActionDialog(f.root)
  t.after(() => other.dispose())
  const first = f.control.confirm(confirmation, f.trigger), firstDialog = f.markup.dialog
  const second = other.request(naming, f.trigger), secondDialog = f.markup.dialog
  assert.notEqual(firstDialog.getAttribute('aria-labelledby'), secondDialog.getAttribute('aria-labelledby'))
  other.dispose()
  assert.equal(await second, undefined)
  assert.equal(firstDialog.open, true)
  emit(firstDialog.querySelector('form'), 'submit')
  assert.equal(await first, true)
})

test('a queued close event from a previous request cannot dismiss the next request', async t => {
  const f=fixture(t),first=f.control.request(naming,f.trigger),dialog=f.markup.dialog
  emit(dialog.querySelector('.ui-action-cancel'),'click');assert.equal(await first,undefined)
  const next=f.control.request(naming,f.trigger)
  emit(dialog,'close')
  assert.equal(dialog.open,true)
  dialog.querySelector('.ui-action-input').value='Still open'
  emit(dialog.querySelector('form'),'submit')
  assert.equal(await next,'Still open')
})
