import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteAccountData } from '../../supabase/functions/delete-account/deleteAccountData.mjs'

test('deletes only the account storage paths before deleting the Auth user', async () => {
  const removed = []
  const calls = []
  const entries = {
    user1: [{ id: null, name: 'project1' }, { id: null, name: 'orphan' }],
    'user1/project1': [{ id: 'image1', name: 'original.png' }, { id: 'image2', name: 'overlay.png' }],
    'user1/orphan': [{ id: 'image3', name: 'original.png' }],
  }
  const admin = {
    storage: { from: (bucket) => {
      assert.equal(bucket, 'characterization-images')
      return {
        list: async (prefix) => ({ data: entries[prefix] || [], error: null }),
        remove: async (paths) => { removed.push(...paths); calls.push('storage'); return { error: null } },
      }
    } },
    auth: { admin: { deleteUser: async (id) => { calls.push(`auth:${id}`); return { error: null } } } },
  }
  const count = await deleteAccountData(admin, 'user1')
  assert.equal(count, 3)
  assert.deepEqual(removed, ['user1/project1/original.png', 'user1/project1/overlay.png', 'user1/orphan/original.png'])
  assert.deepEqual(calls, ['storage', 'auth:user1'])
})

test('does not delete the Auth user when image removal fails', async () => {
  let deleted = false
  const admin = {
    storage: { from: () => ({
      list: async () => ({ data: [{ id: 'image1', name: 'original.png' }], error: null }),
      remove: async () => ({ error: new Error('Storage unavailable') }),
    }) },
    auth: { admin: { deleteUser: async () => { deleted = true; return { error: null } } } },
  }
  await assert.rejects(deleteAccountData(admin, 'user1'), /Storage unavailable/)
  assert.equal(deleted, false)
})

test('lists every page before removing more than 1000 images', async () => {
  const pages = []
  const removed = []
  const images = Array.from({ length: 1001 }, (_, index) => ({ id: `image${index}`, name: `image${index}.png` }))
  const admin = {
    storage: { from: () => ({
      list: async (_prefix, options) => { pages.push(options.offset); return { data: images.slice(options.offset, options.offset + options.limit), error: null } },
      remove: async (paths) => { removed.push(paths); return { error: null } },
    }) },
    auth: { admin: { deleteUser: async () => ({ error: null }) } },
  }
  const count = await deleteAccountData(admin, 'user1')
  assert.equal(count, 1001)
  assert.deepEqual(pages, [0, 1000])
  assert.deepEqual(removed.map((batch) => batch.length), [1000, 1])
})
