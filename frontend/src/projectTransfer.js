const FORMAT = 'optsuite.project'
const PROFILE_FORMAT = 'optsuite.microscope-profile'
const REPORT_FORMAT = 'optsuite.characterization-report'
const VERSION = 1
const BUCKET = 'characterization-images'
export const MAX_PROJECT_FILE_SIZE = 150 * 1024 * 1024
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', tif: 'image/tiff', tiff: 'image/tiff', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif' }

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function encodeBlob(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Could not read an image for export.'))
    reader.readAsDataURL(blob)
  })
}

function decodeImage(image, label) {
  assert(isObject(image) && typeof image.data === 'string' && image.data.length > 0, `${label} image is missing.`)
  assert(typeof image.type === 'string' && /^image\/[a-z0-9.+-]+$/i.test(image.type), `${label} image type is invalid.`)
  assert(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(image.data), `${label} image data is invalid.`)
  const binary = atob(image.data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: image.type })
}

export function parseProject(text) {
  let document
  try { document = JSON.parse(text) } catch { throw new Error('This file is not valid JSON.') }
  if (document?.format === PROFILE_FORMAT || document?.format === REPORT_FORMAT) {
    throw new Error('This is a profile or report export. Import project requires a whole-project export.')
  }
  assert(isObject(document) && document.format === FORMAT, 'This is not an OptiSuite project export.')
  assert(document.version === VERSION, `Unsupported project version: ${String(document.version)}.`)
  const project = document.project
  assert(isObject(project) && isObject(document.images), 'Project data is missing.')
  assert(typeof project.original_name === 'string' && project.original_name.trim(), 'Original image name is missing.')
  assert(typeof project.created_at === 'string' && !Number.isNaN(Date.parse(project.created_at)), 'Project date is invalid.')
  assert(typeof project.overlay_style === 'string' && project.overlay_style.length > 0, 'Overlay style is missing.')
  assert(project.flipped === null || typeof project.flipped === 'boolean', 'Flip setting is invalid.')
  assert(isObject(project.result) && isObject(project.result.best) && isObject(project.result.image), 'Analysis result is missing.')
  for (const key of ['best_group', 'best_element', 'lp_per_mm', 'resolution_mm', 'image_width', 'image_height']) {
    assert(typeof project[key] === 'number' && Number.isFinite(project[key]), `Project ${key} is invalid.`)
  }
  assert(project.image_width > 0 && project.image_height > 0 && project.lp_per_mm > 0 && project.resolution_mm > 0, 'Project measurements are invalid.')
  assert(Number.isInteger(project.best_group) && Number.isInteger(project.best_element) && Number.isInteger(project.image_width) && Number.isInteger(project.image_height), 'Project measurements are invalid.')
  assert(project.profile_snapshot === null || isObject(project.profile_snapshot), 'Microscope profile is invalid.')
  assert(project.provenance === null || isObject(project.provenance), 'Provenance is invalid.')
  const original = decodeImage(document.images.original, 'Original')
  const overlay = decodeImage(document.images.overlay, 'Overlay')
  assert(document.images.overlay.type === 'image/png', 'Overlay must be a PNG image.')
  const { created_at, original_name, overlay_style, flipped, profile_snapshot, provenance, best_group, best_element, lp_per_mm, resolution_mm, image_width, image_height, result } = project
  return {
    project: { created_at, original_name, overlay_style, flipped, profile_snapshot, provenance, best_group, best_element, lp_per_mm, resolution_mm, image_width, image_height, result },
    original, overlay,
  }
}

function reportPayload(report) {
  const { created_at, original_name, overlay_style, flipped, profile_snapshot, provenance, best_group, best_element, lp_per_mm, resolution_mm, image_width, image_height, result } = report
  return { created_at, original_name, overlay_style, flipped, profile_snapshot: profile_snapshot || null, provenance: provenance || null, best_group, best_element, lp_per_mm, resolution_mm, image_width, image_height, result }
}

export function exportProfile(report) {
  const snapshot = report.profile_snapshot
  assert(snapshot?.name, 'This characterization report has no microscope profile to export.')
  const { name, description, overlay_style, flip_setting } = snapshot
  return {
    format: PROFILE_FORMAT,
    version: VERSION,
    exported_at: new Date().toISOString(),
    profile: { name, description: description || '', overlay_style, flip_setting },
  }
}

export function exportCharacterizationReport(report) {
  return {
    format: REPORT_FORMAT,
    version: VERSION,
    exported_at: new Date().toISOString(),
    report: reportPayload(report),
  }
}

export async function exportProject(client, userId, reportId) {
  const { data: report, error } = await client.from('characterization_reports').select('*').eq('id', reportId).eq('user_id', userId).single()
  if (error) throw error
  const bucket = client.storage.from(BUCKET)
  const [original, overlay] = await Promise.all([bucket.download(report.original_path), bucket.download(report.overlay_path)])
  if (original.error) throw new Error(`Could not download the original image: ${original.error.message}`)
  if (overlay.error) throw new Error(`Could not download the overlay image: ${overlay.error.message}`)
  const { original_name } = report
  const originalType = original.data.type.startsWith('image/')
    ? original.data.type
    : IMAGE_TYPES[original_name.split('.').pop().toLowerCase()]
  assert(originalType, 'Could not determine the original image type for export.')
  return {
    format: FORMAT,
    version: VERSION,
    exported_at: new Date().toISOString(),
    project: reportPayload(report),
    images: {
      original: { type: originalType, data: await encodeBlob(original.data) },
      overlay: { type: 'image/png', data: await encodeBlob(overlay.data) },
    },
  }
}

async function resolveProfile(client, userId, snapshot) {
  if (!snapshot?.name) return null
  const { data: profiles, error } = await client.from('microscope_profiles').select('*').eq('user_id', userId)
  if (error) throw error
  const match = profiles?.find((profile) => {
    const suffix = profile.name.match(/ \(imported \d+\)$/)?.[0]
    const sameName = profile.name === snapshot.name ||
      (suffix && profile.name === `${snapshot.name.slice(0, 100 - suffix.length)}${suffix}`)
    return sameName && (profile.description || '') === (snapshot.description || '') &&
      profile.overlay_style === snapshot.overlay_style && profile.flip_setting === snapshot.flip_setting
  })
  if (match) return match.id
  let name = snapshot.name
  if (profiles?.some((profile) => profile.name === name)) {
    let index = 1
    do {
      const suffix = ` (imported ${index++})`
      name = `${snapshot.name.slice(0, 100 - suffix.length)}${suffix}`
    } while (profiles.some((profile) => profile.name === name))
  }
  const { data, error: createError } = await client.from('microscope_profiles').insert({
    id: crypto.randomUUID(), user_id: userId, name,
    description: snapshot.description || '', overlay_style: snapshot.overlay_style || 'classic',
    flip_setting: snapshot.flip_setting || 'auto',
  }).select('id').single()
  if (createError) throw createError
  return data.id
}

export async function importProject(client, userId, parsed) {
  const { project, original, overlay } = parsed
  const id = crypto.randomUUID()
  const extension = project.original_name.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() || '.bin'
  const originalPath = `${userId}/${id}/original${extension}`
  const overlayPath = `${userId}/${id}/overlay.png`
  const bucket = client.storage.from(BUCKET)
  const uploadedPaths = []
  try {
    const profileId = await resolveProfile(client, userId, project.profile_snapshot)
    for (const [path, blob] of [[originalPath, original], [overlayPath, overlay]]) {
      const { error } = await bucket.upload(path, blob, { contentType: blob.type, upsert: false })
      if (error) throw error
      uploadedPaths.push(path)
    }
    const { error } = await client.from('characterization_reports').insert({
      ...project, id, user_id: userId, profile_id: profileId,
      original_path: originalPath, overlay_path: overlayPath,
    })
    if (error) throw error
    return id
  } catch (error) {
    if (uploadedPaths.length) {
      const { error: cleanupError } = await bucket.remove(uploadedPaths)
      if (cleanupError) throw new Error(`${error.message} Image cleanup also failed: ${cleanupError.message}`)
    }
    throw error
  }
}
