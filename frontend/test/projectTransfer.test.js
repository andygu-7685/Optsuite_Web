import test from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { exportCharacterizationReport, exportProfile, exportProject, importProject, parseProject } from '../src/projectTransfer.js'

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

test('exports the selected profile and characterization report as distinct JSON files', () => {
  const saved = { ...projectFile.project, id: 'account-report-id', user_id: 'account-user', original_path: 'private/original.png' }
  const profile = exportProfile(saved)
  assert.equal(profile.format, 'optsuite.microscope-profile')
  assert.deepEqual(profile.profile, { name: 'Scope', description: '', overlay_style: 'classic', flip_setting: 'auto' })
  assert.equal(profile.profile.id, undefined)

  const report = exportCharacterizationReport(saved)
  assert.equal(report.format, 'optsuite.characterization-report')
  assert.deepEqual(report.report.result, projectFile.project.result)
  assert.equal(report.report.original_path, undefined)
  assert.equal(report.images, undefined)
  assert.throws(() => parseProject(JSON.stringify(profile)), /whole-project export/)
  assert.throws(() => parseProject(JSON.stringify(report)), /whole-project export/)
  assert.throws(() => exportProfile({ ...saved, profile_snapshot: null }), /no microscope profile/)
})

test('whole-project export remains readable by project import', async () => {
  const previousReader = globalThis.FileReader
  globalThis.FileReader = class {
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buffer) => {
        this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`
        this.onload()
      }).catch(() => this.onerror())
    }
  }
  try {
    const report = { ...projectFile.project, original_path: 'user/report/original.png', overlay_path: 'user/report/overlay.png' }
    const query = { select: () => query, eq: () => query, single: async () => ({ data: report, error: null }) }
    const client = {
      from: () => query,
      storage: { from: () => ({ download: async (path) => ({ data: new Blob([Uint8Array.from(path.includes('overlay') ? [4, 5, 6] : [1, 2, 3])], { type: 'image/png' }), error: null }) }) },
    }
    const exported = await exportProject(client, 'user', 'report')
    assert.equal(exported.format, 'optsuite.project')
    const parsed = parseProject(JSON.stringify(exported))
    assert.deepEqual(parsed.project, projectFile.project)
    assert.equal(parsed.original.size, 3)
    assert.equal(parsed.overlay.size, 3)
  } finally {
    globalThis.FileReader = previousReader
  }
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
