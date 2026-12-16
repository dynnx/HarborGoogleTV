import Foundation
import LocalAuthentication

// Touch ID (or an Apple Watch), for src/unlock.rs.

@_cdecl("harbor_unlock_available")
public func harborUnlockAvailable() -> Bool {
    LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
}

/// Answers once: 1 unlocked, 0 not.
@_cdecl("harbor_unlock_ask")
public func harborUnlockAsk(_ reason: UnsafePointer<CChar>, _ id: Int64, _ callback: @escaping @convention(c) (Int64, Bool) -> Void) {
    let context = LAContext()
    // Harbor's own PIN pad is right there, so the system's password way out isn't offered.
    context.localizedFallbackTitle = ""
    context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: String(cString: reason)) { ok, _ in callback(id, ok) }
}
