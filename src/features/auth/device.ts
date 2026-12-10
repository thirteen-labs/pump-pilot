import * as Device from 'expo-device';
import { Platform } from 'react-native';

import type { DeviceInfo } from './contracts';

/**
 * Device identity sent with sign-in/refresh so the session list can
 * name the device (spec 0010 AC-7). Names come from the OS-provided
 * device/model strings only — never identifiers, IPs, or location.
 */
export function currentDeviceInfo(): DeviceInfo {
  const manufacturerModel = [Device.manufacturer, Device.modelName]
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .trim();
  const name =
    Device.deviceName?.trim() ||
    manufacturerModel ||
    (Platform.OS === 'android' ? 'Android device' : Platform.OS === 'ios' ? 'iOS device' : 'Web browser');
  return {
    name: name.slice(0, 120),
    platform: Platform.OS.slice(0, 40),
  };
}
