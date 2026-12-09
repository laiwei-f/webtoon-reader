/**
 * 轻量级零依赖 ZIP / CBZ 解析器（支持按需懒解压、UTF-8 与 GB18030 中文文件名、Zip64）
 */
(function (global) {
  'use strict';

  const EOCD_SIG = 0x06054b50;
  const ZIP64_LOCATOR_SIG = 0x07064b50;
  const ZIP64_EOCD_SIG = 0x06064b50;
  const CD_ENTRY_SIG = 0x02014b50;
  const LOCAL_HEADER_SIG = 0x04034b50;

  const IMAGE_MIME = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml'
  };

  function getMimeByName(filename) {
    const idx = filename.lastIndexOf('.');
    if (idx === -1) return 'application/octet-stream';
    const ext = filename.slice(idx + 1).toLowerCase();
    return IMAGE_MIME[ext] || 'application/octet-stream';
  }

  function isImageFilename(filename) {
    if (!filename) return false;
    const base = filename.split('/').pop().split('\\').pop();
    if (!base || base.startsWith('.')) return false;
    if (filename.includes('__MACOSX/')) return false;
    const idx = base.lastIndexOf('.');
    if (idx === -1) return false;
    const ext = base.slice(idx + 1).toLowerCase();
    return Object.prototype.hasOwnProperty.call(IMAGE_MIME, ext);
  }

  function decodeFileName(bytes, isUtf8) {
    if (isUtf8) {
      return new TextDecoder('utf-8').decode(bytes);
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (_) {
      try {
        return new TextDecoder('gb18030').decode(bytes);
      } catch (__) {
        return new TextDecoder('utf-8').decode(bytes);
      }
    }
  }

  function readUint64(view, offset) {
    const low = view.getUint32(offset, true);
    const high = view.getUint32(offset + 4, true);
    return high * 4294967296 + low;
  }

  async function readSliceBuffer(file, start, length) {
    return file.slice(start, start + length).arrayBuffer();
  }

  async function parseZipEntries(file) {
    const size = file.size;
    if (size < 22) {
      throw new Error(`文件过小，不是有效的 ZIP/CBZ 压缩包：${file.name}`);
    }

    const tailSize = Math.min(size, 65557);
    const tailStart = size - tailSize;
    const tailBuf = await readSliceBuffer(file, tailStart, tailSize);
    const tailView = new DataView(tailBuf);

    let eocdOffsetInTail = -1;
    for (let i = tailSize - 22; i >= 0; i--) {
      if (tailView.getUint32(i, true) === EOCD_SIG) {
        const commentLen = tailView.getUint16(i + 20, true);
        if (i + 22 + commentLen === tailSize) {
          eocdOffsetInTail = i;
          break;
        }
      }
    }

    if (eocdOffsetInTail === -1) {
      throw new Error(`未找到 ZIP 目录结构（仅支持 .zip / .cbz 格式）：${file.name}`);
    }

    let cdSize = tailView.getUint32(eocdOffsetInTail + 12, true);
    let cdOffset = tailView.getUint32(eocdOffsetInTail + 16, true);
    const eocdAbsOffset = tailStart + eocdOffsetInTail;

    // 检查 Zip64
    if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {
      const locOffset = eocdAbsOffset - 20;
      if (locOffset >= 0) {
        const locBuf = await readSliceBuffer(file, locOffset, 20);
        const locView = new DataView(locBuf);
        if (locView.getUint32(0, true) === ZIP64_LOCATOR_SIG) {
          const z64Offset = readUint64(locView, 8);
          const z64Buf = await readSliceBuffer(file, z64Offset, 56);
          const z64View = new DataView(z64Buf);
          if (z64View.getUint32(0, true) === ZIP64_EOCD_SIG) {
            cdSize = readUint64(z64View, 40);
            cdOffset = readUint64(z64View, 48);
          }
        }
      }
    }

    if (cdOffset + cdSize > size) {
      throw new Error(`压缩包目录区已损坏：${file.name}`);
    }

    const cdBuf = await readSliceBuffer(file, cdOffset, cdSize);
    const cdView = new DataView(cdBuf);
    const cdBytes = new Uint8Array(cdBuf);

    const entries = [];
    let pos = 0;

    while (pos + 46 <= cdSize) {
      const sig = cdView.getUint32(pos, true);
      if (sig !== CD_ENTRY_SIG) break;

      const flags = cdView.getUint16(pos + 8, true);
      const method = cdView.getUint16(pos + 10, true);
      let compSize = cdView.getUint32(pos + 20, true);
      let uncompSize = cdView.getUint32(pos + 24, true);
      const nameLen = cdView.getUint16(pos + 28, true);
      const extraLen = cdView.getUint16(pos + 30, true);
      const commentLen = cdView.getUint16(pos + 32, true);
      let localHeaderOffset = cdView.getUint32(pos + 42, true);

      const nameStart = pos + 46;
      const nameBytes = cdBytes.subarray(nameStart, nameStart + nameLen);
      const name = decodeFileName(nameBytes, (flags & 0x0800) !== 0);

      // 解析 Zip64 Extra Field
      if (extraLen >= 4 && (compSize === 0xffffffff || uncompSize === 0xffffffff || localHeaderOffset === 0xffffffff)) {
        let exPos = nameStart + nameLen;
        const exEnd = exPos + extraLen;
        while (exPos + 4 <= exEnd) {
          const headerId = cdView.getUint16(exPos, true);
          const dataSize = cdView.getUint16(exPos + 2, true);
          if (headerId === 0x0001) {
            let fieldOff = exPos + 4;
            if (uncompSize === 0xffffffff && fieldOff + 8 <= exPos + 4 + dataSize) {
              uncompSize = readUint64(cdView, fieldOff);
              fieldOff += 8;
            }
            if (compSize === 0xffffffff && fieldOff + 8 <= exPos + 4 + dataSize) {
              compSize = readUint64(cdView, fieldOff);
              fieldOff += 8;
            }
            if (localHeaderOffset === 0xffffffff && fieldOff + 8 <= exPos + 4 + dataSize) {
              localHeaderOffset = readUint64(cdView, fieldOff);
            }
            break;
          }
          exPos += 4 + dataSize;
        }
      }

      pos = nameStart + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;
      if ((flags & 0x0001) !== 0) {
        // 加密压缩包无法直接解密
        continue;
      }
      if (!isImageFilename(name)) continue;

      entries.push({
        name,
        method,
        compSize,
        uncompSize,
        localHeaderOffset,
        mime: getMimeByName(name)
      });
    }

    return entries;
  }

  async function extractZipEntryBlob(file, entry) {
    const headerBuf = await readSliceBuffer(file, entry.localHeaderOffset, 30);
    const headerView = new DataView(headerBuf);
    if (headerView.getUint32(0, true) !== LOCAL_HEADER_SIG) {
      throw new Error(`压缩包条目头损坏：${entry.name}`);
    }

    const localNameLen = headerView.getUint16(26, true);
    const localExtraLen = headerView.getUint16(28, true);
    const dataOffset = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = file.slice(dataOffset, dataOffset + entry.compSize);

    if (entry.method === 0) {
      return new Blob([await compressedSlice.arrayBuffer()], { type: entry.mime });
    }

    if (entry.method === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('当前浏览器不支持 DecompressionStream，无法解压 Deflate 压缩包');
      }
      const stream = compressedSlice.stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const decompressedBuf = await new Response(stream).arrayBuffer();
      return new Blob([decompressedBuf], { type: entry.mime });
    }

    throw new Error(`暂不支持的 ZIP 压缩算法 (method=${entry.method})：${entry.name}`);
  }

  global.ScrollToonZip = {
    parseZipEntries,
    extractZipEntryBlob,
    isImageFilename
  };
})(window);
