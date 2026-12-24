import { NextResponse } from "next/server"
import { uploadToR2 } from "@/lib/r2/client"
import { isSupabaseConfigured } from "@/lib/supabase/server"
import { getAuthenticatedServerUser } from "@/lib/supabase/authServer"

// Allowed raster image MIME types (SVG excluded to prevent Stored XSS)
const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
}

// Maximum file size: 5MB
const MAX_FILE_SIZE = 5 * 1024 * 1024

// Valid folder names
const VALID_FOLDERS = new Set([
  "avatars",
  "places",
  "articles",
  "reviews",
  "uploads",
  "banners",
])

/**
 * Verify image type from binary magic bytes instead of trusting client headers.
 */
function detectImageMimeFromBuffer(buffer: Buffer): string | null {
  if (buffer.length < 12) return null

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg"
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png"
  }

  // GIF: GIF87a or GIF89a
  const gifSig = buffer.subarray(0, 6).toString("ascii")
  if (gifSig === "GIF87a" || gifSig === "GIF89a") {
    return "image/gif"
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp"
  }

  // AVIF: ....ftypavif or ....ftypavis
  const ftyp = buffer.subarray(4, 12).toString("ascii")
  if (ftyp === "ftypavif" || ftyp === "ftypavis") {
    return "image/avif"
  }

  return null
}

export async function POST(request: Request) {
  try {
    // 0. Always require verified Supabase authentication
    if (!isSupabaseConfigured) {
      return NextResponse.json(
        {
          success: false,
          error: "Hệ thống xác thực chưa được cấu hình.",
        },
        { status: 503 },
      )
    }

    const authUser = await getAuthenticatedServerUser(request)
    if (!authUser) {
      return NextResponse.json(
        {
          success: false,
          error: "Yêu cầu đăng nhập tài khoản hợp lệ để tải ảnh lên hệ thống.",
        },
        { status: 401 },
      )
    }

    const formData = await request.formData()
    const file = formData.get("file") as File | null
    const rawFolder = (formData.get("folder") as string) || "uploads"
    const folder = VALID_FOLDERS.has(rawFolder) ? rawFolder : "uploads"

    if (!file) {
      return NextResponse.json(
        { success: false, error: "Vui lòng chọn file hình ảnh để tải lên." },
        { status: 400 },
      )
    }

    // 1. Validate declared MIME type (early reject)
    if (!MIME_TO_EXTENSION[file.type]) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Định dạng file không được hỗ trợ. Chỉ chấp nhận JPG, PNG, WebP, AVIF, GIF.",
        },
        { status: 400 },
      )
    }

    // 2. Validate File Size
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error: "Dung lượng ảnh không hợp lệ hoặc vượt quá giới hạn 5MB.",
        },
        { status: 400 },
      )
    }

    // 3. Read bytes and verify actual binary magic signature
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const verifiedMime = detectImageMimeFromBuffer(buffer)

    if (!verifiedMime || !MIME_TO_EXTENSION[verifiedMime]) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Nội dung file không khớp với định dạng ảnh hợp lệ (JPG, PNG, WebP, AVIF, GIF).",
        },
        { status: 400 },
      )
    }

    // 4. Create unique sanitized key scoped cleanly using verified extension
    const extension = MIME_TO_EXTENSION[verifiedMime]
    const randomSuffix = Math.random().toString(36).substring(2, 10)
    const key = `${folder}/${authUser.id}/${Date.now()}-${randomSuffix}.${extension}`

    // 5. Upload to Cloudflare R2 using verified Content-Type
    const publicUrl = await uploadToR2({
      buffer,
      key,
      contentType: verifiedMime,
      cacheControl: "public, max-age=31536000, immutable",
    })

    return NextResponse.json({
      success: true,
      url: publicUrl,
      key,
      size: buffer.byteLength,
      mimeType: verifiedMime,
      name: file.name || `image.${extension}`,
    })
  } catch (error) {
    console.error("API /api/upload error:", error)
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Lỗi máy chủ khi tải ảnh lên Cloudflare R2.",
      },
      { status: 500 },
    )
  }
}
