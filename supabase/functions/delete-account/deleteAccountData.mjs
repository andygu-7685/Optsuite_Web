const BUCKET = 'characterization-images'
const PAGE_SIZE = 1000

export async function deleteAccountData(admin, userId) {
  const bucket = admin.storage.from(BUCKET)
  const paths = []

  async function collect(prefix) {
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await bucket.list(prefix, { limit: PAGE_SIZE, offset })
      if (error) throw new Error(`Could not list stored images: ${error.message}`)
      for (const item of data || []) {
        const path = `${prefix}/${item.name}`
        if (item.id) paths.push(path)
        else await collect(path)
      }
      if ((data || []).length < PAGE_SIZE) break
    }
  }

  await collect(userId)
  for (let index = 0; index < paths.length; index += PAGE_SIZE) {
    const { error } = await bucket.remove(paths.slice(index, index + PAGE_SIZE))
    if (error) throw new Error(`Could not remove stored images: ${error.message}`)
  }

  const { error } = await admin.auth.admin.deleteUser(userId)
  if (error) throw new Error(`Could not delete Auth user: ${error.message}`)
  return paths.length
}
