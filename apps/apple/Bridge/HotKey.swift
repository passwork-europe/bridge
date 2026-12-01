// SPDX-License-Identifier: AGPL-3.0-only
#if os(macOS)
import Carbon.HIToolbox
import Foundation

/// One global hot key, registered with the system (Carbon `RegisterEventHotKey`): it needs no permission, works in the
/// sandbox, and the system hands the press over only to the app that registered the key.
final class HotKey {
    private var reference: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private let onPress: () -> Void
    /// Tells this key's presses from the other keys' that reach the same application target.
    private let id: UInt32

    init(id: UInt32, onPress: @escaping () -> Void) {
        self.id = id
        self.onPress = onPress
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, context in
            guard let context, let event else { return noErr }
            let hotKey = Unmanaged<HotKey>.fromOpaque(context).takeUnretainedValue()
            var pressed = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &pressed)
            // another key's press is passed on to the handler that owns it
            guard pressed.signature == 0x42524751, pressed.id == hotKey.id else { return OSStatus(eventNotHandledErr) }
            DispatchQueue.main.async { hotKey.onPress() }
            return noErr
        }, 1, &spec, Unmanaged.passUnretained(self).toOpaque(), &handler)
    }

    deinit {
        unregister()
        if let handler { RemoveEventHandler(handler) }
    }

    /// Registers the key; false when the system or another app holds it already. Any earlier key is let go first.
    func register(_ shortcut: QuickSendRules.Shortcut) -> Bool {
        unregister()
        var modifiers: UInt32 = 0
        if shortcut.modifiers & QuickSendRules.command != 0 { modifiers |= UInt32(cmdKey) }
        if shortcut.modifiers & QuickSendRules.option != 0 { modifiers |= UInt32(optionKey) }
        if shortcut.modifiers & QuickSendRules.control != 0 { modifiers |= UInt32(controlKey) }
        if shortcut.modifiers & QuickSendRules.shift != 0 { modifiers |= UInt32(shiftKey) }
        let identifier = EventHotKeyID(signature: OSType(0x42524751), id: id) // 'BRGQ'
        return RegisterEventHotKey(shortcut.keyCode, modifiers, identifier, GetApplicationEventTarget(), 0, &reference) == noErr
    }

    func unregister() {
        if let reference { UnregisterEventHotKey(reference) }
        reference = nil
    }
}
#endif
