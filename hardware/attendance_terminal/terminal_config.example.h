#pragma once

// Uncomment for a terminal assembled with the original GPIO assignments.
// #define ATTENDANCE_LEGACY_WIRING

namespace TerminalConfig {
constexpr char WifiSsid[] = "";
constexpr char WifiPassword[] = "";
constexpr char ApiOrigin[] = "https://attendance.example.edu";
constexpr char DeviceToken[] = "";
constexpr char RootCaPem[] = "";
constexpr char NtpServer[] = "pool.ntp.org";
constexpr unsigned char LcdAddress = 0x27;
constexpr bool SerialDiagnostics = true;
}
