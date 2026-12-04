// MMKV native (Nitro) modulu jest'te yok; ayni arayuzlu bellek ici sahte kullanilir.
/* global jest */
// expo-notifications yerel modulu jest'te yok; push katmani testlerde sahte platformla calisir.
jest.mock('expo-notifications', () => ({}));
// Tarih/saat secici yerel modulu jest'te yok; ayni arayuzlu duz bilesen (testlerde `onValueChange` cagrilir).
// Bilesen bir ana makine (host) elemani olarak cizilir: `type === 'DateTimePickerMock'`.
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: 'DateTimePickerMock',
  DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() },
}));
// expo-document-picker yerel modulu jest'te yok; testler `getDocumentAsync`i kendisi doldurur.
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('react-native-mmkv', () => ({
  createMMKV: () => {
    const m = new Map();
    return {
      getString: (k) => m.get(k),
      set: (k, v) => void m.set(k, v),
      remove: (k) => m.delete(k),
      clearAll: () => m.clear(),
    };
  },
}));
