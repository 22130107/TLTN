import { supabase } from "@/lib/supabase/client"

export interface CompressWebPOptions {
  maxWidth?: number
  maxHeight?: number
  quality?: number
}

export interface CompressedImageResult {
  file: File
  originalSize: number
  compressedSize: number
  width: number
  height: number
}

export interface UploadedImageResult {
  url: string
  size: number
  mimeType: string
  name: string
}

const MAX_R2_UPLOAD_BYTES = 4.5 * 1024 * 1024 // Leave buffer below 5MB API limit

/**
 * Load an image File into an HTMLImageElement for Canvas rendering.
 */
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new window.Image()

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error(`Không thể đọc file ảnh "${file.name}".`))
    }

    img.src = objectUrl
  })
}

/**
 * Render an HTMLImageElement onto an offscreen Canvas and export as WebP Blob.
 */
function renderCanvasToWebPBlob(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas")
    canvas.width = targetWidth
    canvas.height = targetHeight

    const ctx = canvas.getContext("2d")
    if (!ctx) {
      reject(new Error("Trình duyệt không hỗ trợ xử lý ảnh Canvas."))
      return
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Không thể nén ảnh sang định dạng WebP."))
          return
        }
        resolve(blob)
      },
      "image/webp",
      quality,
    )
  })
}

/**
 * Compute proportional dimensions constrained by maxWidth and maxHeight without upscaling.
 */
function computeScaledDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  let width = naturalWidth
  let height = naturalHeight

  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width)
    width = maxWidth
  }
  if (height > maxHeight) {
    width = Math.round((width * maxHeight) / height)
    height = maxHeight
  }

  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  }
}

/**
 * Compress a local image File into WebP format on the client before uploading.
 */
export async function compressImageToWebP(
  file: File,
  options: CompressWebPOptions = {},
): Promise<CompressedImageResult> {
  if (!file.type.startsWith("image/")) {
    throw new Error(`File "${file.name}" không phải là định dạng hình ảnh.`)
  }

  const maxWidth = options.maxWidth ?? 1920
  const maxHeight = options.maxHeight ?? 1920
  const quality = options.quality ?? 0.85

  const img = await loadImageFromFile(file)
  const initialDims = computeScaledDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxWidth,
    maxHeight,
  )

  let finalWidth = initialDims.width
  let finalHeight = initialDims.height
  let blob = await renderCanvasToWebPBlob(img, finalWidth, finalHeight, quality)

  // Retry once at smaller dimensions and lower quality if still near the 5MB upload limit
  if (blob.size > MAX_R2_UPLOAD_BYTES) {
    const fallbackDims = computeScaledDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      Math.min(maxWidth, 1440),
      Math.min(maxHeight, 1440),
    )
    finalWidth = fallbackDims.width
    finalHeight = fallbackDims.height
    blob = await renderCanvasToWebPBlob(
      img,
      finalWidth,
      finalHeight,
      Math.min(quality, 0.7),
    )
  }

  const baseName = file.name.replace(/\.[^/.]+$/, "") || "image"
  const webpFile = new File([blob], `${baseName}.webp`, {
    type: "image/webp",
    lastModified: Date.now(),
  })

  return {
    file: webpFile,
    originalSize: file.size,
    compressedSize: webpFile.size,
    width: finalWidth,
    height: finalHeight,
  }
}

/**
 * Upload an image File to Cloudflare R2 via POST /api/upload with Supabase auth token.
 */
export async function uploadImageToR2(
  file: File,
  folder = "articles",
): Promise<UploadedImageResult> {
  const formData = new FormData()
  formData.append("file", file)
  formData.append("folder", folder)

  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData?.session?.access_token
  const headers: Record<string, string> = {}
  if (token) {
    headers["Authorization"] = `Bearer ${token}`
  }

  const res = await fetch("/api/upload", {
    method: "POST",
    headers,
    body: formData,
  })

  const data = await res.json()

  if (!res.ok || !data.success || !data.url) {
    throw new Error(data.error || "Tải ảnh lên máy chủ thất bại.")
  }

  return {
    url: data.url as string,
    size: Number(data.size) || file.size,
    mimeType: (data.mimeType as string) || file.type,
    name: (data.name as string) || file.name,
  }
}
