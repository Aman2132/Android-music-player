import ExpoModulesCore
import AVFoundation
import CryptoKit

public class AudioMetadataModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AudioMetadata")
    AsyncFunction("isAvailable") { (source: String) -> Bool in
      guard let url = URL(string: source), url.isFileURL else { return false }
      return FileManager.default.isReadableFile(atPath: url.path)
    }
    AsyncFunction("read") { (source: String) async throws -> [String: Any] in
      guard let url = URL(string: source), url.isFileURL else { return [:] }
      guard FileManager.default.isReadableFile(atPath: url.path) else { return ["available": false] }
      let asset = AVURLAsset(url: url)
      var result: [String: Any] = ["available": true, "folder": url.deletingLastPathComponent().path]
      if let duration = try? await asset.load(.duration) {
        let seconds = CMTimeGetSeconds(duration)
        if seconds.isFinite { result["duration"] = seconds }
      }
      let items = (try? await asset.load(.metadata)) ?? []
      for item in items {
        let key: String?
        switch item.commonKey {
        case .commonKeyTitle: key = "title"
        case .commonKeyArtist: key = "artist"
        case .commonKeyAlbumName: key = "album"
        default: key = nil
        }
        if let key, let value = try? await item.load(.stringValue), !value.isEmpty {
          result[key] = value
        }
        if item.identifier == .id3MetadataContentType || item.identifier == .iTunesMetadataUserGenre,
           let genre = try? await item.load(.stringValue), !genre.isEmpty {
          result["genre"] = genre
        }
        if item.commonKey == .commonKeyArtwork, let data = try? await item.load(.dataValue) {
          let name = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
          let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("audio-artwork", isDirectory: true)
          try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
          let file = directory.appendingPathComponent("\(name).img")
          if !FileManager.default.fileExists(atPath: file.path) { try data.write(to: file, options: .atomic) }
          result["artwork"] = file.absoluteString
        }
      }
      return result
    }
  }
}
