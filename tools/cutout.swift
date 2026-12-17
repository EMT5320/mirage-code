import Accelerate
import CoreGraphics
import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

struct CLIOptions {
    var inputPath: String
    var outputPath: String
    var despillNative: Bool = false
    var forceVision: Bool = false
    var noDespill: Bool = false
    var keepSpecks: Bool = false
}

struct RGBColor {
    var r: Float // 0...1
    var g: Float
    var b: Float

    var r8: Int { Int((r * 255.0).rounded().clamped(to: 0...255)) }
    var g8: Int { Int((g * 255.0).rounded().clamped(to: 0...255)) }
    var b8: Int { Int((b * 255.0).rounded().clamped(to: 0...255)) }
    var hex: String { String(format: "#%02X%02X%02X", r8, g8, b8) }
}

struct BackgroundEstimate {
    var color: RGBColor
    var spread: Float // Median Euclidean RGB distance (0...255 scale) from estimated bg
    var isFlat: Bool { spread < 12.0 }
}

extension Comparable {
    func clamped(to range: ClosedRange<Self>) -> Self {
        min(max(self, range.lowerBound), range.upperBound)
    }
}

enum CutoutError: Error, CustomStringConvertible {
    case usage(String)
    case loadFailed(String)
    case visionFailed(String)
    case unsupportedOS
    case saveFailed(String)

    var description: String {
        switch self {
        case .usage(let msg): return msg
        case .loadFailed(let msg): return "Load error: \(msg)"
        case .visionFailed(let msg): return "Vision error: \(msg)"
        case .unsupportedOS: return "macOS 14.0+ is required for VNGenerateForegroundInstanceMaskRequest."
        case .saveFailed(let msg): return "Save error: \(msg)"
        }
    }
}

func parseArgs() throws -> CLIOptions {
    var positional: [String] = []
    var despillNative = false
    var forceVision = false
    var noDespill = false
    var keepSpecks = false

    for arg in CommandLine.arguments.dropFirst() {
        switch arg {
        case "--despill-native":
            despillNative = true
        case "--force-vision":
            forceVision = true
        case "--no-despill":
            noDespill = true
        case "--keep-specks":
            keepSpecks = true
        case "-h", "--help":
            throw CutoutError.usage(
                "Usage: cutout [--despill-native] [--force-vision] [--no-despill] [--keep-specks] <input.png> <output.png>"
            )
        default:
            if arg.hasPrefix("-") {
                throw CutoutError.usage("Unknown option: \(arg)")
            }
            positional.append(arg)
        }
    }

    guard positional.count == 2 else {
        throw CutoutError.usage(
            "Usage: cutout [--despill-native] [--force-vision] [--no-despill] [--keep-specks] <input.png> <output.png>"
        )
    }

    return CLIOptions(
        inputPath: positional[0],
        outputPath: positional[1],
        despillNative: despillNative,
        forceVision: forceVision,
        noDespill: noDespill,
        keepSpecks: keepSpecks
    )
}

func loadImage(at path: String) throws -> (cgImage: CGImage, hasAlpha: Bool) {
    let url = URL(fileURLWithPath: path)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
        throw CutoutError.loadFailed("Cannot open image at \(path)")
    }
    let options: [CFString: Any] = [
        kCGImageSourceShouldCache: false,
        kCGImageSourceShouldAllowFloat: false,
    ]
    guard var cgImage = CGImageSourceCreateImageAtIndex(source, 0, options as CFDictionary) else {
        throw CutoutError.loadFailed("Cannot decode image at \(path)")
    }

    let alphaInfo = cgImage.alphaInfo
    let hasAlpha = (
        alphaInfo == .first ||
        alphaInfo == .last ||
        alphaInfo == .premultipliedFirst ||
        alphaInfo == .premultipliedLast ||
        alphaInfo == .alphaOnly
    )

    if let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
       let orientNum = props[kCGImagePropertyOrientation] as? Int32,
       orientNum != 1, orientNum >= 1, orientNum <= 8,
       let srgb = CGColorSpace(name: CGColorSpace.sRGB) {
        let ci = CIImage(cgImage: cgImage).oriented(forExifOrientation: orientNum)
        let ctx = CIContext(options: [.workingColorSpace: srgb])
        if let oriented = ctx.createCGImage(ci, from: ci.extent, format: .RGBA8, colorSpace: srgb) {
            cgImage = oriented
        }
    }

    return (cgImage, hasAlpha)
}

/// Converts any CGImage into tightly packed straight (unpremultiplied) sRGB RGBA8 bytes.
func extractStraightRGBA(from cgImage: CGImage) throws -> (bytes: [UInt8], width: Int, height: Int) {
    let width = cgImage.width
    let height = cgImage.height
    guard width > 0, height > 0 else {
        throw CutoutError.loadFailed("Image has zero dimensions")
    }
    guard let srgb = CGColorSpace(name: CGColorSpace.sRGB),
          var format = vImage_CGImageFormat(
              bitsPerComponent: 8,
              bitsPerPixel: 32,
              colorSpace: srgb,
              bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
              renderingIntent: .defaultIntent
          ) else {
        throw CutoutError.loadFailed("Failed to create sRGB RGBA8 format")
    }

    var buffer = vImage_Buffer()
    let err = vImageBuffer_InitWithCGImage(&buffer, &format, nil, cgImage, vImage_Flags(kvImageNoFlags))
    guard err == kvImageNoError else {
        throw CutoutError.loadFailed("vImageBuffer_InitWithCGImage failed with code \(err)")
    }
    defer { buffer.free() }

    let packedRowBytes = width * 4
    var out = [UInt8](repeating: 0, count: packedRowBytes * height)
    guard let srcData = buffer.data else {
        throw CutoutError.loadFailed("vImage buffer data is nil")
    }

    out.withUnsafeMutableBytes { dstRaw in
        guard let dstBase = dstRaw.baseAddress else { return }
        for y in 0..<height {
            let srcRow = srcData.advanced(by: y * buffer.rowBytes)
            let dstRow = dstBase.advanced(by: y * packedRowBytes)
            memcpy(dstRow, srcRow, packedRowBytes)
        }
    }

    return (out, width, height)
}

struct CornerStats {
    var avgAll4: Float
    var topLeft: Float
    var topRight: Float
    var bottomLeft: Float
    var bottomRight: Float
    var borderTransparentRatio: Float
}

func measureCorners(rgba: [UInt8], width: Int, height: Int) -> CornerStats {
    let patch = max(1, min(16, min(width, height) / 40))

    func patchMeanAlpha(x0: Int, y0: Int) -> Float {
        var sum: Int = 0
        var count: Int = 0
        let xEnd = min(width, x0 + patch)
        let yEnd = min(height, y0 + patch)
        for y in max(0, y0)..<yEnd {
            let row = y * width * 4
            for x in max(0, x0)..<xEnd {
                sum += Int(rgba[row + x * 4 + 3])
                count += 1
            }
        }
        return count > 0 ? Float(sum) / (Float(count) * 255.0) : 1.0
    }

    let tl = patchMeanAlpha(x0: 0, y0: 0)
    let tr = patchMeanAlpha(x0: width - patch, y0: 0)
    let bl = patchMeanAlpha(x0: 0, y0: height - patch)
    let br = patchMeanAlpha(x0: width - patch, y0: height - patch)

    // Sample top/left/right outer border pixels for wide-skirt native RGBA detection.
    var borderTotal = 0
    var borderTrans = 0
    let step = max(1, min(width, height) / 200)
    for x in stride(from: 0, to: width, by: step) {
        if rgba[x * 4 + 3] < 26 { borderTrans += 1 }
        borderTotal += 1
    }
    for y in stride(from: 0, to: height, by: step) {
        let row = y * width * 4
        if rgba[row + 3] < 26 { borderTrans += 1 }
        if rgba[row + (width - 1) * 4 + 3] < 26 { borderTrans += 1 }
        borderTotal += 2
    }

    return CornerStats(
        avgAll4: (tl + tr + bl + br) * 0.25,
        topLeft: tl,
        topRight: tr,
        bottomLeft: bl,
        bottomRight: br,
        borderTransparentRatio: borderTotal > 0 ? Float(borderTrans) / Float(borderTotal) : 0.0
    )
}

func medianUInt8(_ values: [UInt8]) -> Float {
    guard !values.isEmpty else { return 1.0 }
    let sorted = values.sorted()
    let mid = sorted.count / 2
    if sorted.count % 2 == 1 {
        return Float(sorted[mid])
    }
    return 0.5 * Float(Int(sorted[mid - 1]) + Int(sorted[mid]))
}

func medianFloat(_ values: [Float]) -> Float {
    guard !values.isEmpty else { return 0.0 }
    let sorted = values.sorted()
    let mid = sorted.count / 2
    if sorted.count % 2 == 1 {
        return sorted[mid]
    }
    return 0.5 * (sorted[mid - 1] + sorted[mid])
}

/// Estimates the background RGB from top/left/right borders and corners (avoiding the bottom edge where a character stands).
func estimateBackground(rgba: [UInt8], width: Int, height: Int, minAlpha: UInt8 = 1) -> BackgroundEstimate {
    let margin = max(2, min(10, min(width, height) / 80))
    let step = max(1, min(width, height) / 256)
    let cornerPatch = max(2, min(20, min(width, height) / 30))

    var rs: [UInt8] = []
    var gs: [UInt8] = []
    var bs: [UInt8] = []
    rs.reserveCapacity(4096)
    gs.reserveCapacity(4096)
    bs.reserveCapacity(4096)

    func sample(x: Int, y: Int, weight: Int = 1) {
        let idx = (y * width + x) * 4
        guard rgba[idx + 3] >= minAlpha else { return }
        let r = rgba[idx], g = rgba[idx + 1], b = rgba[idx + 2]
        for _ in 0..<weight {
            rs.append(r)
            gs.append(g)
            bs.append(b)
        }
    }

    // Top edge
    for y in 0..<min(margin, height) {
        for x in stride(from: 0, to: width, by: step) {
            sample(x: x, y: y)
        }
    }
    // Left and right edges (upper 80% so wide hems/skirts at bottom don't bias median)
    let sideEndY = max(margin, (height * 4) / 5)
    for y in stride(from: 0, to: sideEndY, by: step) {
        for x in 0..<min(margin, width) {
            sample(x: x, y: y)
        }
        for x in max(0, width - margin)..<width {
            sample(x: x, y: y)
        }
    }
    // Extra weight on top-left and top-right corners
    let cStep = max(1, cornerPatch / 8)
    for y in stride(from: 0, to: cornerPatch, by: cStep) {
        for x in stride(from: 0, to: cornerPatch, by: cStep) {
            sample(x: x, y: y, weight: 2)
            sample(x: width - 1 - x, y: y, weight: 2)
        }
    }

    // Fallback for native RGBA with totally transparent borders: sample low-alpha fringe pixels.
    if rs.isEmpty {
        let fStep = max(1, min(width, height) / 256)
        for y in stride(from: 0, to: height, by: fStep) {
            let row = y * width * 4
            for x in stride(from: 0, to: width, by: fStep) {
                let a = rgba[row + x * 4 + 3]
                if a >= 4 && a <= 64 {
                    rs.append(rgba[row + x * 4])
                    gs.append(rgba[row + x * 4 + 1])
                    bs.append(rgba[row + x * 4 + 2])
                }
            }
        }
    }

    guard !rs.isEmpty else {
        return BackgroundEstimate(color: RGBColor(r: 1, g: 1, b: 1), spread: 0)
    }

    let r0 = medianUInt8(rs)
    let g0 = medianUInt8(gs)
    let b0 = medianUInt8(bs)

    // Refine with inliers close to initial median (so even ~40% edge intrusion stays accurate).
    var dists = [Float](repeating: 0, count: rs.count)
    for i in 0..<rs.count {
        let dr = Float(rs[i]) - r0
        let dg = Float(gs[i]) - g0
        let db = Float(bs[i]) - b0
        dists[i] = sqrtf(dr * dr + dg * dg + db * db)
    }
    let spread = medianFloat(dists)

    let inlierCutoff = max(18.0, spread * 2.5)
    var inR: [UInt8] = []
    var inG: [UInt8] = []
    var inB: [UInt8] = []
    for i in 0..<rs.count where dists[i] <= inlierCutoff {
        inR.append(rs[i])
        inG.append(gs[i])
        inB.append(bs[i])
    }

    let rf = inR.isEmpty ? r0 : medianUInt8(inR)
    let gf = inG.isEmpty ? g0 : medianUInt8(inG)
    let bf = inB.isEmpty ? b0 : medianUInt8(inB)

    return BackgroundEstimate(
        color: RGBColor(r: rf / 255.0, g: gf / 255.0, b: bf / 255.0),
        spread: spread
    )
}

struct MaskResult {
    var alpha: [Float] // 0...1, length width * height
    var usedColorFallback: Bool
    var instanceCount: Int
    var keptInstances: Int
}

/// Generates a soft anti-aliased foreground alpha mask via Vision, falling back to border-connected
/// color-key segmentation only if Vision returns no instances on a flat solid background.
@available(macOS 14.0, *)
func generateForegroundMask(
    cgImage: CGImage,
    rgba: [UInt8],
    width: Int,
    height: Int,
    bg: BackgroundEstimate
) throws -> MaskResult {
    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    try handler.perform([request])

    if let observation = request.results?.first, !observation.allInstances.isEmpty {
        let selected = selectMainInstances(observation: observation)
        let scaledBuffer = try observation.generateScaledMaskForImage(forInstances: selected, from: handler)
        var alpha = extractAlphaBuffer(from: scaledBuffer, targetWidth: width, targetHeight: height)

        // If Vision somehow produced an all-zero mask on a flat bg, fall through to color key.
        let nonZero = alpha.reduce(0) { $0 + ($1 > 0.05 ? 1 : 0) }
        if nonZero > 0 {
            if bg.isFlat {
                refineFlatBackgroundHalo(alpha: &alpha, rgba: rgba, width: width, height: height, bg: bg)
            }
            return MaskResult(
                alpha: alpha,
                usedColorFallback: false,
                instanceCount: observation.allInstances.count,
                keptInstances: selected.count
            )
        }
    }

    if bg.isFlat {
        let alpha = colorKeyFallbackMask(rgba: rgba, width: width, height: height, bg: bg)
        return MaskResult(alpha: alpha, usedColorFallback: true, instanceCount: 0, keptInstances: 0)
    }

    throw CutoutError.visionFailed("Vision found no foreground instances and background is not uniform (spread=\(bg.spread))")
}

@available(macOS 14.0, *)
func selectMainInstances(observation: VNInstanceMaskObservation) -> IndexSet {
    let all = observation.allInstances
    if all.count <= 1 { return all }

    let maskBuf = observation.instanceMask
    CVPixelBufferLockBaseAddress(maskBuf, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(maskBuf, .readOnly) }

    guard let base = CVPixelBufferGetBaseAddress(maskBuf) else { return all }
    let mw = CVPixelBufferGetWidth(maskBuf)
    let mh = CVPixelBufferGetHeight(maskBuf)
    let rowBytes = CVPixelBufferGetBytesPerRow(maskBuf)

    struct InstInfo {
        var count: Int = 0
        var minX: Int = Int.max
        var minY: Int = Int.max
        var maxX: Int = -1
        var maxY: Int = -1
    }

    var stats: [Int: InstInfo] = [:]
    for y in 0..<mh {
        let row = base.advanced(by: y * rowBytes).assumingMemoryBound(to: UInt8.self)
        for x in 0..<mw {
            let id = Int(row[x])
            guard id > 0 else { continue }
            var info = stats[id] ?? InstInfo()
            info.count += 1
            if x < info.minX { info.minX = x }
            if y < info.minY { info.minY = y }
            if x > info.maxX { info.maxX = x }
            if y > info.maxY { info.maxY = y }
            stats[id] = info
        }
    }

    guard let largest = stats.max(by: { $0.value.count < $1.value.count }) else {
        return all
    }

    var selected = IndexSet(integer: largest.key)
    let main = largest.value
    let padX = max(4, mw / 25)
    let padY = max(4, mh / 25)
    let minNearArea = max(16, main.count / 150)
    let minIndependentArea = max(64, (main.count * 8) / 100)

    for (id, info) in stats where id != largest.key {
        let nearMain =
            info.maxX >= main.minX - padX &&
            info.minX <= main.maxX + padX &&
            info.maxY >= main.minY - padY &&
            info.minY <= main.maxY + padY
        if info.count >= minIndependentArea || (nearMain && info.count >= minNearArea) {
            selected.insert(id)
        }
    }
    return selected
}

func extractAlphaBuffer(from pixelBuffer: CVPixelBuffer, targetWidth: Int, targetHeight: Int) -> [Float] {
    CVPixelBufferLockBaseAddress(pixelBuffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(pixelBuffer, .readOnly) }

    let bw = CVPixelBufferGetWidth(pixelBuffer)
    let bh = CVPixelBufferGetHeight(pixelBuffer)
    let rowBytes = CVPixelBufferGetBytesPerRow(pixelBuffer)
    let pixelFormat = CVPixelBufferGetPixelFormatType(pixelBuffer)
    guard let base = CVPixelBufferGetBaseAddress(pixelBuffer) else {
        return [Float](repeating: 0, count: targetWidth * targetHeight)
    }

    var src = [Float](repeating: 0, count: bw * bh)
    if pixelFormat == kCVPixelFormatType_OneComponent32Float {
        for y in 0..<bh {
            let row = base.advanced(by: y * rowBytes).assumingMemoryBound(to: Float.self)
            let dstRow = y * bw
            for x in 0..<bw {
                src[dstRow + x] = row[x].clamped(to: 0...1)
            }
        }
    } else if pixelFormat == kCVPixelFormatType_OneComponent8 {
        for y in 0..<bh {
            let row = base.advanced(by: y * rowBytes).assumingMemoryBound(to: UInt8.self)
            let dstRow = y * bw
            for x in 0..<bw {
                src[dstRow + x] = Float(row[x]) / 255.0
            }
        }
    } else {
        // Generic float fallback via vImage/CIImage
        let ci = CIImage(cvPixelBuffer: pixelBuffer)
        let ctx = CIContext()
        var gray = [UInt8](repeating: 0, count: targetWidth * targetHeight)
        let rect = CGRect(x: 0, y: 0, width: targetWidth, height: targetHeight)
        ctx.render(ci, toBitmap: &gray, rowBytes: targetWidth, bounds: rect, format: .L8, colorSpace: nil)
        return gray.map { Float($0) / 255.0 }
    }

    if bw == targetWidth && bh == targetHeight {
        return src
    }

    // Bilinear resample to exact target dimensions.
    var dst = [Float](repeating: 0, count: targetWidth * targetHeight)
    let scaleX = Float(bw) / Float(targetWidth)
    let scaleY = Float(bh) / Float(targetHeight)
    for y in 0..<targetHeight {
        let fy = (Float(y) + 0.5) * scaleY - 0.5
        let y0 = Int(floorf(fy)).clamped(to: 0...(bh - 1))
        let y1 = min(y0 + 1, bh - 1)
        let wy = (fy - Float(y0)).clamped(to: 0...1)
        for x in 0..<targetWidth {
            let fx = (Float(x) + 0.5) * scaleX - 0.5
            let x0 = Int(floorf(fx)).clamped(to: 0...(bw - 1))
            let x1 = min(x0 + 1, bw - 1)
            let wx = (fx - Float(x0)).clamped(to: 0...1)

            let v00 = src[y0 * bw + x0]
            let v10 = src[y0 * bw + x1]
            let v01 = src[y1 * bw + x0]
            let v11 = src[y1 * bw + x1]
            let top = v00 + (v10 - v00) * wx
            let bot = v01 + (v11 - v01) * wx
            dst[y * targetWidth + x] = top + (bot - top) * wy
        }
    }
    return dst
}

func smoothstep(_ edge0: Float, _ edge1: Float, _ x: Float) -> Float {
    guard edge1 > edge0 else { return x >= edge1 ? 1.0 : 0.0 }
    let t = ((x - edge0) / (edge1 - edge0)).clamped(to: 0...1)
    return t * t * (3.0 - 2.0 * t)
}

/// Gently trims uncertain semi-transparent fringe pixels that match the detected flat background color,
/// while leaving confident Vision foreground pixels (e.g. white lab coat on white bg) intact.
func refineFlatBackgroundHalo(
    alpha: inout [Float],
    rgba: [UInt8],
    width: Int,
    height: Int,
    bg: BackgroundEstimate
) {
    let br = bg.color.r * 255.0
    let bgc = bg.color.g * 255.0
    let bb = bg.color.b * 255.0
    let lowDist = max(8.0, bg.spread * 2.0 + 4.0)
    let highDist = lowDist + 20.0

    let total = width * height
    for i in 0..<total {
        let a = alpha[i]
        guard a > 0.004 && a < 0.78 else { continue }
        let p = i * 4
        let dr = Float(rgba[p]) - br
        let dg = Float(rgba[p + 1]) - bgc
        let db = Float(rgba[p + 2]) - bb
        let dist = sqrtf(dr * dr + dg * dg + db * db)
        if dist < highDist {
            // Only attenuate pixels that look like the flat background.
            let keep = smoothstep(lowDist, highDist, dist)
            let protection = smoothstep(0.55, 0.78, a)
            alpha[i] = a * (keep + (1.0 - keep) * protection)
        }
    }
}

/// Border-connected BFS color-key mask used only when Vision returns 0 instances on a flat solid backdrop.
func colorKeyFallbackMask(rgba: [UInt8], width: Int, height: Int, bg: BackgroundEstimate) -> [Float] {
    let total = width * height
    let br = bg.color.r * 255.0
    let bgc = bg.color.g * 255.0
    let bb = bg.color.b * 255.0
    let lowDist = max(10.0, bg.spread * 2.0 + 5.0)
    let highDist = lowDist + 42.0

    var dists = [Float](repeating: 0, count: total)
    for i in 0..<total {
        let p = i * 4
        let dr = Float(rgba[p]) - br
        let dg = Float(rgba[p + 1]) - bgc
        let db = Float(rgba[p + 2]) - bb
        dists[i] = sqrtf(dr * dr + dg * dg + db * db)
    }

    var visited = [Bool](repeating: false, count: total)
    var queue: [Int] = []
    queue.reserveCapacity(total / 4)

    func trySeed(_ x: Int, _ y: Int) {
        let idx = y * width + x
        if !visited[idx] && dists[idx] < highDist {
            visited[idx] = true
            queue.append(idx)
        }
    }

    for x in 0..<width {
        trySeed(x, 0)
        trySeed(x, height - 1)
    }
    for y in 0..<height {
        trySeed(0, y)
        trySeed(width - 1, y)
    }

    var head = 0
    while head < queue.count {
        let idx = queue[head]
        head += 1
        let x = idx % width
        let y = idx / width
        if x > 0 { trySeed(x - 1, y) }
        if x + 1 < width { trySeed(x + 1, y) }
        if y > 0 { trySeed(x, y - 1) }
        if y + 1 < height { trySeed(x, y + 1) }
    }

    var alpha = [Float](repeating: 1.0, count: total)
    for i in 0..<total where visited[i] {
        alpha[i] = smoothstep(lowDist, highDist, dists[i])
    }
    return alpha
}

/// Removes tiny isolated stray alpha specks while preserving the main silhouette and nearby details.
func removeStraySpecks(alpha: inout [Float], width: Int, height: Int) {
    let total = width * height
    guard total > 0 else { return }

    let threshold: Float = 0.05 // ~12/255
    var labels = [Int32](repeating: 0, count: total)
    var nextLabel: Int32 = 1

    struct Comp {
        var area: Int = 0
        var minX: Int = Int.max
        var minY: Int = Int.max
        var maxX: Int = -1
        var maxY: Int = -1
    }

    var comps: [Comp] = [Comp()] // index 0 unused
    var queue: [Int] = []
    queue.reserveCapacity(1024)

    for start in 0..<total {
        guard alpha[start] > threshold && labels[start] == 0 else { continue }
        let label = nextLabel
        nextLabel += 1
        labels[start] = label
        queue.removeAll(keepingCapacity: true)
        queue.append(start)
        var comp = Comp()
        var head = 0

        while head < queue.count {
            let idx = queue[head]
            head += 1
            let x = idx % width
            let y = idx / width
            comp.area += 1
            if x < comp.minX { comp.minX = x }
            if y < comp.minY { comp.minY = y }
            if x > comp.maxX { comp.maxX = x }
            if y > comp.maxY { comp.maxY = y }

            // 8-connectivity so diagonal hair strands/lineart stay attached
            let y0 = max(0, y - 1), y1 = min(height - 1, y + 1)
            let x0 = max(0, x - 1), x1 = min(width - 1, x + 1)
            for ny in y0...y1 {
                let row = ny * width
                for nx in x0...x1 {
                    let nIdx = row + nx
                    if alpha[nIdx] > threshold && labels[nIdx] == 0 {
                        labels[nIdx] = label
                        queue.append(nIdx)
                    }
                }
            }
        }
        comps.append(comp)
    }

    guard comps.count > 2 else { return } // 0 or 1 component

    var mainIdx = 1
    for i in 2..<comps.count where comps[i].area > comps[mainIdx].area {
        mainIdx = i
    }
    let main = comps[mainIdx]
    let mainPad = max(8, min(width, height) / 80)
    let tinyCutoff = max(16, total / 40_000)
    let cornerCutoff = max(64, total / 10_000)
    let cornerX = max(16, (width * 15) / 100)
    let cornerY = max(16, (height * 15) / 100)

    var drop = [Bool](repeating: false, count: comps.count)
    var anyDropped = false

    for i in 1..<comps.count where i != mainIdx {
        let c = comps[i]
        let nearMain =
            c.maxX >= main.minX - mainPad &&
            c.minX <= main.maxX + mainPad &&
            c.maxY >= main.minY - mainPad &&
            c.minY <= main.maxY + mainPad
        let inOuterCorner =
            (c.maxX < cornerX || c.minX >= width - cornerX) &&
            (c.maxY < cornerY || c.minY >= height - cornerY)

        if (inOuterCorner && c.area <= cornerCutoff && !nearMain) || (!nearMain && c.area <= tinyCutoff) {
            drop[i] = true
            anyDropped = true
        }
    }

    guard anyDropped else { return }

    // Clear dropped components and their immediate sub-threshold halo.
    var cleared = [Bool](repeating: false, count: total)
    for i in 0..<total {
        let lbl = Int(labels[i])
        if lbl > 0 && drop[lbl] {
            alpha[i] = 0
            cleared[i] = true
        }
    }
    for y in 0..<height {
        let row = y * width
        for x in 0..<width {
            let idx = row + x
            guard cleared[idx] else { continue }
            let y0 = max(0, y - 2), y1 = min(height - 1, y + 2)
            let x0 = max(0, x - 2), x1 = min(width - 1, x + 2)
            for ny in y0...y1 {
                let nRow = ny * width
                for nx in x0...x1 {
                    let nIdx = nRow + nx
                    if labels[nIdx] == 0 {
                        alpha[nIdx] = 0
                    }
                }
            }
        }
    }
}

/// Applies background-tint color decontamination on semi-transparent edge pixels:
/// C_fg = clamp((C - (1 - a) * C_bg) / max(a, 0.12), 0, 1)
func applyMaskAndDespill(
    rgba: inout [UInt8],
    alpha: [Float],
    bg: RGBColor,
    despill: Bool
) {
    let pixelCount = alpha.count
    let br = bg.r
    let bgc = bg.g
    let bb = bg.b

    for i in 0..<pixelCount {
        var a = alpha[i]
        let p = i * 4

        if a <= 0.02 {
            rgba[p] = 0
            rgba[p + 1] = 0
            rgba[p + 2] = 0
            rgba[p + 3] = 0
            continue
        }
        if a >= 0.996 {
            a = 1.0
        }

        if despill && a < 0.96 {
            let r = Float(rgba[p]) / 255.0
            let g = Float(rgba[p + 1]) / 255.0
            let b = Float(rgba[p + 2]) / 255.0
            let denom = max(a, 0.12)
            let inv = 1.0 - a

            let fr = ((r - inv * br) / denom).clamped(to: 0...1)
            let fg = ((g - inv * bgc) / denom).clamped(to: 0...1)
            let fb = ((b - inv * bb) / denom).clamped(to: 0...1)

            // Full strength for a < 0.92, smooth taper out between 0.92 and 0.96 to avoid any hard band.
            let weight: Float = a < 0.92 ? 1.0 : (0.96 - a) / 0.04
            let or = r + (fr - r) * weight
            let og = g + (fg - g) * weight
            let ob = b + (fb - b) * weight

            rgba[p] = UInt8((or * 255.0).rounded().clamped(to: 0...255))
            rgba[p + 1] = UInt8((og * 255.0).rounded().clamped(to: 0...255))
            rgba[p + 2] = UInt8((ob * 255.0).rounded().clamped(to: 0...255))
        }

        rgba[p + 3] = UInt8((a * 255.0).rounded().clamped(to: 0...255))
    }
}

func saveStraightPNG(rgba: [UInt8], width: Int, height: Int, to path: String) throws {
    let url = URL(fileURLWithPath: path)
    let dir = url.deletingLastPathComponent()
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)

    guard let srgb = CGColorSpace(name: CGColorSpace.sRGB) else {
        throw CutoutError.saveFailed("Cannot create sRGB color space")
    }
    let data = Data(rgba)
    guard let provider = CGDataProvider(data: data as CFData) else {
        throw CutoutError.saveFailed("Cannot create CGDataProvider")
    }
    let bitmapInfo = CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue)
    guard let cgImage = CGImage(
        width: width,
        height: height,
        bitsPerComponent: 8,
        bitsPerPixel: 32,
        bytesPerRow: width * 4,
        space: srgb,
        bitmapInfo: bitmapInfo,
        provider: provider,
        decode: nil,
        shouldInterpolate: false,
        intent: .defaultIntent
    ) else {
        throw CutoutError.saveFailed("Cannot construct output CGImage")
    }

    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        throw CutoutError.saveFailed("Cannot create PNG destination at \(path)")
    }
    CGImageDestinationAddImage(dest, cgImage, nil)
    guard CGImageDestinationFinalize(dest) else {
        throw CutoutError.saveFailed("Failed to finalize PNG at \(path)")
    }
}

func run() throws {
    let opts = try parseArgs()
    let (cgImage, hasAlpha) = try loadImage(at: opts.inputPath)
    var (rgba, width, height) = try extractStraightRGBA(from: cgImage)
    let corners = measureCorners(rgba: rgba, width: width, height: height)

    let isNativeAlpha =
        !opts.forceVision &&
        hasAlpha &&
        (corners.avgAll4 < 0.15 ||
            (corners.topLeft < 0.05 && corners.topRight < 0.05 && corners.borderTransparentRatio > 0.25))

    if isNativeAlpha {
        let bg = estimateBackground(rgba: rgba, width: width, height: height, minAlpha: 1)
        if opts.despillNative && !opts.noDespill {
            var alpha = [Float](repeating: 0, count: width * height)
            for i in 0..<(width * height) {
                alpha[i] = Float(rgba[i * 4 + 3]) / 255.0
            }
            if !opts.keepSpecks {
                removeStraySpecks(alpha: &alpha, width: width, height: height)
            }
            applyMaskAndDespill(rgba: &rgba, alpha: alpha, bg: bg.color, despill: true)
        } else {
            // Preserve native transparency and RGB verbatim; zero out fully transparent pixels for clean PNGs.
            for i in 0..<(width * height) {
                let p = i * 4
                if rgba[p + 3] == 0 {
                    rgba[p] = 0
                    rgba[p + 1] = 0
                    rgba[p + 2] = 0
                }
            }
        }
        try saveStraightPNG(rgba: rgba, width: width, height: height, to: opts.outputPath)
        let despilled = (opts.despillNative && !opts.noDespill) ? " despill=on" : ""
        print(
            String(
                format: "NATIVE_ALPHA bg=(%d,%d,%d) %@ corner_alpha=%.3f size=%dx%d%@",
                bg.color.r8, bg.color.g8, bg.color.b8, bg.color.hex,
                corners.avgAll4, width, height, despilled
            )
        )
        return
    }

    guard #available(macOS 14.0, *) else {
        throw CutoutError.unsupportedOS
    }

    let bg = estimateBackground(rgba: rgba, width: width, height: height, minAlpha: 1)
    var maskResult = try generateForegroundMask(
        cgImage: cgImage,
        rgba: rgba,
        width: width,
        height: height,
        bg: bg
    )

    if !opts.keepSpecks {
        removeStraySpecks(alpha: &maskResult.alpha, width: width, height: height)
    }

    let doDespill = !opts.noDespill
    applyMaskAndDespill(rgba: &rgba, alpha: maskResult.alpha, bg: bg.color, despill: doDespill)
    try saveStraightPNG(rgba: rgba, width: width, height: height, to: opts.outputPath)

    let modeNote = maskResult.usedColorFallback ? " fallback=color_key" : " instances=\(maskResult.keptInstances)/\(maskResult.instanceCount)"
    print(
        String(
            format: "VISION_CUTOUT bg=(%d,%d,%d) %@ spread=%.1f size=%dx%d%@",
            bg.color.r8, bg.color.g8, bg.color.b8, bg.color.hex,
            bg.spread, width, height, modeNote
        )
    )
}

do {
    try run()
} catch {
    fputs("cutout: \(error)\n", stderr)
    exit(1)
}
