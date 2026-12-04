import test from 'node:test'
import assert from 'node:assert/strict'
import { importProject, parseProject } from '../src/projectTransfer.js'

const projectFile = {
  format: 'optsuite.project', version: 1,
  project: {
    created_at: '2026-01-01T12:00:00Z', original_name: 'target.png',
    overlay_style: 'classic', flipped: null,
    profile_snapshot: { id: 'old-profile', name: 'Scope', description: '', overlay_style: 'classic', flip_setting: 'auto' },
    provenance: { model: 'test' }, best_group: 1, best_element: 2,
    lp_per_mm: 4, resolution_mm: 0.125, image_width: 10, image_height: 20,
    result: { best: { group: 1, element: 2 }, image: { width: 10, height: 20 }, elements: [] },
  },
  images: {
    original: { type: 'image/png', data: 'AQID' },
    overlay: { type: 'image/png', data: 'BAUG' },
  },
}

test('accepts a versioned project with both images and rejects incompatible files', () => {
  const parsed = parseProject(JSON.stringify(projectFile))
  assert.equal(parsed.original.size, 3)
  assert.equal(parsed.overlay.size, 3)
  assert.throws(() => parseProject('{'), /valid JSON/)
  assert.throws(() => parseProject(JSON.stringify({ ...projectFile, version: 2 })), /Unsupported project version/)
  assert.throws(() => parseProject(JSON.stringify({ ...projectFile, images: { ...projectFile.images, overlay: null } })), /Overlay image is missing/)
})

test('imports into the current account with new IDs and preserved project data', async () => {
  const uploads = []
  let inserted
  const client = {
    storage: { from: () => ({ upload: async (path, blob) => { uploads.push([path, blob]); return { error: null } } }) },
    from: (table) => table === 'microscope_profiles'
      ? { select: () => ({ eq: async () => ({ data: [{ id: 'current-profile', name: 'Scope', description: '', overlay_style: 'classic', flip_setting: 'auto' }], error: null }) }) }
      : { insert: async (row) => { inserted = row; return { error: null } } },
  }
  const id = await importProject(client, 'current-user', parseProject(JSON.stringify(projectFile)))
  assert.equal(inserted.id, id)
  assert.equal(inserted.user_id, 'current-user')
  assert.equal(inserted.profile_id, 'current-profile')
  assert.equal(inserted.created_at, projectFile.project.created_at)
  assert.deepEqual(inserted.result, projectFile.project.result)
  assert.equal(uploads.length, 2)
  assert.equal(inserted.original_path, `current-user/${id}/original.png`)
  assert.equal(inserted.overlay_path, `current-user/${id}/overlay.png`)
})

test('renames a conflicting profile and removes uploaded images if saving fails', async () => {
  const uploads = []
  let removed = []
  let createdProfile
  const client = {
    storage: { from: () => ({
      upload: async (path) => { uploads.push(path); return { error: null } },
      remove: async (paths) => { removed = paths; return { error: null } },
    }) },
    from: (table) => table === 'microscope_profiles'
      ? {
          select: () => ({ eq: async () => ({ data: [{ name: 'Scope', description: 'Different', overlay_style: 'classic', flip_setting: 'auto' }], error: null }) }),
          insert: (row) => { createdProfile = row; return { select: () => ({ single: async () => ({ data: { id: row.id }, error: null }) }) } },
        }
      : { insert: async () => ({ error: new Error('Database unavailable') }) },
  }
  await assert.rejects(importProject(client, 'current-user', parseProject(JSON.stringify(projectFile))), /Database unavailable/)
  assert.equal(createdProfile.name, 'Scope (imported 1)')
  assert.deepEqual(removed, uploads)
})
