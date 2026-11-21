const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_IMAGE_SIZE = 5 * 1024 * 1024

export type ImageUploadResult = {
  url: string
  name: string
  size: number
  type: string
  width: number
  height: number
}

export function isImageFile(file: File): boolean {
  return ALLOWED_IMAGE_TYPES.includes(file.type)
}

export function validateImageFile(file: File): { ok: true } | { ok: false; message: string } {
  if (!isImageFile(file)) {
    return { ok: false, message: 'نوع الملف غير مدعوم. استخدم JPG أو PNG أو WEBP أو GIF.' }
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return { ok: false, message: 'حجم الصورة يتجاوز 5 ميجابايت.' }
  }
  return { ok: true }
}

export async function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('فشل قراءة أبعاد الصورة.'))
    }
    img.src = url
  })
}

export async function uploadImageFile(file: File): Promise<ImageUploadResult> {
  const check = validateImageFile(file)
  if (!check.ok) throw new Error(check.message)

  const { width, height } = await readImageDimensions(file)

  const formData = new FormData()
  formData.append('file', file)

  const res = await fetch('/api/upload', { method: 'POST', body: formData })

  if (!res.ok) {
    let message = 'فشل رفع الصورة.'
    try {
      const data = await res.json()
      if (data && data.message) message = data.message
    } catch (_e) {
      // تجاهل
    }
    throw new Error(message)
  }

  const data = await res.json()
  if (!data || !data.url) throw new Error('الخادم لم يُرجع رابط الصورة.')

  return {
    url: data.url,
    name: file.name,
    size: file.size,
    type: file.type,
    width,
    height,
  }
}
