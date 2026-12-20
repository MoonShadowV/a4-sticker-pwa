/**
 * 轻量 JPEG APP1 EXIF 拍摄日期解析器（无外部依赖、绝不抛异常）。
 * 返回格式：YYYY.MM.DD，解析失败或非 JPEG 时返回 null。
 */
export function formatShortDate(exifDate: string | null): string | null {
  if (!exifDate) return null;
  const m = exifDate.match(/^(\d{4})[.:/-](\d{2})[.:/-](\d{2})$/);
  if (!m) return null;
  return `${m[2]}.${m[3]}`;
}

export async function readExifDate(blob: Blob): Promise<string | null> {
  try {
    // 仅读取文件前 128KB，极速且零内存压力
    const headerBuf = await blob.slice(0, 128 * 1024).arrayBuffer();
    const view = new DataView(headerBuf);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return null;
    }

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      if (marker === 0xffda || marker === 0xffd9) break;
      const len = view.getUint16(offset + 2, false);
      if (len < 2 || offset + 2 + len > view.byteLength) break;

      if (marker === 0xffe1 && len >= 14) {
        // Check "Exif\0\0"
        const isExif =
          view.getUint32(offset + 4, false) === 0x45786966 &&
          view.getUint16(offset + 8, false) === 0x0000;
        if (isExif) {
          const tiffStart = offset + 10;
          const dateStr = parseTiffDate(view, tiffStart, offset + 2 + len);
          if (dateStr) return dateStr;
        }
      }
      offset += 2 + len;
    }
    return null;
  } catch {
    return null;
  }
}

function parseTiffDate(view: DataView, tiffStart: number, limit: number): string | null {
  if (tiffStart + 8 > limit) return null;
  const endian = view.getUint16(tiffStart, false);
  const little = endian === 0x4949;
  if (!little && endian !== 0x4d4d) return null;

  const ifd0Rel = view.getUint32(tiffStart + 4, little);
  const ifd0 = tiffStart + ifd0Rel;
  if (ifd0 + 2 > limit) return null;

  let dateTimeFallback: string | null = null;
  let exifIfdOffset: number | null = null;

  const count0 = view.getUint16(ifd0, little);
  for (let i = 0; i < count0; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > limit) break;
    const tag = view.getUint16(entry, little);
    if (tag === 0x8769) {
      exifIfdOffset = view.getUint32(entry + 8, little);
    } else if (tag === 0x0132) {
      const valRel = view.getUint32(entry + 8, little);
      dateTimeFallback = readAsciiDate(view, tiffStart + valRel, limit);
    }
  }

  if (exifIfdOffset !== null) {
    const exifIfd = tiffStart + exifIfdOffset;
    if (exifIfd + 2 <= limit) {
      const countE = view.getUint16(exifIfd, little);
      for (let i = 0; i < countE; i++) {
        const entry = exifIfd + 2 + i * 12;
        if (entry + 12 > limit) break;
        const tag = view.getUint16(entry, little);
        if (tag === 0x9003 || tag === 0x9004) {
          const valRel = view.getUint32(entry + 8, little);
          const orig = readAsciiDate(view, tiffStart + valRel, limit);
          if (orig) return orig;
        }
      }
    }
  }

  return dateTimeFallback;
}

function readAsciiDate(view: DataView, pos: number, limit: number): string | null {
  if (pos + 10 > limit) return null;
  let s = '';
  for (let i = 0; i < 10; i++) {
    s += String.fromCharCode(view.getUint8(pos + i));
  }
  const m = s.match(/^(\d{4}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  return `${m[1]}.${m[2]}.${m[3]}`;
}
