import Foundation
import Security

// Secrets travel only through stdin/stdout pipes, never command-line arguments or files.
let args = CommandLine.arguments
if args.count != 3 { exit(64) }
let operation = args[1]
let account = args[2]
let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "PORTAL TEA · Google OAuth",
    kSecAttrAccount as String: account,
]
var status: OSStatus = errSecParam
switch operation {
case "read":
    var search = query
    search[kSecReturnData as String] = true
    search[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    status = SecItemCopyMatching(search as CFDictionary, &item)
    if status == errSecItemNotFound { exit(0) }
    if status == errSecSuccess, let data = item as? Data { FileHandle.standardOutput.write(data) }
case "write":
    let data = FileHandle.standardInput.readDataToEndOfFile()
    if data.count > 262144 { exit(65) }
    status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if status == errSecItemNotFound {
        var entry = query
        entry[kSecValueData as String] = data
        entry[kSecAttrLabel as String] = "PORTAL TEA — conexión Google guardada"
        entry[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        status = SecItemAdd(entry as CFDictionary, nil)
    }
case "delete":
    status = SecItemDelete(query as CFDictionary)
    if status == errSecItemNotFound { exit(0) }
default:
    exit(64)
}
if status != errSecSuccess {
    // Never print payloads or credential values, even on failure.
    FileHandle.standardError.write(Data("Keychain operation failed (\(status)).\n".utf8))
    exit(1)
}
