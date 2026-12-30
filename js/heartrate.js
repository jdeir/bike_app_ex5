// Bluetooth Heart Rate Measurement (characteristic 0x2A37).
export function parseHeartRate(b) {
  if (b.length < 2) return null;
  const wide = b[0] & 1;
  if (wide && b.length < 3) return null;
  const bpm = wide ? b[1] | (b[2] << 8) : b[1];
  return bpm || null; // 0 means the sensor has no reading yet
}
